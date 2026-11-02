import test from 'node:test';
import assert from 'node:assert/strict';

import { Router } from '../tv-mode/router.mjs';
import { FocusManager } from '../tv-mode/focus-manager.mjs';
import { InputAdapter } from '../tv-mode/input-adapter.mjs';
import { ModePersistence, defaultPersistence } from '../tv-mode/mode-persistence.mjs';
import { ModeManager } from '../tv-mode/mode-manager.mjs';

function fakeElement(rect = { left: 0, top: 0, width: 10, height: 10 }) {
  return {
    isConnected: true,
    disabled: false,
    hidden: false,
    focused: false,
    focus() { this.focused = true; },
    getBoundingClientRect() { return rect; },
  };
}

function fakeGamepad({ mapping = 'standard', id = 'Xbox Controller', index = 0, axes = [0, 0, 0, 0], pressed = [] } = {}) {
  const buttons = Array.from({ length: 17 }, (_, button) => ({ pressed: pressed.includes(button), value: pressed.includes(button) ? 1 : 0 }));
  return { mapping, id, index, axes, buttons, connected: true, timestamp: 1 };
}

class MemoryStorage {
  constructor(value = null) { this.value = value; this.writes = 0; }
  getItem() { return this.value; }
  setItem(_key, value) { this.writes += 1; this.value = value; }
}

test('Router closes modal before returning through route stack', () => {
  const router = new Router({ kind: 'home' });
  router.push({ kind: 'category', mediaKind: 'movie' });
  router.push({ kind: 'detail', workId: 'movie:42' });
  router.openModal({ id: 'info', openerFocusId: 'detail:play' });

  router.back();
  assert.equal(router.modalStack().length, 0);
  assert.deepEqual(router.current(), { kind: 'detail', workId: 'movie:42' });
  router.back();
  assert.deepEqual(router.current(), { kind: 'category', mediaKind: 'movie' });
  router.back();
  assert.deepEqual(router.current(), { kind: 'home' });
});

test('FocusManager prefers explicit neighbors and falls back when a focus target disappears', () => {
  const focus = new FocusManager();
  const first = fakeElement({ left: 0, top: 0, width: 10, height: 10 });
  const second = fakeElement({ left: 20, top: 0, width: 10, height: 10 });
  focus.register(first, { focusId: 'rail:first', groupId: 'rail', neighbors: { right: 'rail:second' } });
  focus.register(second, { focusId: 'rail:second', groupId: 'rail', neighbors: { left: 'rail:first' } });
  assert.equal(focus.focus('rail:first', 'default'), true);
  assert.equal(focus.move('right', 'keyboard'), true);
  assert.equal(focus.activeId(), 'rail:second');
  second.isConnected = false;
  assert.equal(focus.restore({ kind: 'home' }, { focusId: 'rail:second', scrollY: 12 }), true);
  assert.equal(focus.activeId(), 'rail:first');
});

test('InputAdapter protects text inputs and emits standard Gamepad navigation with repeat timing', () => {
  const adapter = new InputAdapter();
  const inputs = [];
  const devices = [];
  adapter.onInput((event) => inputs.push(event));
  adapter.onDevice((state) => devices.push(state));

  assert.equal(adapter.handleKey({ key: 'ArrowRight', target: { tagName: 'INPUT' } }), false);
  assert.equal(adapter.handleKey({ key: 'ArrowRight', target: { tagName: 'BODY' } }), true);
  assert.equal(inputs.at(-1).type, 'move');

  const gamepad = fakeGamepad({ axes: [0.8, 0, 0, 0], pressed: [0] });
  adapter.poll(() => [gamepad], 0, true);
  const firstMove = inputs.findLast((event) => event.type === 'move');
  assert.equal(firstMove.direction, 'right');
  assert.equal(inputs.filter((event) => event.type === 'confirm').length, 1);
  adapter.poll(() => [gamepad], 100, true);
  assert.equal(inputs.filter((event) => event.type === 'confirm').length, 1);
  adapter.poll(() => [gamepad], 300, true);
  assert.ok(inputs.filter((event) => event.type === 'move').length >= 2);

  const unknown = fakeGamepad({ mapping: '', id: 'Unknown HID' });
  adapter.poll(() => [unknown], 400, true);
  assert.equal(devices.at(-1).kind, 'gamepad');
  assert.equal(devices.at(-1).active, false);
  assert.equal(devices.at(-1).reason, 'unrecognized');
});

