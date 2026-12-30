#!/usr/bin/env node
// glm-statusline — Claude Code 状态栏：显示 GLM 剩余额度（套餐 5 小时/每周 + 账户余额）
//
// 用法：
//   在 ~/.claude/settings.json 中配置：
//     glm-statusline --setup
//   Claude Code 会通过 stdin 传入会话 JSON，本脚本向 stdout 输出一行状态栏。
//
// 调试：
//   glm-statusline --setup   # 自动配置 Claude Code
//   glm-statusline --query   # 立即真实查询一次额度并打印解析结果
//   glm-statusline --demo    # 用假数据预览状态栏样式（无网络请求）

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateCostSegments } from './config.mjs';
import { DEEPSEEK_COST_UNITS_PER_YUAN } from './deepseek-pricing.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROVIDERS = ['glm', 'deepseek', 'minimax'];

// ── 颜色 ────────────────────────────────────────────────────
const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};
const paint = (s, color) => `${color}${s}${C.reset}`;

export function shade(name, env = process.env) {
  const background = String(env.COLORFGBG ?? '').split(';').at(-1);
  // Claude Code 的终端不一定提供 COLORFGBG；未知背景时目录名也使用亮蓝色。
  const dark = /^\d+$/.test(background)
    ? [0, 1, 2, 3, 4, 5, 6, 8].includes(Number(background)) : name === 'blue';
  if (!dark) return C[name];
  const index = { blue: 75, magenta: 177, red: 203 }[name];
  if (!index) return C[name];
  if (/256color|direct/i.test(env.TERM ?? '') || /truecolor|24bit/i.test(env.COLORTERM ?? '')) {
    return `\x1b[38;5;${index}m`;
  }
  return { blue: '\x1b[94m', magenta: '\x1b[95m', red: '\x1b[91m' }[name];
}

// ── 配置 ────────────────────────────────────────────────────
const DEFAULTS = {
  segments: ['model', 'dir', 'git', 'ctx', 'tok', 'speed', 'auto'], // 要显示的分段，按顺序
  lang: 'auto',                                     // auto | zh | en
  deepseek: { showCost: true },
  minimax: { platform: 'auto', model: 'auto', level: 'auto', showLevel: true },
  glm: {
    platform: 'auto',   // auto | cn | en（auto 时按 ANTHROPIC_BASE_URL 判断）
    showBalance: true,  // 是否显示按量付费账户余额（仅 cn 平台）
    showLevel: true,    // 是否显示套餐等级（PRO 等）
  },
  cacheTtlSeconds: 60,    // 额度查询缓存时间
  staleSeconds: 1800,     // 查询失败时过期缓存最长可用时间
  timeoutMs: 5000,        // 单次请求超时
  contextLimit: 0,        // 上下文窗口，0 = 优先使用 Claude Code 上报值
  contextDisplay: 'remaining', // remaining 显示剩余比例，used 显示占用率
  speedSamples: 5,        // 最近 1–20 次响应的加权平均速度
};

