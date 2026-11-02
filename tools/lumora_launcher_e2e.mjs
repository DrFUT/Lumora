import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = dirname(here);
const runtime = join(repo, '.rc-runtime', 'launcher-recovery-e2e');
const launcher = join(runtime, 'lumora-launcher.exe');
const fixture = join(runtime, 'lumora-launcher-fixture.exe');
const exeName = 'app.exe';
const results = [];

function hash(text) {
  let h = 0x811c9dc5;
  for (const byte of Buffer.from(text)) h = Math.imul((h ^ byte) >>> 0, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
function stateText({ generation, active, previous = '', pending = '', attempts = 0 }) {
  const body = `generation=${generation}\nactive=${active}\nprevious=${previous}\npending=${pending}\nattempts=${attempts}\n`;
  return `checksum=${hash(body)}\n${body}`;
}
function parseState(root) {
  const states = [];
  for (const slot of ['state.0', 'state.1']) {
    const path = join(root, slot);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const fields = Object.fromEntries(text.trim().split(/\r?\n/).map(line => line.split('=')));
    const body = `generation=${fields.generation}\nactive=${fields.active}\nprevious=${fields.previous}\npending=${fields.pending}\nattempts=${fields.attempts}\n`;
    if (fields.checksum !== hash(body)) continue;
    states.push({ generation: Number(fields.generation), active: fields.active, previous: fields.previous, pending: fields.pending, attempts: Number(fields.attempts) });
  }
  states.sort((a, b) => b.generation - a.generation);
  return states[0];
}
function killPid(pid) {
  if (!pid || !/^\d+$/.test(String(pid))) return;
  const scoped = runtime.replaceAll("'", "''") + '\\';
  const result = spawnSync('powershell', ['-NoProfile', '-Command',
    `$p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.Path -and $p.Path.StartsWith('${scoped}',[System.StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $p.Id -Force }`
  ], { encoding: 'utf8', timeout: 10000 });
  if (result.error) throw result.error;
}
function cleanupChildren(root) {
  if (!existsSync(root)) return;
  for (const name of readdirSafe(root).filter(name => name.startsWith('fixture-') && name.endsWith('.pid'))) {
    killPid(readFileSync(join(root, name), 'utf8').trim());
  }
  // Never kill by image name: other tests or a user's process may use the
  // same fixture name. Only terminate executables whose path is inside root.
  const listing = spawnSync('powershell', ['-NoProfile', '-Command',
    `Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${root.replaceAll("'", "''")}',$([System.StringComparison]::OrdinalIgnoreCase)) } | Select-Object -ExpandProperty Id`
  ], { encoding: 'utf8', timeout: 10000 });
  for (const line of (listing.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)) killPid(line);
}
function readdirSafe(path) {
  try { return readdirSync(path); } catch { return []; }
}
function build() {
  mkdirSync(runtime, { recursive: true });
  for (const [src, out] of [['tools/lumora_launcher.rs', launcher], ['tools/lumora_launcher_fixture.rs', fixture]]) {
    const result = spawnSync('rustc', ['--edition', '2024', join(repo, src), '-O', '-o', out], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`rustc failed for ${src}:\n${result.stdout}\n${result.stderr}`);
  }
}
function makeRoot(name, dualState = false) {
  const root = join(runtime, name);
  cleanupChildren(root);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, 'versions', '1.0.0'), { recursive: true });
  mkdirSync(join(root, 'candidate'), { recursive: true });
  writeFileSync(join(root, 'versions', '1.0.0', exeName), readFileSync(fixture));
  writeFileSync(join(root, 'candidate', exeName), readFileSync(fixture));
  mkdirSync(join(root, 'user-data'), { recursive: true });
  writeFileSync(join(root, 'user-data', 'library.db'), 'preserve-me');
  writeFileSync(join(root, 'state.0'), stateText({ generation: 0, active: '1.0.0' }));
  if (dualState) writeFileSync(join(root, 'state.1'), stateText({ generation: 0, active: '1.0.0' }));
  return root;
}
function run(root, args = [], env = {}, timeout = 15000) {
  const result = spawnSync(launcher, [root, exeName, ...args], {
    env: { ...process.env, ...env }, encoding: 'utf8', timeout,
  });
  return { status: result.status, signal: result.signal, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error?.message };
}
function start(root, args = [], env = {}) {
  return spawn(launcher, [root, exeName, ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
}
function waitFor(path, predicate = text => text.length > 0, limitMs = 3000) {
  const started = Date.now();
  while (Date.now() - started < limitMs) {
    if (existsSync(path)) {
      const text = readFileSync(path, 'utf8');
      if (predicate(text)) return text;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
  }
  throw new Error(`timed out waiting for ${path}`);
}
async function killAfterPending(root, env) {
  const child = start(root, ['--stage', join(root, 'candidate'), '1.0.1'], env);
  waitFor(join(root, 'state.1'), text => text.includes('pending=1.0.1'));
  killPid(child.pid);
  await new Promise(resolve => setTimeout(resolve, 300));
  return child;
}
async function record(name, fn) {
  console.error(`START ${name}`);
  try {
    await fn();
    results.push({ name, status: 'passed' });
    console.error(`PASS ${name}`);
  } catch (error) {
    results.push({ name, status: 'failed', error: error.message });
    console.error(`FAIL ${name}: ${error.message}`);
  } finally {
    writeFileSync(join(runtime, 'results.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  }
}

build();

await record('normal upgrade commits candidate after health check', () => {
  const root = makeRoot('normal');
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.1');
  assert.equal(parseState(root).pending, '');
  assert.equal(readFileSync(join(root, 'user-data', 'library.db'), 'utf8'), 'preserve-me');
  cleanupChildren(root);
});

await record('candidate crash rolls back to old version', () => {
  const root = makeRoot('candidate-crash');
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'candidate-crash' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  assert.equal(existsSync(join(root, 'versions', '1.0.0', exeName)), true);
  cleanupChildren(root);
});

await record('candidate health timeout rolls back to old version', () => {
  const root = makeRoot('candidate-timeout');
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'candidate-timeout' }, 12000);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('candidate exits after health marker and rolls back', () => {
  const root = makeRoot('candidate-exit');
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'candidate-crash-after-health' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('kill during pending leaves recoverable state', async () => {
  const root = makeRoot('kill-pending');
  await killAfterPending(root, { LUMORA_FIXTURE_MODE: 'healthy', LUMORA_TEST_HOLD_AFTER_PENDING_MS: '10000' });
  const result = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('kill during candidate health recovers on next launch', async () => {
  const root = makeRoot('kill-health');
  const child = start(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'candidate-timeout' });
  waitFor(join(root, 'state.1'), text => text.includes('pending=1.0.1'));
  await new Promise(resolve => setTimeout(resolve, 500));
  killPid(child.pid);
  cleanupChildren(root);
  const result = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('stale launcher lock is recovered after forced termination', async () => {
  const root = makeRoot('lock-recovery');
  const child = start(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'healthy', LUMORA_TEST_HOLD_AFTER_PENDING_MS: '10000' });
  waitFor(join(root, 'state.1'), text => text.includes('pending=1.0.1'));
  const blocked = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(blocked.status, 2);
  killPid(child.pid);
  const recovered = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('one corrupted slot falls back to the other slot', () => {
  const root = makeRoot('one-corrupt', true);
  writeFileSync(join(root, 'state.0'), 'corrupt');
  const result = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseState(root).active, '1.0.0');
  assert.equal(existsSync(join(root, 'user-data', 'library.db')), true);
  cleanupChildren(root);
});

await record('both corrupted slots stop without deleting data', () => {
  const root = makeRoot('both-corrupt', true);
  writeFileSync(join(root, 'state.0'), 'corrupt');
  writeFileSync(join(root, 'state.1'), 'corrupt');
  const result = run(root, [], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 2);
  assert.equal(existsSync(join(root, 'versions', '1.0.0', exeName)), true);
  assert.equal(readFileSync(join(root, 'user-data', 'library.db'), 'utf8'), 'preserve-me');
  cleanupChildren(root);
});

await record('read-only state files reject staging and preserve old version', () => {
  const root = makeRoot('write-denied', true);
  const user = process.env.USERNAME;
  const acl = `${user}:(OI)(CI)(W)`;
  const deny = spawnSync('icacls', [root, '/deny', acl], { encoding: 'utf8' });
  assert.equal(deny.status, 0, deny.stderr);
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'healthy' });
  const restore = spawnSync('icacls', [root, '/remove:d', user], { encoding: 'utf8' });
  assert.equal(restore.status, 0, restore.stderr);
  assert.equal(result.status, 2);
  assert.equal(parseState(root).active, '1.0.0');
  assert.equal(existsSync(join(root, 'versions', '1.0.0', exeName)), true);
  cleanupChildren(root);
});

await record('continuous failed launches stop after bounded attempts', () => {
  const root = makeRoot('bounded-failure');
  const staged = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'candidate-crash' });
  assert.equal(staged.status, 0);
  for (let i = 0; i < 4; i++) {
    const result = run(root, [], { LUMORA_FIXTURE_MODE: 'crash' });
    assert.equal(result.status, 2);
  }
  assert.equal(parseState(root).attempts, 3);
  cleanupChildren(root);
});

await record('missing candidate source rejects install without touching active version', () => {
  const root = makeRoot('copy-failure');
  rmSync(join(root, 'candidate', exeName));
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], { LUMORA_FIXTURE_MODE: 'healthy' });
  assert.equal(result.status, 2);
  assert.equal(parseState(root).active, '1.0.0');
  cleanupChildren(root);
});

await record('simulated disk-full after staging leaves old version intact', () => {
  const root = makeRoot('disk-full-simulated');
  const result = run(root, ['--stage', join(root, 'candidate'), '1.0.1'], {
    LUMORA_FIXTURE_MODE: 'healthy', LUMORA_TEST_FAIL_STAGE_AFTER_COPY: '1',
  });
  assert.equal(result.status, 2);
  assert.equal(parseState(root).active, '1.0.0');
  assert.equal(parseState(root).pending, '');
  assert.equal(existsSync(join(root, 'versions', '1.0.0', exeName)), true);
  assert.equal(existsSync(join(root, 'versions', '1.0.1', exeName)), true);
  assert.equal(readFileSync(join(root, 'user-data', 'library.db'), 'utf8'), 'preserve-me');
  cleanupChildren(root);
});

console.log(JSON.stringify({ results }, null, 2));
if (results.some(result => result.status === 'failed')) process.exitCode = 1;
