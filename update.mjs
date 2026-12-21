import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { acquireLock, recoverLock } from './cache.mjs';
import { atomicWrite, RUNTIME_FILES } from './setup.mjs';
import { fetchWithProxy } from './proxy.mjs';

const run = promisify(execFile);
const registry = 'https://registry.npmjs.org/@wenxingyu%2fglm-statusline/latest';
const name = '@wenxingyu/glm-statusline';
const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const hour = 3600000;

export function updatePlan(current, latest) {
  if (!stable.test(current) || !stable.test(latest)) return 'none';
  const parts = current.split('.').map(Number);
  for (const [i, value] of latest.split('.').map(Number).entries()) {
    if (value < parts[i]) return 'none';
    if (value > parts[i]) return i === 2 ? 'patch' : 'manual';
  }
  return 'none';
}

export async function readState(dir) {
  try {
    const state = JSON.parse(await fs.readFile(path.join(dir, 'update-state.json'), 'utf8'));
    if (state.installation && stable.test(state.version)) return state;
  } catch { /* 仅 --setup 部署的稳定版参与更新。 */ }
}

export async function activeRuntime(dir, state) {
  if (!/^patch-[a-zA-Z0-9_-]{6}$/.test(state?.active)) return;
  try {
    const entry = path.join(dir, state.active, 'statusline.mjs');
    const runtime = await import(pathToFileURL(entry).href);
    if (typeof runtime.main === 'function') return runtime.main;
  } catch { /* 文件损坏时使用手动安装的版本。 */ }
}

async function download(url, proxyEnv) {
  const response = await fetchWithProxy(url, { redirect: 'error', signal: AbortSignal.timeout(15000) }, proxyEnv);
  if (!response.ok) throw new Error('npm HTTP ' + response.status);
  return response;
}

export async function stagePatch(dir, pkg, bytes) {
  const digest = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
  if (digest !== pkg.dist.integrity) throw new Error('npm integrity mismatch');
  const stage = await fs.mkdtemp(path.join(dir, 'patch-'));
  try {
    const archive = path.join(stage, 'package.tgz');
    await fs.writeFile(archive, bytes);
    // 只读取已知文件的内容，归档中的路径和链接不会写入安装目录。
    for (const file of RUNTIME_FILES) {
      const { stdout } = await run('tar', ['-xOzf', 'package.tgz', 'package/' + file],
        { cwd: stage, windowsHide: true, timeout: 5000, encoding: 'buffer' });
      if (!stdout.length) throw new Error('Missing runtime file: ' + file);
      await fs.writeFile(path.join(stage, file), stdout);
    }
    await fs.unlink(archive);
    const manifest = JSON.parse(await fs.readFile(path.join(stage, 'package.json'), 'utf8'));
    if (manifest.name !== name || manifest.version !== pkg.version) throw new Error('Unexpected package');
    const options = { cwd: stage, windowsHide: true, timeout: 10000 };
    const { stdout } = await run(process.execPath, ['statusline.mjs', '--version'], options);
    if (stdout.trim() !== pkg.version) throw new Error('Unexpected version');
    await run(process.execPath, ['statusline.mjs', '--demo'], options);
    await run(process.execPath, ['--input-type=module', '-e',
      "import {main} from './statusline.mjs'; if (typeof main !== 'function') process.exit(1)"], options);
    return path.basename(stage);
  } catch (error) {
    await fs.rm(stage, { recursive: true, force: true });
    throw error;
  }
}

function due(state, config) {
  const age = Date.now() - state.checkedAt;
  return config.enabled && (age < 0 || age >= config.intervalHours * hour);
}

async function lockUpdate(file, inherit = false) {
  const release = await acquireLock(file, { inherit });
  if (release) return release;
  await recoverLock(file);
  return acquireLock(file);
}

export async function checkUpdate(dir, config, { inherit = false, proxyEnv = process.env } = {}) {
  const file = path.join(dir, 'update-state.json');
  const release = await lockUpdate(file, inherit);
  if (!release) return;
  try {
    const state = await readState(dir);
    if (!state || !due(state, config)) return;
    const next = { ...state, checkedAt: Date.now() };
    try {
      const pkg = await (await download(registry, proxyEnv)).json();
      if (pkg.name !== name || !stable.test(pkg.version)) throw new Error('Invalid npm metadata');
      const plan = updatePlan(state.version, pkg.version);
      if (plan === 'patch' && config.channel === 'patch') {
        const url = 'https://registry.npmjs.org/' + name + '/-/glm-statusline-' + pkg.version + '.tgz';
        const bytes = Buffer.from(await (await download(url, proxyEnv)).arrayBuffer());
        next.active = await stagePatch(dir, pkg, bytes);
        next.version = pkg.version;
        next.notifySuccess = config.notify;
        delete next.available;
      } else {
        next.available = plan === 'none' ? null : pkg.version;
      }
      next.failures = 0;
    } catch {
      next.failures = (state.failures || 0) + 1;
    }
    // 手动安装会重置安装标识，过时的后台任务应放弃切换。
    if ((await readState(dir))?.installation === state.installation) {
      await atomicWrite(file, JSON.stringify(next));
    }
  } finally {
    await release();
  }
}

async function scheduleCheck(dir) {
  const release = await lockUpdate(path.join(dir, 'update-state.json'));
  if (!release) return;
  let child;
  try {
    if (!release.handoff) return await release();
    const env = { ...process.env };
    if (env.GLM_STATUSLINE_CONFIG) env.GLM_STATUSLINE_CONFIG = path.resolve(env.GLM_STATUSLINE_CONFIG);
    child = spawn(process.execPath, [path.join(dir, 'statusline.mjs'), '--update-worker'],
      { cwd: dir, env, detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.on('error', reject);
      child.stdin.on('error', reject);
    });
    await release.handoff(child.pid);
    child.stdin.end('{}');
  } catch {
    child?.stdin?.destroy();
    await release();
  } finally {
    child?.unref();
  }
}

export async function updateNotice(dir, state, config, lang, now = Date.now()) {
  if (!state || !config.enabled) return '';
  if (due(state, config)) await scheduleCheck(dir);
  if (!config.notify) return '';
  const available = stable.test(state.available) && updatePlan(state.version, state.available) !== 'none';
  const updated = !available && !(state.failures >= 3);
  if (updated && (!state.active || state.notifySuccess === false)) return '';
  const file = path.join(dir, updated ? 'update-success.json' : 'update-notice.json');
  const day = new Date(now).toDateString();
  const id = updated ? [state.installation, state.active, state.version].join('/')
    : [state.installation, day, available ? state.available : 'failed'].join('/');
  const notice = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
  if (notice?.id !== id) await atomicWrite(file, JSON.stringify({ id, start: now }));
  else if (now - notice.start >= 600000) return '';
  if (updated) return (lang === 'zh' ? '✓ 已更新至 v' : '✓ Updated to v') + state.version;
  if (!available) return lang === 'zh' ? '自动更新失败' : 'Auto-update failed';
  return '↑ v' + state.available + (lang === 'zh' ? ' 可更新' : ' available');
}
