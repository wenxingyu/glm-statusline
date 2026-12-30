import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrateCostSegments } from './config.mjs';
import { acquireLock, recoverLock } from './cache.mjs';

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const RUNTIME_FILES = ['statusline.mjs', 'update.mjs', 'glm.mjs', 'deepseek.mjs', 'deepseek-pricing.mjs', 'minimax.mjs', 'tokens.mjs', 'cache.mjs',
  'proxy.mjs', 'setup.mjs', 'package.json', 'config.mjs', 'config.json', 'LICENSE'];
const CONFIG_REVISION = 4;

function shellQuote(value) {
  if (process.platform === 'win32') {
    // 参数路径保留引号以支持空格；正斜杠同时适用于 PowerShell、CMD 和 Git Bash。
    const normalized = value.replaceAll('\\', '/');
    if (/["\r\n$`%]/.test(normalized)) throw new Error('安装路径包含不支持的 shell 特殊字符');
    return `"${normalized}"`;
  }
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function readOptional(file) {
  try { return await fs.readFile(file); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return null;
  }
}

export async function atomicWrite(file, contents) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, contents, { flag: 'wx', mode: 0o600 });
    await fs.rename(tmp, file);
  } finally {
    await fs.unlink(tmp).catch(() => {});
  }
}

function parseConfig(original) {
  let config;
  try { config = JSON.parse(original.toString('utf8').replace(/^\uFEFF/, '')); } catch { return null; }
  return config && typeof config === 'object' && !Array.isArray(config) ? config : null;
}

function migrateConfig(config, revision, defaults) {
  const segments = revision === 1 ? migrateCostSegments(config.segments) : config.segments;
  const costMigrated = segments !== config.segments;
  if (costMigrated) config.segments = segments;
  const update = typeof config.autoUpdate === 'boolean' ? { enabled: config.autoUpdate } : config.autoUpdate;
  const updateAdded = revision < 3 && (typeof config.autoUpdate === 'boolean' ||
    Object.keys(defaults.autoUpdate).some(key => !Object.hasOwn(update ?? {}, key)));
  const contextAdded = !Object.hasOwn(config, 'contextDisplay');
  if (!costMigrated && !updateAdded && !contextAdded) return {};
  if (updateAdded) config.autoUpdate = { ...defaults.autoUpdate, ...update };
  if (contextAdded) config.contextDisplay = defaults.contextDisplay;
  return { next: JSON.stringify(config, null, 2) + '\n', costMigrated, updateAdded, contextAdded };
}

async function readSetupState(statePath) {
  const stateBytes = await readOptional(statePath);
  let state = { configRevision: 0 };
  if (stateBytes !== null) {
    try { state = JSON.parse(stateBytes.toString('utf8')); } catch {
      throw new Error(`安装状态不是有效 JSON，请先修复：${statePath}`);
    }
    if (!Number.isInteger(state?.configRevision) || state.configRevision < 1) {
      throw new Error(`安装状态无效，请先修复：${statePath}`);
    }
  }
  return state;
}