export function normalizeConfig(user) {
  if (!user || typeof user !== 'object' || Array.isArray(user)) user = {};
  const segments = migrateCostSegments(user.segments);
  const showCost = user.deepseek?.showCost;
  const glm = user.glm ?? {};
  const minimax = user.minimax ?? {};
  const update = user.autoUpdate ?? {};
  const number = (key, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(user[key]) && user[key] >= min && user[key] <= max
      ? user[key] : DEFAULTS[key];
  return {
    segments: Array.isArray(segments)
      ? [...new Set(segments.filter((s) => DEFAULTS.segments.includes(s) || PROVIDERS.includes(s)))]
      : [...DEFAULTS.segments],
    lang: ['auto', 'zh', 'en'].includes(user.lang) ? user.lang : DEFAULTS.lang,
    autoUpdate: {
      enabled: update !== false && update.enabled !== false,
      notify: update.notify !== false,
      intervalHours: Number.isFinite(update.intervalHours) && update.intervalHours >= 1 ? update.intervalHours : 24,
      channel: update.channel === 'notify' ? 'notify' : 'patch',
    },
    deepseek: { showCost: typeof showCost === 'boolean' ? showCost : DEFAULTS.deepseek.showCost },
    minimax: {
      platform: ['auto', 'cn', 'en'].includes(minimax.platform) ? minimax.platform : DEFAULTS.minimax.platform,
      model: typeof minimax.model === 'string' && minimax.model.trim() ? minimax.model.trim() : DEFAULTS.minimax.model,
      level: ['auto', 'go', 'explore', 'build'].includes(minimax.level) ? minimax.level : DEFAULTS.minimax.level,
      showLevel: typeof minimax.showLevel === 'boolean' ? minimax.showLevel : DEFAULTS.minimax.showLevel,
    },
    glm: {
      platform: ['auto', 'cn', 'en'].includes(glm.platform) ? glm.platform : DEFAULTS.glm.platform,
      showBalance: typeof glm.showBalance === 'boolean' ? glm.showBalance : DEFAULTS.glm.showBalance,
      showLevel: typeof glm.showLevel === 'boolean' ? glm.showLevel : DEFAULTS.glm.showLevel,
    },
    cacheTtlSeconds: number('cacheTtlSeconds'),
    staleSeconds: number('staleSeconds'),
    timeoutMs: Math.floor(number('timeoutMs', 1, 2_147_483_647)),
    contextLimit: number('contextLimit'),
    contextDisplay: ['used', 'remaining'].includes(user.contextDisplay) ? user.contextDisplay : DEFAULTS.contextDisplay,
    speedSamples: Math.floor(number('speedSamples', 1, 20)),
  };
}

function localeLanguage(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  // 兼容 POSIX 的 zh_CN.UTF-8 / zh_TW@modifier 与 BCP 47 的 zh-Hant-TW。
  const locale = value.trim().split(/[.@]/, 1)[0].replaceAll('_', '-');
  if (/^(C|POSIX)$/i.test(locale)) return 'en';
  try {
    return new Intl.Locale(locale).language === 'zh' ? 'zh' : 'en';
  } catch {
    return null;
  }
}

export function resolveLanguage(lang, {
  env = process.env,
  systemLocale = () => Intl.DateTimeFormat().resolvedOptions().locale,
} = {}) {
  if (lang === 'zh' || lang === 'en') return lang;
  // 每次渲染解析，不在安装时固化语言；终端的区域设置优先于系统默认区域。
  for (const name of ['LC_ALL', 'LC_MESSAGES', 'LANG']) {
    const language = localeLanguage(env[name]);
    if (language) return language;
  }
  try {
    return localeLanguage(systemLocale()) ?? 'en';
  } catch {
    return 'en';
  }
}

async function loadConfig() {
  const override = process.env.GLM_STATUSLINE_CONFIG;
  const files = override ? [override] : [
    path.join(os.homedir(), '.claude', 'glm-statusline.json'),
    path.join(SCRIPT_DIR, 'config.json'),
  ];
  for (const file of files) {
    try {
      return normalizeConfig(JSON.parse(await fs.readFile(file, 'utf8')));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        if (process.env.GLM_STATUSLINE_DEBUG) console.error(`读取配置失败：${file}`, e.message);
        return normalizeConfig({ autoUpdate: { enabled: false } });
      }
    }
  }
  return normalizeConfig({});
}

// ── API Key / 平台识别 ──────────────────────────────────────
async function loadClaudeSettingsEnv() {
  try {
    const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const p = path.join(claudeDir, 'settings.json');
    return JSON.parse(await fs.readFile(p, 'utf8'))?.env ?? {};
  } catch {
    return {};
  }
}

function resolveBaseUrl(settings, current) {
  // Claude Code 将当前会话生效的 env（含 --settings）传给状态栏进程。
  return current.ANTHROPIC_BASE_URL ?? settings.ANTHROPIC_BASE_URL ?? '';
}

function detectEndpoint(base) {
  try {
    const url = new URL(base);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    const matches = (domain) => host === domain || host.endsWith(`.${domain}`);
    if (host === 'api.deepseek.com') return { provider: 'deepseek' };
    if (matches('minimax.io')) return { provider: 'minimax', platform: 'en' };
    if (['minimaxi.com', 'minimax.cn', 'minimax.chat'].some(matches)) return { provider: 'minimax', platform: 'cn' };
    if (matches('z.ai')) return { provider: 'glm', platform: 'en' };
    if (matches('bigmodel.cn')) return { provider: 'glm', platform: 'cn' };
  } catch { /* 无法识别的代理地址需显式配置对应服务商 Key */ }
  return null;
}

export function detectProvider(base) {
  return detectEndpoint(base)?.provider ?? null;
}

export function resolveSegments(config, env = {}, current = process.env) {
  if (!config.segments.includes('auto')) return config.segments;
  // demo 使用固定假数据，不依赖本机服务商配置。
  const provider = config._demo ? 'glm' : detectProvider(resolveBaseUrl(env, current));
  if (!provider && current.GLM_STATUSLINE_DEBUG) {
    console.error('auto: ANTHROPIC_BASE_URL 缺失、无效或不支持，已跳过额度/余额查询。');
  }
  return [...new Set(config.segments.map((s) => s === 'auto' ? provider : s).filter(Boolean))];
}

