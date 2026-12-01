// 按字节偏移增量扫描会话 transcript，缓存中不保存消息内容。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { writeCache, acquireLock, recoverLock } from './cache.mjs';
import { deepSeekPriceTier, deepSeekCostUnits, DEEPSEEK_MAX_PRICE_TIER } from './deepseek-pricing.mjs';

const FIELDS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'];
const CHECKPOINT_BYTES = 8 * 1024 * 1024;
const validNumber = (n) => Number.isSafeInteger(n) && n >= 0;
const hash = (s) => createHash('sha256').update(s).digest('hex');
const empty = () => ({ kind: 'tokens-v2', offset: 0, totals: [0, 0, 0, 0], seen: {},
  deepSeekCost: 0, deepSeekUnpriced: 0, samples: [], maxTimestamp: 0, skipping: false, records: 0 });

const unpriced = (values) => values?.[4] === 0 && values.some((n) => n > 0);
const price = (values) => values?.[4] > 0 ? deepSeekCostUnits(values[4], values) : 0;

function mergeUsage(previous, values) {
  const next = FIELDS.map((_, i) => Math.max(values[i], previous?.[i] ?? 0));
  // 后续 usage 更新沿用首个有效档位，避免跨峰谷的多条记录重复计费或变价。
  const tier = previous?.[4] > 0 ? previous[4] : values[4] ?? previous?.[4];
  if (tier != null) next.push(tier);
  return next;
}

function consume(line, state, includeSidechain) {
  let record;
  try { record = JSON.parse(line); } catch { return; }
  if (!record || (record.isSidechain && !includeSidechain)) return;
  const timestamp = typeof record.timestamp === 'string' ? Date.parse(record.timestamp) : NaN;
  const previousTime = state.maxTimestamp;
  if (Number.isFinite(timestamp)) state.maxTimestamp = Math.max(timestamp, previousTime);
  if (record.type !== 'assistant' && record.message?.role !== 'assistant') return;
  const usage = record.message?.usage;
  if (!usage || !FIELDS.some((f) => validNumber(usage[f])) ||
    FIELDS.some((f) => usage[f] != null && !validNumber(usage[f]))) return;
  const values = FIELDS.map((f) => usage[f] ?? 0);
  // 无 message.id 时用记录 UUID 去重；两者都没有时按行计数，但不估算速度。
  const messageId = record.message?.id;
  const identity = messageId || record.uuid;
  const id = identity ? hash(String(identity)) : null;
  const old = id ? state.seen[id] : null;
  const tier = old?.[4] > 0 ? undefined : deepSeekPriceTier(record.message?.model, timestamp);
  if (tier != null) values.push(tier);
  const next = mergeUsage(old, values);
  const totals = state.totals.map((v, i) => v + next[i] - (old?.[i] ?? 0));
  if (!totals.every(validNumber)) return;
  state.totals = totals;
  state.deepSeekCost += price(next) - price(old);
  state.deepSeekUnpriced += Number(unpriced(next)) - Number(unpriced(old));
  if (id) state.seen[id] = next;
  if (!old) state.records++;
  if (includeSidechain) return;
  const sample = id && state.samples.find((s) => s.id === id);
  if (sample) sample.tokens = next[1];
  else if (!old && messageId && previousTime > 0 && timestamp > previousTime) {
    state.samples.push({ id, tokens: next[1], ms: timestamp - previousTime });
    state.samples = state.samples.slice(-20);
  }
}

function result(state, partial) {
  if (!state.records) return null;
  const [input, output, cacheRead, cacheCreation] = state.totals;
  return { input, output, cacheRead, cacheCreation, total: input + output + cacheRead + cacheCreation,
    deepSeekCost: state.deepSeekCost, deepSeekUnpriced: state.deepSeekUnpriced,
    samples: state.samples, partial };
}

async function fingerprint(fh, offset) {
  const length = Math.min(offset, 256);
  const b = Buffer.alloc(length);
  const { bytesRead } = await fh.read(b, 0, length, offset - length);
  return hash(b.subarray(0, bytesRead));
}

function validTotals(c) {
  return validNumber(c.records) &&
    Number.isFinite(c.deepSeekCost) && c.deepSeekCost >= 0 && validNumber(c.deepSeekUnpriced) &&
    Array.isArray(c.totals) && c.totals.length === 4 && c.totals.every(validNumber) &&
    Array.isArray(c.samples) && c.samples.length <= 20 && c.samples.every((s) =>
      typeof s?.id === 'string' && validNumber(s.tokens) && Number.isFinite(s.ms) && s.ms > 0);
}

function validCache(c) {
  if (c?.version !== 2 || c.kind !== 'tokens-v2' || !validNumber(c.offset) || !validTotals(c) ||
    !Number.isFinite(c.maxTimestamp) || typeof c.skipping !== 'boolean' ||
    !c.seen || typeof c.seen !== 'object' || Array.isArray(c.seen)) return false;
  for (const key of Object.keys(c.seen)) {
    const values = c.seen[key];
    if (!Array.isArray(values) || values.length < 4 || values.length > 5 || !values.every(validNumber) ||
      values[4] > DEEPSEEK_MAX_PRICE_TIER) return false;
  }
  return true;
}