async function installConfig(configPath, installDir, { patch = false } = {}) {
  const statePath = path.join(installDir, 'setup-state.json');
  const state = await readSetupState(statePath);
  if (patch && (!state.configRevision || state.configRevision >= CONFIG_REVISION)) return;
  const original = await readOptional(configPath);
  if (patch && original === null) return;
  const config = original && parseConfig(original);
  // 已有新字段的配置即使没有安装记录，也不按旧版配置重置。
  const legacy = !state.configRevision && !Object.hasOwn(config ?? {}, 'contextDisplay');
  const defaults = await fs.readFile(path.join(SOURCE_DIR, 'config.json'));
  const migration = config && state.configRevision > 0 && state.configRevision < CONFIG_REVISION
    ? migrateConfig(config, state.configRevision, JSON.parse(defaults)) : {};
  const next = original === null || legacy ? defaults : migration.next;
  let configBackupPath = null;
  if (next) {
    if (original !== null) {
      configBackupPath = `${configPath}.backup-${Date.now()}-${randomUUID()}`;
      // 原始字节备份成功后才替换；即使旧 JSON 损坏也能完整恢复。
      await fs.writeFile(configBackupPath, original, { flag: 'wx', mode: 0o600 });
      if (!original.equals(await fs.readFile(configPath))) throw new Error('迁移期间配置已修改，请重试');
    }
    await atomicWrite(configPath, next);
  }
  if (state.configRevision < CONFIG_REVISION && (config || next)) {
    await atomicWrite(statePath, `${JSON.stringify({ ...state, configRevision: CONFIG_REVISION })}\n`);
  }
  return { configBackupPath, costMigrated: !!migration.costMigrated, updateAdded: !!migration.updateAdded,
    contextAdded: !!migration.contextAdded };
}

// 旧版更新器只切换入口，由生效后的补丁在首次渲染时迁移，多个会话共用一把锁。
export async function migratePatchConfig(installDir) {
  const statePath = path.join(installDir, 'setup-state.json');
  const { configRevision } = await readSetupState(statePath);
  if (!configRevision || configRevision >= CONFIG_REVISION) return;
  let release = await acquireLock(statePath);
  if (!release) {
    await recoverLock(statePath);
    release = await acquireLock(statePath);
  }
  if (!release) return;
  try {
    const configPath = path.join(path.dirname(installDir), 'glm-statusline.json');
    await installConfig(configPath, installDir, { patch: true });
  } finally {
    await release();
  }
}

export async function setup({ claudeDir = path.join(os.homedir(), '.claude') } = {}) {
  const settingsPath = path.join(claudeDir, 'settings.json');
  const configPath = path.join(claudeDir, 'glm-statusline.json');
  const installDir = path.join(claudeDir, 'glm-statusline');
  // PowerShell 不能直接执行带引号的可执行文件路径；其 & 调用语法又不兼容 CMD/Bash。
  // Windows 使用 PATH 中的 node 作为三种 shell 都能识别的命令，脚本路径仍单独引用。
  const executable = process.platform === 'win32' ? 'node' : shellQuote(process.execPath);
  const command = `${executable} ${shellQuote(path.join(installDir, 'statusline.mjs'))}`;
  let original = null;
  let settings = {};
  try {
    original = await fs.readFile(settingsPath, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (original !== null) {
    try { settings = JSON.parse(original); } catch {
      throw new Error(`配置不是有效 JSON，请先修复：${settingsPath}`);
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      throw new Error(`配置必须是 JSON 对象：${settingsPath}`);
    }
  }

  // 先部署运行文件，再切换入口；npx 缓存清理和 npm 升级不会破坏入口路径。
  await fs.mkdir(installDir, { recursive: true });
  for (const file of RUNTIME_FILES) {
    const source = path.join(SOURCE_DIR, file);
    const destination = path.join(installDir, file);
    if (source !== destination) await fs.copyFile(source, destination);
  }
  const configResult = await installConfig(configPath, installDir);
  const { version } = JSON.parse(await fs.readFile(path.join(SOURCE_DIR, 'package.json'), 'utf8'));
  await atomicWrite(path.join(installDir, 'update-state.json'), JSON.stringify({
    version, checkedAt: Date.now(), installation: randomUUID(),
  }));

  let backupPath = null;
  if (settings.statusLine?.type !== 'command' || settings.statusLine?.command !== command) {
    if (original !== null) {
      backupPath = `${settingsPath}.backup-${Date.now()}-${randomUUID()}`;
      await fs.writeFile(backupPath, original, { flag: 'wx', mode: 0o600 });
    }
    settings.statusLine = { type: 'command', command };
    await atomicWrite(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  }
  return { settingsPath, configPath, backupPath, ...configResult, installDir };
}
