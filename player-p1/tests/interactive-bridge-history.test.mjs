import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const local = resolve(root, 'evidence/local');
const seedScript = resolve(root, 'probes/seed-exact-history.mjs');
const bridgeScript = resolve(root, 'host/tauri-window/interactive-bridge.mjs');

test('interactive IPC bridge maps the selected non-primary file and preserves started time', async () => {
  const folder = join(local, `interactive-history-ipc-${randomUUID()}`);
  mkdirSync(folder, { recursive: true });
  const context = { work_id: 101, work_kind: 'movie', media_file_id: 202, episode_id: null };
  const request = {
    schemaVersion: 1, request_id: randomUUID(), context,
    location: { uri: 'file:///p1-isolated/selected.mp4', type: 'local_file' },
    startPolicy: 'from-start',
  };
  const requestPath = join(folder, 'request.json');
  writeFileSync(requestPath, JSON.stringify(request));
  const seeded = spawnSync(process.execPath, ['--experimental-strip-types', seedScript, folder], { encoding: 'utf8' });
  assert.equal(seeded.status, 0, seeded.stderr);

  const dbPath = join(folder, 'events.db');
  const eventPath = join(folder, 'events.ndjson');
  const resultPath = join(folder, 'bridge-result.json');
  const openPath = join(folder, 'open-result.json');
  const child = spawn(process.execPath, ['--experimental-strip-types', bridgeScript], {
    cwd: root,
    env: {
      ...process.env,
      LUMORA_P1_BRIDGE_DB: dbPath,
      LUMORA_P1_BRIDGE_EVENTS: eventPath,
      LUMORA_P1_BRIDGE_RESULT: resultPath,
      LUMORA_P1_BRIDGE_REQUEST: requestPath,
      LUMORA_P1_OPEN_RESULT: openPath,
      LUMORA_P1_OPEN_REQUEST_ID: request.request_id,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let output = '';
  let stderr = '';
  const lines = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    output += chunk;
    for (const line of output.split('\n').slice(0, -1)) lines.push(JSON.parse(line));
    output = output.slice(output.lastIndexOf('\n') + 1);
  });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const waitFor = async predicate => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const match = lines.find(predicate);
      if (match) return match;
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error(`bridge event timeout: ${stderr || output}`);
  };
  const exited = new Promise(resolve => child.once('close', resolve));

  try {
    const open = await waitFor(value => value.kind === 'engine_command' && value.action === 'open');
    child.stdin.write(`${JSON.stringify({ type: 'commandResult', request_id: open.request_id, ok: true, snapshot: {} })}\n`);
    await waitFor(value => value.kind === 'state' && value.state === 'opening');
    child.stdin.write(`${JSON.stringify({ type: 'playing' })}\n`);
    await waitFor(value => value.kind === 'state' && value.state === 'playing' && value.result.history_saved);
    child.stdin.end();
    const code = await exited;
    assert.equal(code, 0, stderr);

    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const history = db.prepare('SELECT h.work_id,h.media_file_id,h.started_at,m.is_primary FROM play_history h JOIN media_file m ON m.id=h.media_file_id').all();
      const receipts = db.prepare("SELECT canonical_json FROM p1_event_receipt WHERE event_type='started'").all();
      const result = JSON.parse(readFileSync(resultPath, 'utf8'));
      assert.equal(result.exact_history, true);
      assert.equal(history.length, 1);
      assert.equal(history[0].work_id, context.work_id);
      assert.equal(history[0].media_file_id, context.media_file_id);
      assert.equal(history[0].is_primary, 0);
      assert.equal(receipts.length, 1);
      assert.equal(history[0].started_at, JSON.parse(receipts[0].canonical_json).payload.played_at);
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    } finally { db.close(); }
  } finally {
    if (child.exitCode === null) child.kill();
    await exited;
    rmSync(folder, { recursive: true, force: true });
  }
});
