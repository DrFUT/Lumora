import { spawn } from 'node:child_process';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve('src-tauri/.rc-runtime/tmdb-tauri-isolated');
const app = join(root, 'target/debug/app.exe');
const work = await mkdtemp(join(tmpdir(), 'lumora-tmdb-desktop-'));
const port = 19391;
const syntheticKey = 'ISOLATED-SYNTHETIC-KEY-DO-NOT-USE';
const env = {
  ...process.env,
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  LUMORA_DB_PATH: join(work, 'library.db'),
  LUMORA_SECRET_STORE_DIR: join(work, 'secrets'),
  LUMORA_TEST_NO_DIALOG: '1',
};
const child = spawn(app, [], { cwd: join(root, 'target/debug'), env, windowsHide: true, stdio: 'ignore' });
let browser;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`isolated app exited with code ${child.exitCode}`);
    try { const result = await fn(); if (result) return result; } catch {}
    await sleep(200);
  }
  throw new Error('isolated WebView debug endpoint timed out');
}
try {
  await until(async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).ok, 25_000);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = await until(async () => browser.contexts()[0]?.pages().find(p => !p.url().startsWith('devtools:')), 10_000);
  await page.waitForFunction(() => !!window.LUMORA?.invokeSafe && !!window.__TAURI_INTERNALS__, { timeout: 25_000 });
  const invoke = (command, args = {}) => page.evaluate(({ command, args }) =>
    window.LUMORA.invokeSafe(command, args, { timeoutMs: Infinity }), { command, args });
  const before = await invoke('tmdb_config_get');
  const saved = await invoke('tmdb_config_set', { apiKey: syntheticKey });
  const overwritten = await invoke('tmdb_config_set', { apiKey: `${syntheticKey}-OVERWRITE` });
  const after = await invoke('tmdb_config_get');
  const connection = await invoke('tmdb_config_test');
  const secretFiles = await readdir(env.LUMORA_SECRET_STORE_DIR);
  console.log(JSON.stringify({
    appTitle: await page.title(),
    appUrl: page.url(),
    dbIsolated: env.LUMORA_DB_PATH === join(work, 'library.db'),
    secretDirIsolated: env.LUMORA_SECRET_STORE_DIR === join(work, 'secrets'),
    configuredBefore: before?.data?.configured ?? null,
    saveOk: saved?.ok ?? false,
    overwriteOk: overwritten?.ok ?? false,
    saveError: saved?.error ? { code: saved.error.code, detail: saved.error.detail } : undefined,
    configuredAfter: after?.data?.configured ?? null,
    secretFileCount: secretFiles.length,
    decryptAndSearchAttempt: connection?.ok ? 'connected' : connection?.error?.detail?.outcome ?? connection?.error?.code ?? 'unknown',
    connectionError: connection?.error ? { code: connection.error.code, detail: connection.error.detail } : undefined,
    secretEchoed: JSON.stringify([before, saved, overwritten, after, connection]).includes(syntheticKey),
  }));
} finally {
  await browser?.close().catch(() => {});
  child.kill();
  await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
  await sleep(1200);
  let cleaned = false;
  for (let attempt = 0; attempt < 8 && !cleaned; attempt++) {
    try { await rm(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 }); cleaned = true; }
    catch { await sleep(500); }
  }
  console.log(JSON.stringify({ testDataCleaned: cleaned, isolatedAppStopped: child.exitCode !== null || child.signalCode !== null }));
  if (!cleaned) process.exitCode = 2;
}
