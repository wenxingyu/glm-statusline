import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { setup, migratePatchConfig, RUNTIME_FILES } from '../setup.mjs';
import { normalizeConfig } from '../statusline.mjs';
import { checkUpdate as check, readState, updateNotice, updatePlan } from '../update.mjs';

const checkUpdate = (dir, config) => check(dir, config, { proxyEnv: {} });

const defaults = normalizeConfig({}).autoUpdate;
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'glm-update-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const claudeDir = path.join(root, '.claude');
  const { configPath, installDir } = await setup({ claudeDir });
  const state = await readState(installDir);
  const expire = async () => {
    const current = await readState(installDir);
    await fs.writeFile(path.join(installDir, 'update-state.json'), JSON.stringify({ ...current, checkedAt: 0 }));
  };
  await expire();
  const version = state.version.replace(/\d+$/, number => String(Number(number) + 1));
  const pkg = { name: '@wenxingyu/glm-statusline', version };
  return { root, claudeDir, configPath, installDir, state, expire, pkg };
}

test('only stable same-minor patches install silently', () => {
  assert.equal(updatePlan('1.0.9', '1.0.10'), 'patch');
  assert.equal(updatePlan('1.0.9', '1.1.0'), 'manual');
  assert.equal(updatePlan('1.0.9', '2.0.0'), 'manual');
  for (const version of ['1.0.9', '1.0.8', '1.0.10-beta.0', '../1.0.10']) {
    assert.equal(updatePlan('1.0.9', version), 'none');
  }
  assert.equal(normalizeConfig({ autoUpdate: { enabled: false } }).autoUpdate.enabled, false);
});

test('manual notices are localized, optional and shown for ten minutes each day', async (t) => {
  const { installDir, state, pkg } = await fixture(t);
  state.available = pkg.version;
  const time = new Date(2026, 10, 8, 12).getTime();
  const show = (lang, now) => updateNotice(installDir, state, defaults, lang, now);
  assert.equal(await show('zh', time), '↑ v' + pkg.version + ' 可更新');
  assert.equal(await show('en', time + 599999), '↑ v' + pkg.version + ' available');
  assert.equal(await show('zh', time + 600000), '');
  assert.ok(await show('zh', time + 86400000));
  assert.equal(await updateNotice(installDir, state, { ...defaults, notify: false }, 'zh'), '');
});

test('failed checks retain runtime and warn only after three attempts', async (t) => {
  const { installDir, expire, state, pkg } = await fixture(t);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    ...pkg, dist: { integrity: 'sha512-invalid' },
  })));
  await checkUpdate(installDir, { ...defaults, enabled: false });
  assert.equal(fetch.mock.callCount(), 0);
  for (let i = 1; i <= 3; i++) {
    await expire();
    await checkUpdate(installDir, defaults);
    const saved = await readState(installDir);
    assert.equal(saved.version, state.version);
    assert.equal(saved.failures, i);
    assert.equal(await updateNotice(installDir, saved, defaults, 'zh'), i === 3 ? '自动更新失败' : '');
  }
  await expire();
  await checkUpdate(installDir, { ...defaults, channel: 'notify' });
  assert.equal((await readState(installDir)).available, pkg.version);
  assert.equal(fetch.mock.callCount(), 7);
});

test('patch migration backs up once across sessions and leaves existing preferences intact', async (t) => {
  const { installDir, configPath, claudeDir } = await fixture(t);
  const statePath = path.join(installDir, 'setup-state.json');
  const backups = async () => (await fs.readdir(claudeDir)).filter(file => file.startsWith('glm-statusline.json.backup-'));
  const migrate = () => Promise.all(Array.from({ length: 4 }, () => migratePatchConfig(installDir)));
  const custom = '{"contextDisplay":"used","lang":"en"}\r\n';
  await fs.writeFile(statePath, '{"configRevision":3}');
  await fs.writeFile(configPath, custom);
  await migrate();
  assert.equal(await fs.readFile(configPath, 'utf8'), custom);
  assert.equal((await backups()).length, 0);
  await fs.writeFile(statePath, '{"configRevision":3}');
  await fs.writeFile(configPath, '{broken');
  await migratePatchConfig(installDir);
  assert.equal(await fs.readFile(configPath, 'utf8'), '{broken');
  const original = '{"autoUpdate":{"notify":false}}';
  await fs.writeFile(configPath, original);
  await migrate();
  assert.deepEqual(JSON.parse(await fs.readFile(configPath, 'utf8')),
    { autoUpdate: { notify: false }, contextDisplay: 'remaining' });
  await fs.writeFile(configPath, original);
  await migratePatchConfig(installDir);
  assert.equal(await fs.readFile(configPath, 'utf8'), original);
  const files = await backups();
  assert.equal(files.length, 1);
  assert.equal(await fs.readFile(path.join(claudeDir, files[0]), 'utf8'), original);
});