function credentialEndpoint(base) {
  // 无 base URL 时保留旧版 GLM 兼容。
  return base ? detectEndpoint(base) : { provider: 'glm', platform: 'cn' };
}

export function resolveCredential(provider, env = {}, current = process.env) {
  const dedicated = { glm: 'GLM_API_KEY', deepseek: 'DEEPSEEK_API_KEY', minimax: 'MINIMAX_API_KEY' }[provider];
  const explicit = current[dedicated] || env[dedicated];
  if (explicit) return { key: explicit, mismatch: false };
  const names = ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'];
  const settingsKeys = names.map((name) => env[name]);
  // --settings 可能用另一种通用 Key 变量，进程里也会保留从全局设置继承的值。
  const sessionKey = names.map((name) => current[name]).find((key) => key && !settingsKeys.includes(key));
  const key = sessionKey || names.map((name) => current[name] ?? env[name]).find(Boolean);
  if (!key) return { key: null, mismatch: false };

  const endpoint = credentialEndpoint(resolveBaseUrl(env, current));
  if (endpoint?.provider !== provider) return { key: null, mismatch: true };
  if (!sessionKey) {
    const settingsEndpoint = credentialEndpoint(env.ANTHROPIC_BASE_URL);
    if (endpoint.provider !== settingsEndpoint?.provider || endpoint.platform !== settingsEndpoint?.platform) {
      return { key: null, mismatch: true };
    }
  }
  return { key, mismatch: false };
}

function resolvePlatform(config, env) {
  if (config.glm.platform && config.glm.platform !== 'auto') return config.glm.platform;
  const endpoint = detectEndpoint(resolveBaseUrl(env, process.env));
  return endpoint?.provider === 'glm' ? endpoint.platform : 'cn';
}

export function resolveMiniMaxPlatform(config, env = {}, current = process.env) {
  if (['cn', 'en'].includes(config.minimax?.platform)) return config.minimax.platform;
  const endpoint = detectEndpoint(resolveBaseUrl(env, current));
  return endpoint?.provider === 'minimax' ? endpoint.platform : 'cn';
}

// ── 数据采集 ────────────────────────────────────────────────
async function readStdinJson() {
  if (process.stdin.isTTY) return {};
  return new Promise((resolve) => {
    let data = '';
    const collect = (chunk) => { data += chunk; };
    const done = () => {
      clearTimeout(timer);
      process.stdin.removeListener('data', collect);
      process.stdin.removeListener('end', done);
      process.stdin.pause();
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    };
    process.stdin.setEncoding('utf8');
    const timer = setTimeout(done, 1500);
    timer.unref(); // 手动运行且未管道输入时兜底
    process.stdin.on('data', collect);
    process.stdin.once('end', done);
  });
}

