import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PlayerCore } from '../core/player-core.mjs';
import { EventBridge } from '../events/event-bridge.mjs';
import { EventReceiptStore } from '../integration/event-receipt-store.mjs';

const makeRequest = () => ({ schemaVersion: 1, request_id: randomUUID(), context: { work_id: 101, work_kind: 'movie', media_file_id: 202, episode_id: null }, location: { uri: 'file:///C:/fixture.mp4', type: 'local_file' }, startPolicy: 'from-start' });

test('PlayerCore events traverse EventBridge and persist in isolated SQLite', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-p1-core-bridge-')); const db = join(dir, 'receipts.db');
  const store = new EventReceiptStore(db); const bridge = new EventBridge({ receipts: store }); const observed = [];
  bridge.subscribe(event => observed.push(event));
  const engine = { async open(location, notify) { this.notify = notify; }, async dispose() {} };
  const history = { recordStarted: async () => {} };
  try {
    const core = new PlayerCore({ engine, history, onEvent: event => bridge.accept(event) });
    const session = await core.open(makeRequest());
    await engine.notify({ type: 'playing' }); await engine.notify({ type: 'progress', position_sec: 5, duration_sec: 20 }); await core.close();
    assert.deepEqual(observed.map(e => e.type), ['stateChanged', 'stateChanged', 'started', 'progress', 'stopped']);
    assert.equal(store.count(session.session_id), 5); assert.equal(store.history().length, 1);
    assert.equal(store.history()[0].work_id, 101); assert.equal(store.history()[0].media_file_id, 202);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
