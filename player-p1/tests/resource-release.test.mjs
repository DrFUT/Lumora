import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PlayerCore } from '../core/player-core.mjs';

const request = { schemaVersion: 1, request_id: randomUUID(), context: { work_id: 11, work_kind: 'movie', media_file_id: 12, episode_id: null }, location: { uri: 'file:///C:/fixture.mp4', type: 'local_file' }, startPolicy: 'from-start' };

test('open failure disposes engine, emits sanitized error, and leaves no active playback', async () => {
  let disposed = 0; const events = [];
  const engine = { async open() { throw new Error('fixture load failure with private path'); }, async dispose() { disposed += 1; } };
  const core = new PlayerCore({ engine, history: { recordStarted: async () => {} }, onEvent: event => events.push(event) });
  await assert.rejects(() => core.open(request), /fixture load failure/);
  assert.equal(disposed, 1); assert.equal(core.state, 'error'); assert.equal(core.events.sequence, 2);
  assert.deepEqual(events.at(-1).payload, { code: 'ENGINE_OPEN_FAILED', retryable: false });
  await core.close(); assert.equal(disposed, 1);
});

test('close is idempotent and does not dispose twice', async () => {
  let disposed = 0; const engine = { async open() {}, async dispose() { disposed += 1; } };
  const core = new PlayerCore({ engine, history: { recordStarted: async () => {} } });
  await core.open({ ...request, request_id: randomUUID() }); await core.close(); await core.close();
  assert.equal(disposed, 1); assert.equal(core.state, 'stopped');
});