test('patch migration leaves user edits made during backup intact and retries safely', async (t) => {
  const { installDir, configPath } = await fixture(t);
  const statePath = path.join(installDir, 'setup-state.json');
  await fs.writeFile(statePath, '{"configRevision":3}');
  await fs.writeFile(configPath, '{}');
  const edited = '{"contextDisplay":"used"}';
  const write = fs.writeFile.bind(fs);
  t.mock.method(fs, 'writeFile', async (file, ...args) => {
    await write(file, ...args);
    if (String(file).startsWith(configPath + '.backup-')) await write(configPath, edited);
  });
  await assert.rejects(migratePatchConfig(installDir), /配置已修改/);
  assert.equal(JSON.parse(await fs.readFile(statePath, 'utf8')).configRevision, 3);
  await migratePatchConfig(installDir);
  assert.equal(await fs.readFile(configPath, 'utf8'), edited);
  assert.equal(JSON.parse(await fs.readFile(statePath, 'utf8')).configRevision, 4);
});

test('concurrent checks activate a verified patch once and manual setup resets it', async (t) => {
  const { root, installDir, configPath, claudeDir, state, pkg } = await fixture(t);
  const config = JSON.stringify({ segments: ['model'] });
  await fs.writeFile(configPath, config);
  await fs.writeFile(path.join(installDir, 'setup-state.json'), '{"configRevision":3}');
  const source = path.join(root, 'package');
  await fs.mkdir(source);
  for (const file of RUNTIME_FILES) await fs.copyFile(path.join(installDir, file), path.join(source, file));
  await fs.writeFile(path.join(source, 'package.json'), JSON.stringify(pkg));
  const bytes = execFileSync('tar', ['-czf', '-', 'package'], { cwd: root });
  pkg.dist = { integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') };
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    new Response(url.endsWith('/latest') ? JSON.stringify(pkg) : bytes));
  await Promise.all(Array.from({ length: 4 }, () => checkUpdate(installDir, defaults)));
  await checkUpdate(installDir, defaults);
  assert.equal(fetch.mock.callCount(), 2);
  const version = () => execFileSync(process.execPath, [path.join(installDir, 'statusline.mjs'), '--version'],
    { encoding: 'utf8' }).trim();
  assert.equal(version(), pkg.version);
  assert.equal(await fs.readFile(configPath, 'utf8'), config);
  const saved = await readState(installDir);
  const render = () => execFileSync(process.execPath, [path.join(installDir, 'statusline.mjs')],
    { input: '{"model":{"display_name":"Test"}}', encoding: 'utf8',
      env: { ...process.env, GLM_STATUSLINE_CONFIG: configPath, LC_ALL: 'zh_CN.UTF-8' } });
  assert.ok(render().includes('✓ 已更新至 v' + pkg.version));
  const { start } = JSON.parse(await fs.readFile(path.join(installDir, 'update-success.json'), 'utf8'));
  const show = (elapsed, config = defaults) => updateNotice(installDir, saved, config, 'en', start + elapsed);
  assert.equal(await show(1000, { ...defaults, notify: false }), '');
  assert.equal(await show(599999), '✓ Updated to v' + pkg.version);
  assert.equal(await show(600000), '');
  assert.equal(await show(86400000), '');
  assert.equal(await updateNotice(installDir, { ...saved, notifySuccess: false }, defaults, 'zh', start), '');
  assert.deepEqual(JSON.parse(await fs.readFile(configPath, 'utf8')),
    { segments: ['model'], contextDisplay: 'remaining' });
  await setup({ claudeDir });
  assert.equal(version(), state.version);
  assert.doesNotMatch(render(), /已更新至/);
});

test('installed status line checks in the background and shows manual notices on the next render', async (t) => {
  const { root, installDir, configPath, state } = await fixture(t);
  const version = (Number(state.version.split('.')[0]) + 1) + '.0.0';
  const preload = path.join(root, 'mock.cjs');
  await fs.writeFile(preload, "global.fetch = async () => new Response(JSON.stringify({name:'@wenxingyu/glm-statusline',version:'" + version + "'}));");
  await fs.writeFile(configPath, JSON.stringify({ segments: ['model'], lang: 'zh' }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.dirname(configPath),
    GLM_STATUSLINE_CONFIG: configPath, NODE_OPTIONS: '--require ' + JSON.stringify(preload) };
  for (const key of Object.keys(env)) {
    if (/^(https?|all|no)_proxy$/i.test(key)) delete env[key];
  }
  const render = () => execFileSync(process.execPath, [path.join(installDir, 'statusline.mjs')],
    { input: '{"model":{"display_name":"Test"}}', encoding: 'utf8', env, timeout: 10000 });
  assert.doesNotMatch(render(), /可更新/);
  for (let i = 0; i < 200 && !(await readState(installDir)).available; i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal((await readState(installDir)).available, version);
  assert.ok(render().includes('↑ v' + version + ' 可更新'));
});