const fileIdentity = (stat) => `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
const fileStamp = (stat) => `${fileIdentity(stat)}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;

async function matchesTranscript(fh, state) {
  const anchor = fingerprint(fh, state.offset);
  const head = state.offset <= 256 ? anchor : fingerprint(fh, 256);
  const [actualAnchor, actualHead] = await Promise.all([anchor, head]);
  return state.anchor === actualAnchor && state.head === actualHead;
}

async function readSummary(file, summaryFile, fh, stat) {
  try {
    const summary = JSON.parse(await fs.readFile(summaryFile, 'utf8'));
    if (summary?.version !== 2 || summary.kind !== 'tokens-summary-v2' ||
      summary.transcript !== fileStamp(stat) || summary.offset !== stat.size || !validTotals(summary)) return null;
    // 摘要与完整检查点绑定。写入中断或检查点被替换时回到原有校验流程。
    if (summary.checkpoint === fileStamp(await fs.stat(file)) && await matchesTranscript(fh, summary)) return summary;
  } catch { /* 旧版本或不完整的缓存没有可用摘要 */ }
  return null;
}

async function scanTranscript(transcriptPath, {
  cacheDir = path.join(os.tmpdir(), 'glm-statusline-tokens-v1'),
  maxBytes = 32 * 1024 * 1024,
  includeSidechain = false,
  withSeen = false,
} = {}) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  let fh, release;
  try {
    const source = await fs.realpath(transcriptPath);
    fh = await fs.open(source, 'r');
    let stat = await fh.stat();
    if (!stat.isFile()) return null;
    const cacheKey = includeSidechain ? `subagent:${source}` : source;
    const file = path.join(cacheDir, `${hash(cacheKey)}.json`);
    const summaryFile = `${file}.summary`;
    const snapshot = (state) => ({ state, file, stamp: fileStamp(stat), partial: state.offset < stat.size });
    if (!withSeen) {
      const summary = await readSummary(file, summaryFile, fh, stat);
      if (summary) return snapshot(summary);
    }
    const read = async () => {
      try {
        const c = JSON.parse(await fs.readFile(file, 'utf8'));
        if (c?.identity === fileIdentity(stat) && c.offset <= stat.size &&
          !(c.size === stat.size && (c.mtime !== stat.mtimeMs || (c.ctime != null && c.ctime !== stat.ctimeMs))) &&
          validCache(c) && await matchesTranscript(fh, c)) return c;
      } catch { /* 首次扫描、损坏或被替换的缓存：重建 */ }
      return empty();
    };
    release = await acquireLock(file);
    if (!release) { await recoverLock(file); release = await acquireLock(file); }
    if (!release) return snapshot(await read());
    stat = await fh.stat();
    const state = await read();
    const saveSummary = async () => {
      if (state.offset !== stat.size) return;
      const { offset, totals, records, deepSeekCost, deepSeekUnpriced, samples, anchor, head } = state;
      const checkpoint = await fs.stat(file).catch(() => null);
      if (checkpoint) await writeCache(summaryFile, { kind: 'tokens-summary-v2', offset, totals, records,
        deepSeekCost, deepSeekUnpriced, samples, anchor, head, transcript: fileStamp(stat), checkpoint: fileStamp(checkpoint) });
    };
    if (state.version === 2 && state.offset === stat.size) {
      if (!withSeen) await saveSummary();
      return snapshot(state);
    }
    let position = state.offset;
    let pending = Buffer.alloc(0);
    const buf = Buffer.alloc(256 * 1024);
    const stop = Math.min(stat.size, position + Math.max(buf.length, maxBytes));
    const checkpoint = async () => {
      state.identity = fileIdentity(stat);
      const anchor = fingerprint(fh, state.offset);
      [state.anchor, state.head] = await Promise.all([anchor, state.offset <= 256 ? anchor : fingerprint(fh, 256)]);
      state.size = stat.size;
      state.mtime = stat.mtimeMs;
      state.ctime = stat.ctimeMs;
      return writeCache(file, state);
    };
    let saved = state.offset;
    while (position < stop) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, stop - position), position);
      if (!bytesRead) break;
      position += bytesRead;
      const chunk = buf.subarray(0, bytesRead);
      const data = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      let start = 0, end;
      while ((end = data.indexOf(10, start)) !== -1) {
        if (!state.skipping) consume(data.subarray(start, end).toString('utf8'), state, includeSidechain);
        state.skipping = false;
        start = end + 1;
        state.offset = position - data.length + start;
      }
      pending = Buffer.from(data.subarray(start));
      // 畸形超长行不无限占用内存；跳到下一个换行再恢复解析。
      if (state.skipping || pending.length > 8 * 1024 * 1024) {
        pending = Buffer.alloc(0);
        state.skipping = true;
        state.offset = position;
      }
      // 长扫描定期保存进度，常见的小批量扫描只在末尾写一次完整表。
      if (position < stop && state.offset - saved >= CHECKPOINT_BYTES) { await checkpoint(); saved = state.offset; }
    }
    if (await checkpoint()) await saveSummary();
    return snapshot(state);
  } catch { return null; }
  finally {
    await fh?.close().catch(() => {});
    await release?.();
  }
}

