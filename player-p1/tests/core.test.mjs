import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PlayerCore } from '../core/player-core.mjs';

const context = { work_id: 7, work_kind: 'movie', media_file_id: 9, episode_id: null };
const request = { schemaVersion: 1, request_id: randomUUID(), context, location: { uri: 'file:///C:/media/test.mp4', type: 'local_file' }, startPolicy: 'from-start' };

class FakeEngine {
  async open(location, notify) { this.location = location; this.notify = notify; }
  async control(command) { this.lastCommand = command; }
  async dispose() { this.disposed = true; }
}

test('core owns state transitions and records started once', async () => {
  const engine = new FakeEngine();
  const recorded = [];
  const core = new PlayerCore({ engine, history: { recordStarted: async event => { recorded.push(event); } } });
  const session = await core.open(request);
  const events = [];
  core.events.subscribe(event => events.push(event));
  await engine.notify({ type: 'playing' });
  await engine.notify({ type: 'playing' });
  await engine.notify({ type: 'progress', position_sec: 12, duration_sec: 100 });
  await engine.notify({ type: 'paused' });
  assert.equal(core.state, 'paused');
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].context.media_file_id, 9);
  assert.equal(events.filter(event => event.type === 'started').length, 1);
  assert.deepEqual(events.at(-1).payload, { state: 'paused' });
  await core.close();
  assert.equal(core.state, 'stopped');
  assert.equal(engine.disposed, true);
  assert.equal(events.at(-1).type, 'stopped');
  await assert.rejects(() => core.control({ session_id: randomUUID(), action: 'pause' }), /stale/);
  assert.equal(session.context.work_id, 7);
});

test('core rejects invalid transition and keeps session isolation', async () => {
  const engine = new FakeEngine();
  const core = new PlayerCore({ engine, history: { recordStarted: async () => {} } });
  await core.open(request);
  await assert.rejects(() => engine.notify({ type: 'seeking' }), /invalid player transition/);
  await assert.rejects(() => core.control({ session_id: randomUUID(), action: 'play' }), /stale/);
});

test('reopening after a terminal state records started for the new session', async () => {
  const engine = new FakeEngine();
  const recorded = [];
  const core = new PlayerCore({ engine, history: { recordStarted: async event => recorded.push(event) } });
  const first = await core.open(request);
  await engine.notify({ type: 'playing' });
  await core.close();
  const second = await core.open({ ...request, request_id: randomUUID() });
  await engine.notify({ type: 'playing' });
  assert.equal(recorded.length, 2);
  assert.notEqual(first.session_id, second.session_id);
  assert.notEqual(recorded[0].session_id, recorded[1].session_id);
});

test('core forwards bounded track selection to the engine', async () => {
  const engine = new FakeEngine();
  const core = new PlayerCore({ engine, history: { recordStarted: async () => {} } });
  const session = await core.open({ ...request, request_id: randomUUID() });
  await core.control({ schemaVersion: 1, request_id: randomUUID(), session_id: session.session_id, action: 'selectTrack', args: { track_type: 'audio', track_id: 2 } });
  assert.deepEqual(engine.lastCommand, { schemaVersion: 1, request_id: engine.lastCommand.request_id, session_id: session.session_id, action: 'selectTrack', args: { track_type: 'audio', track_id: 2 } });
});

test('engine disconnect exposes an explicit terminal reopen path', async () => {
  const engine = new FakeEngine();
  const recorded = [];
  const core = new PlayerCore({ engine, history: { recordStarted: async event => recorded.push(event) } });
  await assert.rejects(() => core.reopen(request), /terminal/);
  const first = await core.open({ ...request, request_id: randomUUID() });
  await engine.notify({ type: 'playing' });
  await engine.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
  assert.equal(core.canReopen, true);
  const second = await core.reopen({ ...request, request_id: randomUUID() });
  assert.notEqual(first.session_id, second.session_id);
  await engine.notify({ type: 'playing' });
  assert.equal(recorded.length, 2);
});