async function gitCheckout(cwd) {
  let dir = path.resolve(cwd);
  while (true) {
    const dotGit = path.join(dir, '.git');
    const st = await fs.stat(dotGit).catch(() => null);
    let gitDir = st?.isDirectory() ? dotGit : null;
    if (st?.isFile()) {
      const gitFile = await fs.readFile(dotGit, 'utf8').catch(() => null);
      const target = gitFile?.match(/^gitdir:[ \t]*(.+)/)?.[1].trim();
      if (target) gitDir = path.resolve(dir, target);
    }
    if (gitDir) {
      const head = await fs.readFile(path.join(gitDir, 'HEAD'), 'utf8').catch(() => null);
      if (head) {
        // 子模块也可能使用 .git 文件，linked worktree 的 Git 目录另有 commondir。
        const commonDir = st.isFile() ? await fs.stat(path.join(gitDir, 'commondir')).catch(() => null) : null;
        return {
          branch: head.match(/^ref:\s*refs\/heads\/(\S+)/)?.[1] ?? '(detached)',
          worktree: Boolean(commonDir?.isFile()),
        };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export async function gitBranch(cwd) {
  return (await gitCheckout(cwd))?.branch ?? null;
}

function gitLabel(value) {
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').trim() : '';
}

const tokenFields = ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'];
const nonnegative = (n) => Number.isFinite(n) && n >= 0;

function inputTokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const values = tokenFields.map((key) => usage[key]);
  if (!values.some(nonnegative) || values.some((n) => n != null && !nonnegative(n))) return null;
  const total = values.reduce((sum, n) => sum + (n ?? 0), 0);
  return Number.isFinite(total) ? total : null;
}

// 仅作历史估算；逐步扩大读取范围，最多读尾部 4 MiB，不越过压缩边界。
async function contextTokens(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  const fh = await fs.open(transcriptPath, 'r').catch(() => null);
  if (!fh) return null;
  try {
    const { size } = await fh.stat();
    const max = Math.min(size, 4 * 1024 * 1024);
    const buf = Buffer.allocUnsafe(max);
    let end = max;
    const inspect = (start) => {
      try {
        const record = JSON.parse(buf.toString('utf8', start, end));
        if (record.isSidechain) return undefined;
        if (record.type === 'system' && record.subtype === 'compact_boundary') return null;
        if (record.type === 'assistant' || record.message?.role === 'assistant') {
          return inputTokens(record.message?.usage) ?? undefined;
        }
      } catch { /* 截断或尚未写完的 JSON 行，跳过 */ }
      return undefined;
    };
    for (let high = max, span = 128 * 1024; high > 0;) {
      const low = Math.max(0, high - span);
      let read = 0;
      while (read < high - low) {
        const { bytesRead } = await fh.read(buf, low + read, high - low - read, size - max + low + read);
        if (!bytesRead) return null; // transcript 在扫描期间被截断
        read += bytesRead;
      }
      // 只搜索新读入的片段。跨片段的行在找到前一个换行符后完整解析。
      const chunk = buf.subarray(low, high);
      for (let i = chunk.lastIndexOf(10); i !== -1; i = i > 0 ? chunk.lastIndexOf(10, i - 1) : -1) {
        const start = low + i + 1;
        if (start < end) {
          const value = inspect(start);
          if (value !== undefined) return value;
        }
        end = start - 1;
      }
      span = max - low;
      high = low;
    }
    if (size === max && end > 0) return inspect(0) ?? null;
  } catch {
    return null;
  } finally {
    await fh.close().catch(() => {});
  }
  return null;
}

async function contextUsage(input, config) {
  const window = input.context_window ?? {};
  const defaultLimit = /\[1m\]|1m/i.test(input.model?.id || '') ? 1_000_000 : 200_000;
  const reportedLimit = nonnegative(window.context_window_size) && window.context_window_size > 0
    ? window.context_window_size : defaultLimit;
  const limit = config.contextLimit > 0 ? config.contextLimit : reportedLimit;
  const tokens = inputTokens(window.current_usage);
  const percentage = nonnegative(window.used_percentage) ? window.used_percentage
    : nonnegative(window.remaining_percentage) && window.remaining_percentage <= 100
      ? 100 - window.remaining_percentage : null;
  // 明确为 null 表示当前进程尚无用量，不能把初始化的 0/100 当作真实值。
  if (window.current_usage !== null && percentage != null && !(config.contextLimit > 0 && tokens != null)) {
    return { usedPct: percentage * reportedLimit / limit, estimated: false };
  }
  if (tokens != null) return { usedPct: tokens / limit * 100, estimated: false };
  const historical = await contextTokens(input.transcript_path);
  return historical == null ? null : { usedPct: historical / limit * 100, estimated: true };
}

// ── 渲染 ────────────────────────────────────────────────────
const L = {
  zh: { week: '周', ctx: 'ctx', noKey: 'GLM 未配置 Key', fail: 'GLM 查询失败',
    stale: '缓存', partial: '部分查询失败', refreshing: 'GLM 刷新中', noData: '无数据' },
  en: { week: 'wk', ctx: 'ctx', noKey: 'GLM no key', fail: 'GLM query failed',
    stale: 'cached', partial: 'partial failure', refreshing: 'GLM refreshing', noData: 'no data' },
};

function fmtCountdown(resetMs) {
  if (!resetMs) return null;
  const s = Math.round((resetMs - Date.now()) / 1000);
  if (s <= 0) return null;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d${h}h`;
  if (h > 0) return `${h}h${m}m`;
  if (m > 0) return `${m}m`;
  return '<1m';
}

// 剩余比例着色：<=15% 红，<=40% 黄，其余绿
const remainColor = (remain) => (remain <= 15 ? shade('red') : remain <= 40 ? C.yellow : C.green);

function quotaPart(label, entry) {
  if (!entry) return null;
  const remain = Math.round(100 - entry.usedPct);
  const cd = fmtCountdown(entry.resetMs);
  return paint(`${label} ${remain}%`, remainColor(remain)) + (cd ? paint(` (${cd})`, C.dim) : '');
}

function fmtBalance(n) {
  const s = n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w' : String(Math.round(n * 100) / 100);
  return `¥${s}`;
}

export function renderGlm(info, config, platform) {
  const t = L[resolveLanguage(config.lang)];
  const chunks = [];
  if (config.glm.showLevel && info.level) chunks.push(paint(info.level.toUpperCase(), C.yellow));
  const five = quotaPart('5h', info.five);
  if (five) chunks.push(five);
  const weekly = quotaPart(t.week, info.weekly);
  if (weekly) chunks.push(weekly);
  if (config.glm.showBalance && platform === 'cn' && info.balance != null) {
    chunks.push(paint(fmtBalance(info.balance), C.green));
  }
  if (!chunks.length) {
    if (info.refreshing) return paint(t.refreshing, C.dim);
    return paint(`${t.fail}: ${info.error || info.partialError || t.noData}`, shade('red'));
  }
  if (info.fallback) chunks.push(paint(t.stale, C.yellow));
  else if (info.partialError) chunks.push(paint(t.partial, C.yellow));
  return (config._showProvider ? paint('GLM ', C.cyan) : '') + chunks.join(paint(' · ', C.dim));
}

export function renderDeepSeek(info, config) {
  const zh = resolveLanguage(config.lang) === 'zh';
  if (!info.balances?.length) return paint(info.refreshing
    ? (zh ? 'DeepSeek 刷新中' : 'DeepSeek refreshing')
    : (zh ? 'DeepSeek 查询失败' : 'DeepSeek query failed'), info.refreshing ? C.dim : shade('red'));
  const balances = info.balances.map(({ currency, balance }) => paint(
    `${currency === 'CNY' ? '¥' : '$'}${balance.toFixed(2)}`, balance <= 0 ? shade('red') : C.green));
  if (info.fallback) balances.push(paint(zh ? '缓存' : 'cached', C.yellow));
  return (config._showProvider ? paint('DeepSeek ', C.cyan) : '') + balances.join(paint(' · ', C.dim));
}

export function renderMiniMax(info, config) {
  const zh = resolveLanguage(config.lang) === 'zh';
  const parts = [quotaPart('5h', info.five), quotaPart(zh ? '周' : 'wk', info.weekly)].filter(Boolean);
  if (!parts.length) return paint(info.refreshing
    ? (zh ? 'MiniMax 刷新中' : 'MiniMax refreshing')
    : (zh ? 'MiniMax 查询失败' : 'MiniMax query failed'), info.refreshing ? C.dim : shade('red'));
  if (info.fallback) parts.push(paint(zh ? '缓存' : 'cached', C.yellow));
  const configured = config.minimax?.level;
  const label = { go: 'Go', explore: 'Explore', build: 'Build' }[configured && configured !== 'auto' ? configured : info.level];
  const level = config.minimax?.showLevel !== false && label ? paint(`${label} `, C.yellow) : '';
  const provider = config._showProvider || !level ? paint('MiniMax ', C.cyan) : '';
  return provider + level + parts.join(paint(' · ', C.dim));
}

const fmtTokens = (n) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
  : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

function credentialMessage(provider, credential, lang) {
  const name = { glm: 'GLM', deepseek: 'DeepSeek', minimax: 'MiniMax' }[provider];
  return credential.mismatch
    ? `${name} ${lang === 'zh' ? 'Key 服务商不匹配' : 'key provider mismatch'}`
    : `${name} ${lang === 'zh' ? '未配置 Key' : 'no key'}`;
}

async function requestProvider(provider, options) {
  if (provider === 'glm') return (await import('./glm.mjs')).getGlmInfo(options);
  if (provider === 'minimax') return (await import('./minimax.mjs')).getMiniMaxInfo(options);
  return (await import('./deepseek.mjs')).getDeepSeekInfo(options);
}

async function startQuotaRefresh(provider, options, handoff) {
  let child;
  try {
    const { spawn } = await import('node:child_process');
    child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--refresh-worker'], {
      detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'],
    });
    // 先转交锁，再通过 stdin 发送参数。Key 和代理凭据无需出现在命令行或临时文件中。
    const started = new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.on('error', reject);
      child.stdin.on('error', reject);
    });
    await started;
    await handoff(child.pid);
    await new Promise((resolve, reject) => {
      child.stdin.once('error', reject);
      child.stdin.end(JSON.stringify({ provider, options }), (error) => error ? reject(error) : resolve());
    });
    return true;
  } catch {
    child?.stdin?.destroy();
    return false;
  } finally {
    child?.unref();
  }
}

async function queryProvider(provider, config, env, key, force = false, background = false) {
  const { proxyEnvironment } = await import('./proxy.mjs');
  const options = { key, ttlSec: config.cacheTtlSeconds, staleSec: config.staleSeconds,
    timeoutMs: config.timeoutMs, proxyEnv: proxyEnvironment(env), force };
  if (provider === 'glm') Object.assign(options, {
    platform: resolvePlatform(config, env), showBalance: config.glm.showBalance });
  if (provider === 'minimax') Object.assign(options, {
    platform: resolveMiniMaxPlatform(config, env), model: config.minimax.model, level: config.minimax.level });
  const scheduleRefresh = background ? (handoff) => startQuotaRefresh(provider, options, handoff) : undefined;
  return requestProvider(provider, { ...options, scheduleRefresh });
}

function demoInfo(provider) {
  if (provider === 'deepseek') return { balances: [{ currency: 'CNY', balance: 97.81 }] };
  if (provider === 'minimax') return { five: { usedPct: 38 }, weekly: { usedPct: 12 } };
  const now = Date.now();
  return { level: 'pro', five: { usedPct: 38, resetMs: now + 132 * 60000 },
    weekly: { usedPct: 12, resetMs: now + 82 * 3600000 }, balance: 46.2 };
}

export async function render(input, config, { background = false } = {}) {
  if (!input || typeof input !== 'object') input = {};
  config = { ...config, lang: resolveLanguage(config.lang) };
  const t = L[config.lang];
  const cwd = [input.workspace?.current_dir, input.cwd, input.worktree?.path]
    .find((dir) => typeof dir === 'string' && dir.length > 0) ?? process.cwd();
  const parts = {};
  let settingsPromise;
  const settings = () => settingsPromise ??= config._demo ? Promise.resolve({}) : loadClaudeSettingsEnv();
  const showTokens = config.segments.includes('tok');
  const totalsPromise = showTokens || config.segments.includes('speed')
    ? (config._demo ? { total: 11_900_000, input: 104700, output: 94500,
      cacheRead: 11_700_000, cacheCreation: 800, samples: [{ tokens: 1500, ms: 10000 }] }
      : input.transcript_path ? import('./tokens.mjs').then(({ sessionTokenTotals, tokenTotals }) =>
        (showTokens ? sessionTokenTotals : tokenTotals)(input.transcript_path)) : null)
    : null;
  const providersPromise = config.segments.some((s) => s === 'auto' || PROVIDERS.includes(s))
    ? (async () => {
      const env = await settings();
      const segments = resolveSegments(config, env);
      const providers = segments.filter((s) => PROVIDERS.includes(s));
      const providerConfig = { ...config, _showProvider: providers.length > 1 };
      const platform = resolvePlatform(config, env);
      await Promise.all(providers.map(async (seg) => {
        const credential = config._demo ? null : resolveCredential(seg, env);
        if (credential && !credential.key) {
          parts[seg] = paint(credentialMessage(seg, credential, config.lang), C.yellow);
          return;
        }
        const info = config._demo ? demoInfo(seg) : await queryProvider(seg, config, env, credential.key, false, background);
        parts[seg] = { glm: renderGlm, deepseek: renderDeepSeek, minimax: renderMiniMax }[seg](info, providerConfig, platform);
      }));
      return segments;
    })() : config.segments;

  // 最终按配置顺序输出。tok 和 speed 共用一次会话扫描。
  const localParts = Promise.all(config.segments.map(async (seg) => {
    switch (seg) {
      case 'model': {
        const name = input.model?.display_name || input.model?.id || '';
        if (name) parts.model = paint(name, C.cyan);
        break;
      }
      case 'dir': {
        parts.dir = paint(path.basename(cwd) || cwd, shade('blue'));
        break;
      }
      case 'git': {
        const checkout = await gitCheckout(cwd);
        const branch = checkout?.branch ?? gitLabel(input.worktree?.branch);
        const worktree = checkout?.worktree || gitLabel(input.worktree?.name)
          || gitLabel(input.workspace?.git_worktree);
        const label = [worktree ? '🌳' : '', branch].filter(Boolean).join(' ');
        if (label) parts.git = paint(label, shade('magenta'));
        break;
      }
      case 'ctx': {
        const usage = await contextUsage(input, config);
        if (usage) {
          const used = Math.min(100, Math.round(usage.usedPct));
          const displayed = config.contextDisplay === 'used' ? used : 100 - used;
          parts.ctx = paint(`${t.ctx} ${usage.estimated ? '~' : ''}${displayed}%`,
            used >= 85 ? shade('red') : used >= 60 ? C.yellow : C.green);
        } else parts.ctx = paint(`${t.ctx} --`, C.dim);
        break;
      }
      case 'tok': {
        const totals = await totalsPromise;
        if (totals) {
          const cacheShare = totals.total > 0
            ? (totals.cacheRead + totals.cacheCreation) / totals.total * 100 : 0;
          const roundedShare = cacheShare.toFixed(2);
          const cachePct = roundedShare === '100.00' && (totals.input > 0 || totals.output > 0)
            ? '>99.99' : roundedShare;
          parts.tok = paint(`tok ${totals.partial ? '~' : ''}${fmtTokens(totals.total)} ` +
            `↑${fmtTokens(totals.input)} ↓${fmtTokens(totals.output)} c${cachePct}%`, C.cyan);
        } else parts.tok = paint('tok --', C.dim);
        if (config._demo || config.deepseek?.showCost === false) break;
        const model = input.model?.id || input.model?.display_name || '';
        const hasDeepSeekUsage = totals?.deepSeekCost > 0 || totals?.deepSeekUnpriced > 0;
        if (!hasDeepSeekUsage && !/^deepseek-/i.test(model)) break;
        if (detectProvider(resolveBaseUrl(await settings(), process.env)) !== 'deepseek') break;
        const yuan = (totals?.deepSeekCost ?? 0) / DEEPSEEK_COST_UNITS_PER_YUAN;
        const amount = yuan === 0 ? '--' : yuan < 0.0001 ? '<¥0.0001' : `¥${yuan.toFixed(4)}`;
        const partial = yuan > 0 && (totals.partial || totals.deepSeekUnpriced > 0);
        const suffix = partial ? (config.lang === 'zh' ? '（部分）' : ' (partial)') : '';
        parts.tok += paint(' · ', C.dim) + paint(`${amount}${suffix}`, yuan > 0 ? C.cyan : C.dim);
        break;
      }
      case 'speed': {
        const totals = await totalsPromise;
        const speed = totals?.samples.length
          ? (await import('./tokens.mjs')).generationSpeed(totals.samples, config.speedSamples) : null;
        parts.speed = speed === null ? paint('-- tok/s', C.dim) : paint(`${Math.round(speed)} tok/s`, C.cyan);
        break;
      }
    }
  }));

  const [segments] = await Promise.all([providersPromise, localParts]);
  return segments.map((s) => parts[s]).filter(Boolean).join(paint(' | ', C.dim));
}

// ── 入口 ────────────────────────────────────────────────────
export async function main(installDir = SCRIPT_DIR, state) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--refresh-worker') {
    const request = await readStdinJson();
    if (PROVIDERS.includes(request?.provider) && request.options?.key) {
      await requestProvider(request.provider, { ...request.options, inheritedLock: true });
    }
    return;
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`glm-statusline — Claude Code 的额度、余额与会话用量状态栏

用法：glm-statusline [选项]

  --setup       安装运行文件并配置 Claude Code（已有设置自动备份）
  --demo        使用假数据预览，不请求接口
  --query       强制查询配置中 auto / glm / deepseek / minimax 段并输出 JSON
  --version     显示版本
  --help        显示帮助

无选项时从 stdin 读取 Claude Code 会话 JSON，输出一行状态栏。
用户配置：~/.claude/glm-statusline.json
也可通过 GLM_STATUSLINE_CONFIG 指定配置文件。`);
    return;
  }
  if (args.includes('--version') || args.includes('-v')) {
    console.log(JSON.parse(await fs.readFile(path.join(SCRIPT_DIR, 'package.json'), 'utf8')).version);
    return;
  }
  if (args.some((arg) => !['--setup', '--demo', '--query'].includes(arg)) || args.length > 1) {
    throw new Error('请每次使用一个选项；运行 glm-statusline --help 查看用法');
  }
  if (args.includes('--setup')) {
    const { setup } = await import('./setup.mjs');
    const result = await setup();
    console.log(`已配置 Claude Code：${result.settingsPath}`);
    console.log(`用户配置：${result.configPath}`);
    const update = (await loadConfig()).autoUpdate;
    if (update.enabled) {
      const mode = update.channel === 'patch' ? '自动安装补丁版' : '仅提示新版本';
      console.log(`每 ${update.intervalHours} 小时检查更新，${mode}。设置 autoUpdate.enabled 为 false 可关闭。`);
    }
    if (result.configBackupPath) {
      console.log(`原状态栏配置备份：${result.configBackupPath}`);
      if (result.costMigrated) console.log('DeepSeek 费用已合并到 tok 分段。');
      if (result.updateAdded) console.log('已补齐 autoUpdate 配置，保留已有设置。');
      if (result.contextAdded) console.log('已补齐 contextDisplay 配置，默认显示上下文剩余比例。');
      if (!result.costMigrated && !result.updateAdded && !result.contextAdded) {
        console.log('状态栏配置已替换为默认配置，启用 tok、speed 和 auto。');
      }
    }
    if (result.backupPath) console.log(`原设置备份：${result.backupPath}`);
    console.log('当前会话下次刷新状态栏时生效。');
    return;
  }
  if (process.argv.includes('--demo')) {
    const config = await loadConfig();
    const fake = {
      model: { display_name: 'GLM-4.6' },
      context_window: { used_percentage: 13 },
      workspace: { current_dir: process.cwd() },
    };
    const line = await render(fake, { ...config, _demo: true });
    console.log(line);
    return;
  }

  if (process.argv.includes('--query')) {
    const [config, env] = await Promise.all([loadConfig(), loadClaudeSettingsEnv()]);
    const providers = resolveSegments(config, env).filter((s) => PROVIDERS.includes(s));
    if (!providers.length) throw new Error(config.segments.includes('auto')
      ? 'auto 无法识别 ANTHROPIC_BASE_URL；请配置支持的接口地址，或手动指定服务商分段及其专用 Key'
      : '请在 segments 中配置 auto、glm、deepseek 或 minimax');
    const entries = await Promise.all(providers.map(async (provider) => {
      const credential = resolveCredential(provider, env);
      if (!credential.key) {
        process.exitCode = 1;
        return [provider, { ok: false, error: credentialMessage(provider, credential, resolveLanguage(config.lang)) }];
      }
      return [provider, await queryProvider(provider, { ...config, cacheTtlSeconds: 0 }, env, credential.key, true)];
    }));
    const results = Object.fromEntries(entries);
    console.log(JSON.stringify(providers.length === 1 ? results[providers[0]] : results, null, 2));
    return;
  }

  if (state?.active === path.basename(SCRIPT_DIR)) {
    const { migratePatchConfig } = await import('./setup.mjs');
    await migratePatchConfig(installDir).catch(error => {
      if (process.env.GLM_STATUSLINE_DEBUG) console.error('配置迁移失败：', error.message);
    });
  }
  const [input, config] = await Promise.all([readStdinJson(), loadConfig()]);
  let line = await render(input, config, { background: true });
  if (state && line) {
    const { updateNotice } = await import('./update.mjs');
    const notice = await updateNotice(installDir, state, config.autoUpdate, resolveLanguage(config.lang)).catch(() => '');
    if (notice) line += paint(' | ', C.dim) + paint(notice, notice.startsWith('✓') ? C.green : C.yellow);
  }
  if (line) console.log(line);
}

async function isEntryPoint(entry) {
  if (!entry) return false;
  const target = fileURLToPath(import.meta.url);
  const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  if (same(path.resolve(entry), target)) return true;
  // npm 的符号链接和 Windows 的 8.3 短路径仍需解析两边的真实路径。
  const [actualEntry, actualTarget] = await Promise.all([entry, target].map((p) => fs.realpath(p).catch(() => p)));
  return same(actualEntry, actualTarget);
}

async function start() {
  if (process.argv.includes('--setup') || process.argv.includes('--refresh-worker')) return main();
  const { readState, activeRuntime, checkUpdate } = await import('./update.mjs');
  const state = await readState(SCRIPT_DIR);
  if (process.argv[2] === '--update-worker' && process.argv.length === 3) {
    // 父进程写入子进程 PID 后才关闭管道。
    await readStdinJson();
    if (state) {
      const { proxyEnvironment } = await import('./proxy.mjs');
      const [config, env] = await Promise.all([loadConfig(), loadClaudeSettingsEnv()]);
      await checkUpdate(SCRIPT_DIR, config.autoUpdate, { inherit: true, proxyEnv: proxyEnvironment(env) });
    }
    return;
  }
  const run = await activeRuntime(SCRIPT_DIR, state);
  if (run) return run(SCRIPT_DIR, state);
  return main(SCRIPT_DIR, state?.active ? { ...state, notifySuccess: false } : state);
}

if (await isEntryPoint(process.argv[1])) start().catch((e) => {
  if (process.argv.length > 2) {
    console.error(e.message);
    process.exitCode = 1;
    return;
  }
  // 状态栏脚本绝不能抛错——最坏情况输出一行占位
  console.log(paint('glm-statusline', C.dim));
  if (process.env.GLM_STATUSLINE_DEBUG) console.error(e);
});