export async function tokenTotals(transcriptPath, options) {
  const snapshot = await scanTranscript(transcriptPath, options);
  return snapshot ? result(snapshot.state, snapshot.partial) : null;
}

function mergeTranscripts(snapshots) {
  const main = snapshots[0]?.state ?? empty();
  const merged = { totals: main.totals.slice(), records: main.records, deepSeekCost: main.deepSeekCost,
    deepSeekUnpriced: main.deepSeekUnpriced, samples: main.samples };
  const seen = new Map();
  for (const snapshot of snapshots.slice(1)) {
    if (!snapshot) continue;
    const { state } = snapshot;
    const totals = state.totals.slice();
    let { records, deepSeekCost, deepSeekUnpriced } = state;
    for (const id in state.seen) {
      const values = state.seen[id];
      const previous = seen.get(id) ?? main.seen[id];
      if (!previous) {
        seen.set(id, values);
        continue;
      }
      // 当前日志的累计值已包含这条响应，只保留它给会话带来的差额。
      const next = mergeUsage(previous, values);
      for (let i = 0; i < totals.length; i++) totals[i] -= values[i] - (next[i] - previous[i]);
      records--;
      deepSeekCost += price(next) - price(previous) - price(values);
      deepSeekUnpriced += Number(unpriced(next)) - Number(unpriced(previous)) - Number(unpriced(values));
      seen.set(id, next);
    }
    merged.totals = merged.totals.map((value, i) => value + totals[i]);
    merged.records += records;
    merged.deepSeekCost += deepSeekCost;
    merged.deepSeekUnpriced += deepSeekUnpriced;
  }
  return merged;
}

function sessionStamp(snapshots) {
  if (snapshots.some((snapshot) => !snapshot || snapshot.partial)) return null;
  return hash(JSON.stringify(snapshots.map(({ file, stamp, state }) => [file, stamp, state.head, state.anchor])));
}

export async function sessionTokenTotals(transcriptPath, options = {}) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  const { dir, name } = path.parse(transcriptPath);
  const agentDir = path.join(dir, name, 'subagents');
  let entries;
  try { entries = await fs.readdir(agentDir, { withFileTypes: true }); }
  catch (error) {
    const totals = await tokenTotals(transcriptPath, options);
    if (totals && error.code !== 'ENOENT') totals.partial = true;
    return totals;
  }
  const agents = entries.filter((entry) => entry.isFile() && /^agent-.+\.jsonl$/.test(entry.name))
    .map((entry) => path.join(agentDir, entry.name)).sort();
  if (!agents.length) return tokenTotals(transcriptPath, options);

  const sources = [transcriptPath, ...agents];
  const scan = (source, index, withSeen = false) =>
    scanTranscript(source, { ...options, includeSidechain: index > 0, withSeen });
  const inBatches = async (read) => {
    const snapshots = [];
    for (let i = 0; i < sources.length; i += 8) {
      snapshots.push(...await Promise.all(sources.slice(i, i + 8).map((source, index) => read(source, i + index))));
    }
    return snapshots;
  };
  const snapshots = await inBatches((source, index) => scan(source, index));
  const summaryFile = snapshots[0] ? `${snapshots[0].file}.session` : null;
  const stamp = sessionStamp(snapshots);
  if (stamp) {
    try {
      const summary = JSON.parse(await fs.readFile(summaryFile, 'utf8'));
      if (summary?.version === 2 && summary.kind === 'tokens-session-v1' &&
        summary.stamp === stamp && validTotals(summary)) return result(summary, false);
    } catch { /* 会话变化或摘要不可用时，按各日志的检查点重新合并 */ }
  }
  const complete = await inBatches((source, index) => {
    const snapshot = snapshots[index];
    return snapshot && !snapshot.state.seen ? scan(source, index, true) : snapshot;
  });
  const merged = mergeTranscripts(complete);
  const mergedStamp = sessionStamp(complete);
  if (summaryFile && mergedStamp) {
    await writeCache(summaryFile, { kind: 'tokens-session-v1', stamp: mergedStamp, ...merged });
  }
  return result(merged, !mergedStamp);
}

export function generationSpeed(samples, count = 5) {
  const recent = (Array.isArray(samples) ? samples : []).filter((s) =>
    Number.isFinite(s.tokens) && s.tokens > 0 && Number.isFinite(s.ms) && s.ms > 0)
    .slice(-Math.min(20, Math.max(1, Math.floor(count) || 5)));
  if (!recent.length) return null;
  return recent.reduce((n, s) => n + s.tokens, 0) * 1000 / recent.reduce((n, s) => n + s.ms, 0);
}
