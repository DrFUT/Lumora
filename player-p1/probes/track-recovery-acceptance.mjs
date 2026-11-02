// Explicit isolated GUI acceptance only; never imports the production IPC host.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const root = resolve(import.meta.dirname, '..');
const binary = realpathSync(process.argv[2] ?? '');
const profile = process.argv[3] ?? 'hdr';
assert(['hdr', 'no-sub'].includes(profile), 'profile must be hdr or no-sub');
assert(!relative(join(root, 'out'), binary).startsWith('..'), 'isolated P1 binary required');
const baseline = profile === 'hdr' ? 'local-capabilities-20261031T043426' : 'local-capabilities-20261031T043107';
const known = JSON.parse(readFileSync(join(root, 'evidence/local', baseline, 'result.json'), 'utf8')).samples[0];
const media = realpathSync(known.path);
const folder = mkdtempSync(join(root, 'evidence/local', `track-recovery-${profile}-`));
const hashFile = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const save = (name, value) => writeFileSync(join(folder, name), JSON.stringify(value, null, 2));
const ps = script => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  if (r.status !== 0) throw new Error(String(r.stderr || r.error || r.stdout));
  return r.stdout.trim().replace(/^\uFEFF/, '');
};
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
const python = ps('(Get-Command python -ErrorAction Stop).Source');
const request = { schemaVersion: 1, request_id: randomUUID(), context: { work_id: 101, work_kind: 'movie', media_file_id: 202, episode_id: null }, location: { uri: new URL('file:///' + media.replaceAll('\\', '/')).href, type: 'local_file' }, startPolicy: 'from-start' };
save('request.json', request);
const seeded = spawnSync(process.execPath, ['--experimental-strip-types', join(root, 'probes/seed-exact-history.mjs'), folder], { encoding: 'utf8', windowsHide: true });
writeFileSync(join(folder, 'seed.stdout.log'), seeded.stdout ?? '');
writeFileSync(join(folder, 'seed.stderr.log'), seeded.stderr ?? '');
assert.equal(seeded.status, 0, 'isolated seed failed');
const beforeDb = new DatabaseSync(join(folder, 'events.db'), { readOnly: true });
try {
  save('database-before.json', { history: beforeDb.prepare('SELECT * FROM play_history').all(), playbackState: beforeDb.prepare('SELECT * FROM playback_state').all() });
} finally { beforeDb.close(); }
for (const name of ['config', 'appdata', 'localappdata', 'temp', 'webview']) mkdirSync(join(folder, name));
const port = await new Promise((resolvePort, reject) => {
  const server = createServer(); server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const value = server.address().port; server.close(() => resolvePort(value)); });
});
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^LUMORA|^MPV_|^WEBVIEW2_/i.test(key)));
Object.assign(env, {
  APPDATA: join(folder, 'appdata'), LOCALAPPDATA: join(folder, 'localappdata'), TEMP: join(folder, 'temp'), TMP: join(folder, 'temp'),
  LUMORA_P1_INTERACTIVE: '1', LUMORA_P1_MEDIA: media,
  LUMORA_P1_HELPER: join(root, 'host/tauri-window/interactive-engine.py'), LUMORA_P1_PYTHON: python,
  LUMORA_P1_NODE: process.execPath, LUMORA_P1_BRIDGE_HOST: join(root, 'host/tauri-window/interactive-bridge.mjs'),
  LUMORA_P1_EXACT_HISTORY: '1', LUMORA_P1_AUTO_EXIT_SECONDS: '90',
  LUMORA_P1_BRIDGE_DB: join(folder, 'events.db'), LUMORA_P1_BRIDGE_EVENTS: join(folder, 'events.ndjson'),
  LUMORA_P1_BRIDGE_REQUEST: join(folder, 'request.json'), LUMORA_P1_BRIDGE_RESULT: join(folder, 'bridge-result.json'),
  LUMORA_P1_OPEN_RESULT: join(folder, 'open-result.json'), LUMORA_P1_FRONTEND_RESULT: join(folder, 'frontend-result.json'),
  LUMORA_P1_TAURI_RESULT: join(folder, 'engine-result.json'), LUMORA_P1_SETUP_LOG: join(folder, 'setup.log'),
  LUMORA_P1_WEBVIEW_DATA: join(folder, 'webview'), LUMORA_LIBMPV_DLL: join(root, '../player-p0/deps/mpv-dev/libmpv-2.dll'),
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,
  PYTHONIOENCODING: 'utf-8', PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1',
});
const result = { schemaVersion: 1, run_id: randomUUID(), profile, folder, status: 'FAIL', visual_status: 'NOT VERIFIED', audio: 'BLOCKED / NOT VERIFIED',
  binary, binary_sha256: hashFile(binary), media, media_sha256_from_baseline: known.sha256,
  checks: [], snapshots: [], limitations: ['DOM events are not trusted native input', 'helper termination is controlled fault injection, not a spontaneous crash', 'engine state/decoder output does not prove visible subtitles or audible output', 'P1 exact projection does not persist playback_state progress or increment production play_count'] };
