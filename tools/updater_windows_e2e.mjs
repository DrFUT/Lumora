import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { resolve, join } from 'node:path';
import { chromium } from '@playwright/test';

// Local acceptance harness only. Never uses the normal application identifier,
// normal installation directory, existing signing key, or normal database.
const root = resolve('.rc-runtime/updater-e2e');
for (const [file, version] of [['old.json', '1.0.0'], ['new.json', '1.0.1']]) {
  const config = JSON.parse(await readFile(join(root, file), 'utf8'));
  assert.equal(config.identifier, 'com.lumora.updater-e2e');
  assert.equal(config.productName, 'Lumora Updater E2E');
  assert.equal(config.version, version);
  assert.deepEqual(config.plugins.updater.endpoints, ['http://127.0.0.1:18765/update/latest.json']);
}
const installDir = join(root, 'install');
const executable = join(installDir, 'app.exe');
const bundleDir = resolve('.cargo-target/debug/bundle/nsis');
const oldInstaller = join(bundleDir, 'Lumora Updater E2E_1.0.0_x64-setup.exe');
const newInstaller = join(bundleDir, 'Lumora Updater E2E_1.0.1_x64-setup.exe');
const payload = await readFile(newInstaller);
const signature = (await readFile(`${newInstaller}.sig`, 'utf8')).trim();
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const initialExeHash = { value: null };
const results = [];
const delay = (ms) => new Promise(r => { const timer = setTimeout(r, ms); timer.unref(); });
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch (e) { last = e; }
    await delay(250);
  }
  throw new Error(`Timed out: ${last?.message || fn.toString()}`);
}
async function record(name, fn) {
  const started = new Date().toISOString();
  try {
    const detail = await fn();
    results.push({ name, started, result: 'passed', detail });
    console.log(`PASS ${name}: ${JSON.stringify(detail)}`);
  } catch (error) {
    results.push({ name, started, result: 'failed', error: String(error.stack || error) });
    console.error(`FAIL ${name}: ${error.stack || error}`);
    throw error;
  } finally { await writeFile(join(root, 'results.json'), JSON.stringify(results, null, 2)); }
}
let mode = 'same', requests = [], browser, page, oldProcess;
let activePayload = payload, activeSignature = signature;
const server = createServer(async (req, res) => {
  requests.push({ at: new Date().toISOString(), path: req.url, mode });
  if (req.url === '/update/latest.json') {
    if (mode === 'unreachable') { res.destroy(); return; }
    if (mode === 'stalled') return; // Accept connection but never return headers.
    const version = mode === 'same' ? '1.0.0' : mode === 'lower' ? '0.9.9' : mode === 'invalid' ? 'not-semver' : mode === 'replay' ? '1.0.2' : '1.0.1';
    const sig = mode === 'bad-signature' ? (() => {
      const lines = Buffer.from(signature, 'base64').toString('utf8').split('\n');
      const b = Buffer.from(lines[1], 'base64'); b[20] ^= 1;
      lines[1] = b.toString('base64'); return Buffer.from(lines.join('\n')).toString('base64');
    })() : activeSignature;
    const manifest = { version, notes: '隔离更新验收版本', pub_date: '2026-10-17T00:00:00Z', sha256: mode === 'bad-hash' ? '0'.repeat(64) : hash(activePayload), platforms: { 'windows-x86_64-nsis': { url: 'http://127.0.0.1:18765/update/installer.exe', signature: sig } } };
    if (mode === 'missing-hash') delete manifest.sha256;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(manifest)); return;
  }
  if (req.url === '/update/installer.exe') {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': activePayload.length });
    if (mode === 'interrupted') { res.write(activePayload.subarray(0, 65536)); setTimeout(() => res.destroy(), 200); return; }
    const outgoing = mode === 'tampered-payload' ? Buffer.from(activePayload) : activePayload;
    if (mode === 'tampered-payload') outgoing[outgoing.length - 1] ^= 1;
    // Throttle only successful download, so a real progress state is observable.
    if (mode === 'success') {
      for (let offset = 0; offset < outgoing.length; offset += 262144) {
        if (res.destroyed) return;
        res.write(outgoing.subarray(offset, offset + 262144)); await delay(25);
      }
      res.end();
    } else res.end(outgoing);
    return;
  }
  res.writeHead(404); res.end();
});
await mkdir(root, { recursive: true });
await new Promise((r, reject) => { server.once('error', reject); server.listen(18765, '127.0.0.1', r); });
const childEnv = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=19222', LUMORA_DB_PATH: join(root, 'isolated.db'), LUMORA_SECRET_STORE_DIR: join(root, 'secrets') };
async function attach() {
  await until(async () => (await fetch('http://127.0.0.1:19222/json/version')).ok);
  browser = await chromium.connectOverCDP('http://127.0.0.1:19222');
  page = await until(async () => browser.contexts()[0]?.pages().find(p => !p.url().startsWith('devtools:')));
  await page.waitForFunction(() => !!window.LUMORA?.invokeSafe && !!window.__TAURI_INTERNALS__, { timeout: 60000 });
  await page.locator('#navLinks a').first().waitFor({ state: 'attached', timeout: 60000 });
}
async function invoke(command, args = {}) {
  return page.evaluate(async ({ command, args }) => window.LUMORA.invokeSafe(command, args, { timeoutMs: Infinity }), { command, args });
}
async function openSettings() {
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="system"]').click();
}
async function check() {
  await page.locator('[data-updater-check]').click();
  await until(async () => await page.locator('[data-updater-check]').isEnabled());
}
async function unchanged() {
  assert.equal((await invoke('updater_version')).data, '1.0.0');
  assert.equal(hash(await readFile(executable)), initialExeHash.value);
  assert.equal((await invoke('channel_list')).ok, true);
}
try {
  await record('old version installed in isolated directory', async () => {
    const child = spawn(oldInstaller, ['/S', '/NS', `/D=${installDir}`], { windowsHide: true, stdio: 'ignore' });
    const code = await new Promise((r, reject) => { child.once('error', reject); child.once('exit', r); });
    assert.equal(code, 0); await until(async () => (await readFile(executable)).length > 0);
    initialExeHash.value = hash(await readFile(executable));
    oldProcess = spawn(executable, [], { env: childEnv, windowsHide: true, stdio: 'ignore' });
    await attach(); assert.equal((await invoke('updater_version')).data, '1.0.0');
    return { installerExit: code, version: '1.0.0', path: executable, pid: oldProcess.pid };
  });
  await record('startup automatic check with no release stays quiet', async () => {
    await until(() => requests.some(r => r.path === '/update/latest.json'));
    await until(async () => (await invoke('updater_progress')).data.state === 'idle');
    assert.equal(await page.locator('[data-updater-release]').isVisible(), false);
    assert.equal(await page.locator('[data-updater-message]').textContent(), '');
    return { realManifestRequests: requests.length, progress: (await invoke('updater_progress')).data };
  });
  await openSettings();
  await record('manual no update and downgrade rejected', async () => {
    await check(); assert.equal(await page.locator('[data-updater-message]').textContent(), '当前已是最新版本。');
    mode = 'lower'; await check(); assert.equal(await page.locator('[data-updater-release]').isVisible(), false);
    await unchanged(); return { sameVersion: 'no update', lowerVersion: '0.9.9 rejected' };
  });
  for (const scenario of ['invalid', 'missing-hash', 'unreachable', 'stalled']) {
    await record(`real check rejection: ${scenario}`, async () => {
      mode = scenario; await check();
      assert.equal((await invoke('updater_progress')).data.state, 'failed');
      assert.equal(await page.locator('[data-updater-release]').isVisible(), false);
      await unchanged(); return (await invoke('updater_progress')).data;
    });
  }
  for (const scenario of ['interrupted', 'bad-signature', 'tampered-payload', 'bad-hash', 'replay']) {
    await record(`real download rejection: ${scenario}`, async () => {
      mode = scenario; await check();
      assert.equal(await page.locator('[data-updater-release]').isVisible(), true);
      await page.locator('[data-updater-install]').click();
      const progress = await until(async () => { const p = (await invoke('updater_progress')).data; return p.state === 'failed' && p; });
      await until(() => page.locator('[data-updater-check]').isEnabled());
      await unchanged(); const retry = await invoke('updater_install'); assert.equal(retry.ok, false);
      return { ...progress, pendingCleared: true, oldExeUnchanged: true };
    });
  }
  await record('signed installer launch failure behavior', async () => {
    mode = 'launch-failure'; activePayload = await readFile(join(root, 'invalid-installer.exe'));
    activeSignature = (await readFile(join(root, 'invalid-installer.exe.sig'), 'utf8')).trim();
    await check();
    const exited = new Promise((r) => oldProcess.once('exit', (code) => r(code)));
    await page.locator('[data-updater-install]').click();
    const code = await Promise.race([exited, delay(20000).then(() => 'timeout')]);
    assert.equal(code, 0);
    assert.equal(hash(await readFile(executable)), initialExeHash.value);
    await browser.close().catch(() => {});
    oldProcess = spawn(executable, [], { env: childEnv, windowsHide: true, stdio: 'ignore' });
    mode = 'same'; await attach(); await unchanged(); await openSettings();
    return { oldProcessExited: true, oldFilesIntact: true, recovery: 'manual relaunch required; no automatic recovery' };
  });
  await record('signed installer exits unsuccessfully behavior', async () => {
    mode = 'install-failure'; activePayload = await readFile(join(root, 'failing-installer.exe'));
    await writeFile(join(root, 'failing-installer-ran.txt'), 'not run yet');
    activeSignature = (await readFile(join(root, 'failing-installer.exe.sig'), 'utf8')).trim();
    await check();
    const exited = new Promise((r) => oldProcess.once('exit', (code) => r(code)));
    await page.locator('[data-updater-install]').click();
    const code = await Promise.race([exited, delay(20000).then(() => 'timeout')]);
    assert.equal(code, 0); await delay(2000);
    assert.equal(hash(await readFile(executable)), initialExeHash.value);
    assert.match(await readFile(join(root, 'failing-installer-ran.txt'), 'utf8'), /exited 42/);
    await browser.close().catch(() => {});
    mode = 'same'; oldProcess = spawn(executable, [], { env: childEnv, windowsHide: true, stdio: 'ignore' });
    await attach(); await unchanged(); await openSettings();
    return { oldProcessExited: true, fixtureExitCode: 42, oldFilesIntact: true, recovery: 'manual relaunch required; no rollback supervision' };
  });
  await record('real signed NSIS update and automatic restart', async () => {
    mode = 'success'; activePayload = payload; activeSignature = signature; await check();
    assert.equal(await page.locator('[data-updater-title]').textContent(), 'Lumora 1.0.1 已发布');
    const oldPid = oldProcess.pid;
    const exited = new Promise(r => oldProcess.once('exit', code => r(code)));
    await page.locator('[data-updater-install]').click();
    const progress = await until(async () => { const p = (await invoke('updater_progress')).data; return p.state === 'downloading' && p.downloaded > 0 && p.downloaded < p.total && p; });
    const displayedPercent = await until(async () => {
      const text = await page.locator('[data-updater-percent]').textContent();
      const percent = Number.parseInt(text, 10);
      return percent > 0 && percent < 100 && text;
    });
    await page.screenshot({ path: join(root, 'download-progress.png') });
    assert.equal(await Promise.race([exited, delay(60000).then(() => 'timeout')]), 0);
    await browser.close().catch(() => {});
    await until(async () => hash(await readFile(executable)) !== initialExeHash.value, 90000);
    await attach();
    assert.equal((await invoke('updater_version')).data, '1.0.1');
    assert.equal((await invoke('channel_list')).ok, true);
    assert.equal((await invoke('library_list')).ok, true);
    await openSettings();
    await until(async () => (await page.locator('[data-updater-current]').textContent()).includes('1.0.1'));
    await page.screenshot({ path: join(root, 'new-version-running.png') });
    return { oldPid, oldProcessExited: true, observedProgress: progress, displayedPercent, newVersion: (await invoke('updater_version')).data, channelList: 'ok', libraryList: 'ok', restartedBy: 'NSIS /R; harness did not start new process' };
  });
} finally {
  await writeFile(join(root, 'requests.json'), JSON.stringify(requests, null, 2));
  if (browser?.isConnected()) {
    await Promise.race([invoke('window_close').catch(() => {}), delay(1500)]);
    await browser.close().catch(() => {});
  }
  server.closeAllConnections(); await new Promise(r => server.close(r));
}