test('an old control callback cannot start or advance a reopened session', async () => {
  const engine = new FakeEngine();
  engine.control = async (_command, notify) => { engine.controlNotify = notify; };
  const recorded = [], events = [];
  const core = new PlayerCore({ engine, history: { recordStarted: async e => recorded.push(e) }, onEvent: e => events.push(e) });
  const first = await core.open(request);
  await engine.notify({ type: 'playing' });
  await core.control({ schemaVersion: 1, request_id: randomUUID(), session_id: first.session_id, action: 'pause', args: {} });
  const oldCallback = engine.controlNotify;
  await engine.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
  await core.reopen({ ...request, request_id: randomUUID() });
  const count = events.length;
  await assert.rejects(async () => oldCallback({ type: 'playing' }), /stale/);
  await assert.rejects(async () => oldCallback({ type: 'progress', position_sec: 20, duration_sec: 100 }), /stale/);
  assert.equal(core.state, 'opening');
  assert.equal(events.length, count);
  assert.equal(recorded.length, 1);
  await engine.notify({ type: 'playing' });
  await engine.notify({ type: 'playing' });
  assert.equal(recorded.length, 2);
});

test('a delayed old open failure cannot dispose or fail a reopened session', async () => {
  let failOldOpen, opens = 0, disposals = 0;
  const events = [], recorded = [];
  const engine = {
    async open(_location, notify) {
      engine.notify = notify;
      if (++opens === 1) await new Promise((_resolve, reject) => { failOldOpen = reject; });
    },
    async dispose() { disposals++; },
  };
  const core = new PlayerCore({ engine, history: { recordStarted: async e => recorded.push(e) }, onEvent: e => events.push(e) });
  const opening = core.open(request);
  const rejected = assert.rejects(opening, /old open failed/);
  await new Promise(resolve => setImmediate(resolve));
  await engine.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
  const session = await core.reopen({ ...request, request_id: randomUUID() });
  await engine.notify({ type: 'playing' });
  const count = events.length;
  failOldOpen(new Error('old open failed'));
  await rejected;
  assert.equal(core.session.session_id, session.session_id);
  assert.equal(core.state, 'playing');
  assert.equal(disposals, 0);
  assert.equal(events.length, count);
  assert.equal(recorded.length, 1);
});

test('a playing notification awaiting an old listener cannot start a new session', async () => {
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { entered = resolve; });
  const engine = new FakeEngine(), recorded = [];
  let firstSession;
  const core = new PlayerCore({ engine, history: { recordStarted: async e => recorded.push(e) }, onEvent: async e => {
    if (e.session_id === firstSession && e.type === 'stateChanged' && e.payload.state === 'playing') { entered(); await gate; }
  } });
  firstSession = (await core.open(request)).session_id;
  const oldNotification = engine.notify({ type: 'playing' });
  await waiting;
  await engine.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
  await core.reopen({ ...request, request_id: randomUUID() });
  release(); await oldNotification;
  assert.equal(core.state, 'opening');
  assert.equal(recorded.length, 0);
  await engine.notify({ type: 'playing' });
  assert.equal(recorded.length, 1);
});

test('a delayed close cannot stop or fail a newer playback session', async () => {
  for (const disposalFails of [false, true]) {
    const engine = new FakeEngine();
    let finish;
    engine.dispose = () => new Promise((resolve, reject) => { finish = () => disposalFails ? reject(new Error('old dispose failed')) : resolve(); });
    const core = new PlayerCore({ engine, history: { recordStarted: async () => {} } });
    await core.open(request); await engine.notify({ type: 'playing' });
    const closing = core.close();
    const completion = disposalFails ? assert.rejects(closing, /old dispose failed/) : closing;
    await engine.notify({ type: 'error', code: 'ENGINE_DISCONNECTED', retryable: true });
    const second = await core.reopen({ ...request, request_id: randomUUID() });
    await engine.notify({ type: 'playing' });
    finish(); await completion;
    assert.equal(core.session.session_id, second.session_id);
    assert.equal(core.state, 'playing');
  }
});
