import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { EventBridge } from '../events/event-bridge.mjs';
import { EventReceiptStore } from '../integration/event-receipt-store.mjs';

const event = (session_id, sequence, type = 'started', event_id = randomUUID()) => ({
  schemaVersion: 1, event_id, session_id, sequence, occurred_at: new Date().toISOString(),
  context: { work_id: 1, work_kind: 'movie', media_file_id: 2, episode_id: null }, type,
  payload: type === 'started' ? { played_at: Math.floor(Date.now() / 1000) } : { state: 'playing' },
});
const runWorker = (db, json) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--experimental-sqlite', new URL('./history-worker.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), db, json], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; let stderr = ''; child.stdout.on('data', (chunk) => { out += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
  child.on('error', error => resolve({ code: -1, value: { error: error.message } }));
  child.on('close', (code) => { try { resolve({ code, value: JSON.parse(out) }); } catch { resolve({ code, value: { error: stderr || out } }); } });
});

test('event bridge persists receipts and deduplicates across restart and processes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-p1-events-')); const db = join(dir, 'events.db'); const json = join(dir, 'event.json');
  const session = randomUUID(); const first = event(session, 1); writeFileSync(json, JSON.stringify(first));
  try {
    const a = new EventReceiptStore(db); const bridge = new EventBridge({ receipts: a }); let delivered = 0;
    bridge.subscribe(() => { delivered += 1; });
    assert.equal((await bridge.accept(first)).status, 'accepted');
    assert.equal((await bridge.accept(first)).status, 'duplicate'); assert.equal(delivered, 1); a.close();
    const b = new EventReceiptStore(db); assert.equal((await new EventBridge({ receipts: b }).accept(first)).status, 'duplicate'); assert.equal(b.count(session), 1); b.close();
    const next = event(session, 2, 'stateChanged'); writeFileSync(json, JSON.stringify(next));
    const [w1, w2] = await Promise.all([runWorker(db, json), runWorker(db, json)]);
    assert.deepEqual([w1.code, w2.code].sort(), [0, 0]); assert.equal(w1.value.ok && w2.value.ok, true);
    assert.deepEqual([w1.value.result.status, w2.value.result.status].sort(), ['accepted', 'duplicate']);
    assert.equal(busyCount(db, session), 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function busyCount(db, session) { const s = new EventReceiptStore(db); const count = s.count(session); s.close(); return count; }

test('event bridge rejects conflicting IDs, sequence gaps, and isolates sessions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-p1-event-rules-')); const db = join(dir, 'events.db');
  try {
    const store = new EventReceiptStore(db); const bridge = new EventBridge({ receipts: store }); const s1 = randomUUID(); const s2 = randomUUID();
    const first = event(s1, 1); await bridge.accept(first);
    await assert.rejects(() => bridge.accept({ ...first, payload: { played_at: first.payload.played_at + 1 } }), /event_id_conflict/);
    await assert.rejects(() => bridge.accept(event(s1, 3)), /sequence_gap/);
    assert.equal((await bridge.accept(event(s2, 1))).status, 'accepted');
    store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