const sources = ['../player-p0/contracts/protocol.mjs', 'core/player-core.mjs', 'host/tauri-window/src/interactive.rs', 'host/tauri-window/interactive-bridge.mjs', 'host/tauri-window/interactive-engine.py', 'host/tauri-window/track_selection.py', 'host/tauri-window/ui/player.mjs', 'host/tauri-window/ui/track-select-model.mjs', 'host/tauri-window/tauri.conf.json'];
save('source-hashes.json', sources.map(p => ({ path: resolve(root, p), sha256: hashFile(resolve(root, p)) })));
const app = spawn(binary, [], { cwd: root, env, windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] });
const exited = new Promise(resolveExit => app.once('exit', (code, signal) => resolveExit({ code, signal })));
app.stdout.on('data', chunk => appendFileSync(join(folder, 'host.stdout.log'), chunk));
app.stderr.on('data', chunk => appendFileSync(join(folder, 'host.stderr.log'), chunk));
app.on('error', error => { result.spawn_error = String(error); });
save('launch.json', { pid: app.pid, binary, sha256: result.binary_sha256, at: new Date().toISOString(), port, isolated_paths: { appdata: env.APPDATA, localappdata: env.LOCALAPPDATA, temp: env.TEMP, webview: env.LUMORA_P1_WEBVIEW_DATA, db: env.LUMORA_P1_BRIDGE_DB }, python });
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms));
async function until(fn, label, timeout = 20000) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) { try { const value = await fn(); if (value) return value; } catch (e) { last = String(e); } await sleep(150); }
  throw new Error(`${label}: ${last ?? 'condition not reached'}`);
}
let ws, sequence = 0;
const pending = new Map();
async function evaluate(expression) {
  const id = ++sequence;
  const r = await new Promise((resolveEval, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP_TIMEOUT')); }, 8000);
    pending.set(id, { resolve: resolveEval, reject, timer });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
const check = (name, pass, evidence = {}) => { result.checks.push({ name, status: pass ? 'PASS' : 'FAIL', ...evidence }); assert(pass, name); };
const snapshot = async label => {
  const value = await evaluate(`({snapshot:window.p1Evidence,dom:{sub:document.getElementById('subtitleTrack').value,audio:document.getElementById('audioTrack').value,sub_ids:[...document.getElementById('subtitleTrack').options].map(o=>o.value).filter(Boolean),audio_ids:[...document.getElementById('audioTrack').options].map(o=>o.value).filter(Boolean),sub_disabled:document.getElementById('subtitleTrack').disabled,open_enabled:!document.getElementById('open').disabled,status:document.getElementById('status').textContent}})`);
  result.snapshots.push({ label, at: new Date().toISOString(), ...value }); return value;
};
const command = (action, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke('p1_control',{command:{schemaVersion:1,request_id:crypto.randomUUID(),session_id:window.p1Evidence.session_id,action:${JSON.stringify(action)},args:${JSON.stringify(args)}}})`);
async function open(previous) {
  await evaluate("document.getElementById('open').click()");
  return until(async () => { const s = await evaluate('window.p1Evidence'); return s?.state === 'playing' && s.session_id !== previous && s.engine?.tracks?.length && s.engine.position_sec > 0.5 ? s : false; }, 'playing with freshly loaded tracks');
}
async function select(type, id) {
  const element = type === 'sub' ? 'subtitleTrack' : 'audioTrack';
  await evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(element)});e.focus();e.value=${JSON.stringify(id === null ? '' : String(id))};e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
  await until(async () => {
    const s = await evaluate('window.p1Evidence');
    const selected = s.engine?.tracks?.filter(t => t.type === type && t.selected).map(t => t.id) ?? [];
    const dom = await evaluate(`document.getElementById(${JSON.stringify(element)}).value`);
    return dom === (id === null ? '' : String(id)) && (id === null ? selected.length === 0 : selected.length === 1 && selected[0] === id);
  }, `${type} engine and focused DOM selection ${id}`);
  return snapshot(`selected-${type}-${id}`);
}
function visual(label) {
  const helper = resolve(root, '../.rc-runtime/capture-p1-window.ps1');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-File', helper, '-TargetProcessId', String(app.pid), '-OutputPath', join(folder, `${label}.png`)], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  writeFileSync(join(folder, `${label}.capture.log`), (r.stdout ?? '') + (r.stderr ?? '') + (r.error ? String(r.error) : ''));
  result.checks.push({ name: `visual-${label}`, status: r.status === 0 ? 'NOT VERIFIED' : 'BLOCKED', reason: r.status === 0 ? 'capture requires visual review' : String(r.stderr || r.error), image: r.status === 0 ? `${label}.png` : null });
}
function terminateOwnedHelper() {
  const matches = [...readFileSync(join(folder, 'setup.log'), 'utf8').matchAll(/interactive helper spawned pid=(\d+)/g)];
  const target = Number(matches.at(-1)?.[1]); assert(target > 0);
  const helper = env.LUMORA_P1_HELPER;
  // CIM datetime has microsecond precision; Process.StartTime retains 100ns ticks.
  // Reject any difference of 1 microsecond or more, and retain both raw values.
  const script = `$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Process -Filter 'ProcessId=${target}'; $hostProcess=Get-Process -Id ${app.pid}; if(!$p -or $p.ParentProcessId -ne ${app.pid} -or !$p.CommandLine.Contains(${quote(helper)}) -or $p.CreationDate -lt $hostProcess.StartTime -or $p.ExecutablePath -ne ${quote(python)}){throw 'CHILD_OWNERSHIP_REFUSED'}; $child=Get-Process -Id ${target}; $handle=$child.Handle; $delta=$child.StartTime.ToUniversalTime().Ticks-$p.CreationDate.ToUniversalTime().Ticks; if([Math]::Abs($delta) -ge 10){throw 'CREATION_TIME_CHANGED'}; $identity=@{pid=$p.ProcessId;parent_pid=$p.ParentProcessId;exe=$p.ExecutablePath;created_at=$p.CreationDate.ToUniversalTime().ToString('o');handle_created_at=$child.StartTime.ToUniversalTime().ToString('o');creation_time_delta_100ns=$delta;command_line=$p.CommandLine;owned_handle=$handle.ToInt64()}; $identity|ConvertTo-Json -Compress; $child.Kill(); $child.WaitForExit(5000)|Out-Null`;
  const identity = JSON.parse(ps(script)); save('injected-helper-identity.json', identity); return identity;
}
try {
  const page = await until(async () => { const response = await fetch(`http://127.0.0.1:${port}/json/list`); return (await response.json()).find(p => p.type === 'page' && p.webSocketDebuggerUrl); }, 'WebView debug target');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ready, reject) => { ws.addEventListener('open', ready, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  ws.addEventListener('message', event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (!item) return; pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(new Error(JSON.stringify(message.error))) : item.resolve(message.result); });
  await until(() => evaluate("!!document.getElementById('open') && window.p1Evidence?.mode === 'interactive'"), 'interactive UI initialized');
  const first = await open();
  const initial = await snapshot('initial');
  for (const [type, key] of [['sub', 'sub_ids'], ['audio', 'audio_ids']]) {
    check(`${type}-UI-list-equals-engine`, JSON.stringify(initial.dom[key]) === JSON.stringify(first.engine.tracks.filter(t => t.type === type).map(t => String(t.id))));
  }
  if (profile === 'hdr') {
    for (const id of [1, 2]) { await select('sub', id); check(`subtitle-${id}-UI-and-engine-agree`, true); visual(`sid-${id}`); }
    await select('sub', null); check('subtitle-disabled-engine-and-focused-UI', true); visual('disabled');
    for (const args of [{ track_type: 'video', track_id: 1 }, { track_type: 'sub', track_id: 999 }, { track_type: 'sub', track_id: 0 }, { track_type: 'audio', track_id: null }]) {
      let rejected = false; try { await command('selectTrack', args); } catch { rejected = true; }
      check(`invalid-track-rejected-${JSON.stringify(args)}`, rejected);
    }
    await select('audio', 2); await select('audio', 1); check('audio-aid-switch-without-listening-claim', true);
  } else {
    check('no-subtitle-media-has-no-subtitle-tracks', first.engine.tracks.every(t => t.type !== 'sub'));
    check('no-subtitle-UI-disabled-and-empty', initial.dom.sub_disabled && initial.dom.sub === '' && initial.dom.sub_ids.length === 0);
    let rejected = false; try { await command('selectTrack', { track_type: 'sub', track_id: 1 }); } catch { rejected = true; }
    check('missing-subtitle-id-rejected', rejected);
  }
  await evaluate("document.getElementById('stop').click()");
  await until(async () => (await evaluate('window.p1Evidence')).state === 'stopped', 'normal stopped');
  const stopped = await snapshot('normal-stopped');
  check('normal-stop-is-not-disconnection', stopped.snapshot.error === null && stopped.dom.open_enabled);
  if (profile === 'hdr') {
    const second = await open(first.session_id);
    await select('sub', 1);
    const identity = terminateOwnedHelper();
    await until(async () => { const s = await evaluate('window.p1Evidence'); return s.state === 'error' && s.error?.code === 'ENGINE_DISCONNECTED' && Object.keys(s.engine).length === 0; }, 'disconnected terminal snapshot');
    const disconnected = await snapshot('injected-disconnect');
    check('disconnect-clears-UI-tracks-and-allows-reopen', disconnected.dom.sub_disabled && disconnected.dom.sub_ids.length === 0 && disconnected.dom.sub === '' && disconnected.dom.audio_ids.length === 0 && disconnected.dom.open_enabled, { identity });
    const third = await open(second.session_id);
    check('explicit-reopen-reloads-track-list', third.engine.tracks.length === first.engine.tracks.length);
    await select('sub', 2); check('recovered-UI-selection-matches-engine', true); visual('recovered');
    await snapshot('recovered-playing');
    await evaluate("document.getElementById('stop').click()");
    await until(async () => (await evaluate('window.p1Evidence')).state === 'stopped', 'recovered normal stop');
    await snapshot('recovered-normal-stopped');
  }
  await evaluate("window.__TAURI_INTERNALS__.invoke('p1_close')");
  const exit = await Promise.race([exited, sleep(10000).then(() => { throw new Error('host close timeout'); })]);
  result.exit = exit; assert.equal(exit.code, 0);
  const db = new DatabaseSync(join(folder, 'events.db'), { readOnly: true });
  try {
    const rows = db.prepare('SELECT canonical_json FROM p1_event_receipt ORDER BY session_id,sequence').all().map(row => JSON.parse(row.canonical_json));
    const sessions = [...new Set(rows.map(row => row.session_id))];
    const summary = sessions.map(id => {
      const events = rows.filter(row => row.session_id === id), started = events.filter(row => row.type === 'started');
      return { session_id: id, started: started.length, progress: events.filter(row => row.type === 'progress').length, sequence: events.map(row => row.sequence), terminal: events.at(-1).type, terminal_payload: events.at(-1).payload };
    });
    save('session-audit.json', summary);
    const expected = profile === 'hdr' ? 3 : 1;
    check('one-started-per-open-and-contiguous-event-stream', summary.length === expected && summary.every(s => s.started === 1 && s.sequence.every((n, i) => n === i + 1)));
    check('normal-stop-and-disconnect-distinct-in-persisted-events', profile !== 'hdr' || summary.filter(s => s.terminal === 'stopped').length === 2 && summary.filter(s => s.terminal === 'error' && s.terminal_payload.code === 'ENGINE_DISCONNECTED').length === 1);
    const history = db.prepare('SELECT * FROM p1_history_projection').all();
    const playbackState = db.prepare('SELECT * FROM playback_state').all();
    save('database-after.json', { summary, history, playbackState, p1_watch_history: db.prepare('SELECT * FROM p1_watch_history').all() });
    check('history-once-per-new-session-with-no-progress-writes', history.length === expected && playbackState.length === 0);
    check('progress-events-survive-reopen-without-duplicate-sequences', summary.every(s => s.progress > 0));
  } finally { db.close(); }
  result.status = result.checks.some(c => c.status === 'BLOCKED' || c.status === 'NOT VERIFIED') ? 'PARTIAL' : 'PASS';
  result.visual_status = profile === 'hdr' ? 'BLOCKED / NOT VERIFIED' : 'NOT APPLICABLE';
} catch (error) {
  result.error = String(error); result.status = 'FAIL';
} finally {
  if (app.exitCode === null && ws?.readyState === WebSocket.OPEN) { try { await evaluate("window.__TAURI_INTERNALS__.invoke('p1_close')"); } catch {} }
  if (app.exitCode === null) { await Promise.race([exited, sleep(5000)]); }
  // ChildProcess retains this run's process handle; never kill by image name or a recycled PID.
  if (app.exitCode === null) { app.kill(); result.forced_owned_host_cleanup = true; await Promise.race([exited, sleep(5000)]); }
  if (ws) ws.close();
  save('result.json', result);
  console.log(JSON.stringify({ folder, status: result.status, binary_sha256: result.binary_sha256, checks: result.checks, error: result.error }));
  if (result.status === 'FAIL') process.exitCode = 1;
}