test('ModePersistence survives valid snapshots and safely defaults corrupted or unknown versions', () => {
  const storage = new MemoryStorage();
  const persistence = new ModePersistence(storage);
  const initial = persistence.load();
  assert.deepEqual(initial, defaultPersistence());
  const next = { ...initial, lastMode: 'tv', modes: { ...initial.modes, tv: { preferences: { density: 'large' }, routes: {} } } };
  assert.deepEqual(persistence.save(next), { ok: true });
  assert.equal(persistence.load().lastMode, 'tv');

  storage.value = '{not-json';
  assert.deepEqual(persistence.load(), defaultPersistence());
  storage.value = JSON.stringify({ schemaVersion: 99, lastMode: 'tv' });
  assert.deepEqual(persistence.load(), defaultPersistence());
  storage.value = JSON.stringify({ schemaVersion: 1, lastMode: 'tv', modes: { tv: null } });
  assert.deepEqual(persistence.load(), defaultPersistence());
});

test('ModePersistence reports write failure and does not throw', () => {
  const storage = { getItem() { return null; }, setItem() { throw new Error('quota'); } };
  const persistence = new ModePersistence(storage);
  assert.deepEqual(persistence.save(defaultPersistence()), { ok: false, reason: 'unavailable' });
  assert.deepEqual(persistence.load(), defaultPersistence());
});

test('ModeManager freezes input, persists, switches, restores focus, and emits success', async () => {
  const calls = [];
  const events = [];
  const input = new InputAdapter();
  const freeze = input.freeze.bind(input); const unfreeze = input.unfreeze.bind(input);
  input.freeze = () => { calls.push('freeze'); freeze(); };
  input.unfreeze = () => { calls.push('unfreeze'); unfreeze(); };
  const persistence = new ModePersistence(new MemoryStorage());
  const save = persistence.save.bind(persistence);
  persistence.save = value => { calls.push('save'); return save(value); };
  const router = new Router();
  const focus = new FocusManager();
  focus.register(fakeElement(), { focusId: 'home:continue', groupId: 'home' });
  focus.focus('home:continue');
  const restore = focus.restore.bind(focus);
  focus.restore = (...args) => { calls.push('focus'); return restore(...args); };
  const manager = new ModeManager({ input, persistence, router, focus, applyMode: (mode) => calls.push(`mode:${mode}`) });
  manager.on('modeChanged', (detail) => events.push(detail));

  assert.deepEqual(await manager.switchTo('tv'), { ok: true, mode: 'tv' });
  assert.deepEqual(calls, ['freeze', 'save', 'mode:tv', 'focus', 'save', 'unfreeze']);
  assert.equal(persistence.load().lastMode, 'tv');
  assert.equal(focus.activeId(), 'home:continue');
  assert.deepEqual(events, [{ mode: 'tv', previousMode: 'desktop' }]);
});

test('ModeManager rolls back and unfreezes when applying the new mode fails', async () => {
  const calls = [];
  const input = new InputAdapter();
  const freeze = input.freeze.bind(input); const unfreeze = input.unfreeze.bind(input);
  input.freeze = () => { calls.push('freeze'); freeze(); };
  input.unfreeze = () => { calls.push('unfreeze'); unfreeze(); };
  const persistence = new ModePersistence(new MemoryStorage());
  const router = new Router();
  const focus = new FocusManager();
  focus.register(fakeElement(), { focusId: 'home:continue', groupId: 'home' });
  focus.focus('home:continue');
  const manager = new ModeManager({
    input, persistence, router, focus,
    applyMode: (mode) => { calls.push(`mode:${mode}`); if (mode === 'tv') throw new Error('render'); },
  });

  assert.deepEqual(await manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.deepEqual(calls, ['freeze', 'mode:tv', 'mode:desktop', 'unfreeze']);
  assert.equal(manager.current(), 'desktop');
});
