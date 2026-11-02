import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../tv-mode/router.mjs';
import { FocusManager } from '../tv-mode/focus-manager.mjs';
import { InputAdapter } from '../tv-mode/input-adapter.mjs';
import { ModePersistence, defaultPersistence } from '../tv-mode/mode-persistence.mjs';
import { ModeManager } from '../tv-mode/mode-manager.mjs';

function deferred() {
  let resolve; let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness(options = {}) {
  const envelope = options.envelope ?? defaultPersistence();
  const storage = {
    value: JSON.stringify(envelope), writes: 0, failures: new Set(), unavailable: false,
    getItem() { return this.value; },
    setItem(_key, value) {
      this.writes++;
      if (this.unavailable || this.failures.has(this.writes)) throw new Error('quota');
      this.value = value;
    },
  };
  const h = { storage, router: new Router(options.route), events: [], inputs: [], calls: [], scroll: 0, domFocus: null, layout: 'desktop' };
  h.persistence = new ModePersistence(storage);
  h.focus = new FocusManager({ getScrollY: () => h.scroll, scrollTo: value => { h.scroll = value; } });
  let disposers = [];
  h.render = mode => {
    for (const dispose of disposers) dispose();
    disposers = [];
    h.layout = mode;
    for (const [index, id] of ['first', 'second'].entries()) {
      const el = { isConnected: true, focus() { h.domFocus = id; }, getBoundingClientRect() { return { left: index * 20, top: 0, width: 10, height: 10 }; } };
      const unregister = h.focus.register(el, { focusId: id, groupId: 'rail', neighbors: index ? { left: 'first' } : { right: 'second' } });
      disposers.push(() => { unregister(); el.isConnected = false; });
    }
  };
  h.render('desktop'); h.focus.focus('first');
  h.input = new InputAdapter(); h.input.start();
  h.input.onInput(event => { h.inputs.push(event); if (event.type === 'move') h.focus.move(event.direction, event.source); });
  h.key = (key = 'ArrowRight') => h.input.handleKey({ key, target: { tagName: 'BODY' }, preventDefault() {} });
  h.manager = new ModeManager({ input: h.input, persistence: h.persistence, router: h.router, focus: h.focus,
    applyMode(mode, context) { h.calls.push(mode); return options.apply ? options.apply(mode, context, h) : h.render(mode); },
  });
  h.manager.on('modeChanged', detail => h.events.push({ type: 'success', detail }));
  h.manager.on('modeSwitchFailed', detail => h.events.push({ type: 'failure', detail }));
  return h;
}

test('S04 persist_failed releases input after checkpoint write failure', async () => {
  const h = harness(); h.storage.failures.add(1);
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.deepEqual(h.calls, []);
  assert.equal(h.key(), true);
  assert.equal(h.domFocus, 'second');
  assert.equal(h.manager.current(), 'desktop');
  assert.equal(h.events.filter(e => e.type === 'failure').length, 1);
});

test('L01 snapshot exception returns failure and releases busy for a retry', async () => {
  const h = harness(); const snapshot = h.router.snapshot.bind(h.router);
  h.router.snapshot = () => { throw new Error('snapshot'); };
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  h.router.snapshot = snapshot;
  assert.equal((await h.manager.switchTo('tv')).ok, true);
  assert.equal(h.key(), true);
});

test('L01 freeze that mutates then throws still releases input', async () => {
  const h = harness(); const freeze = h.input.freeze.bind(h.input);
  h.input.freeze = () => { freeze(); throw new Error('freeze'); };
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(h.key(), true);
  assert.equal(h.domFocus, 'second');
});

test('L02 save exception does not leave input frozen', async () => {
  const h = harness(); h.persistence.save = () => { throw new Error('storage'); };
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(h.key(), true);
});

test('L04 observer throw cannot undo committed state', async () => {
  const h = harness(); const warnings = []; const warn = console.warn;
  console.warn = (...args) => warnings.push(args);
  h.manager.on('modeChanged', () => { throw new Error('observer'); });
  try {
    assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
    assert.equal(h.manager.current(), 'tv');
    assert.deepEqual(h.calls, ['tv']);
    assert.equal(h.events.filter(e => e.type === 'failure').length, 0);
    assert.equal(warnings.length, 1);
  } finally { console.warn = warn; }
});

function configuredEnvelope() {
  const value = defaultPersistence();
  value.startupMode = 'tv';
  value.modes.desktop.preferences = { density: 'desktop', custom: true };
  value.modes.tv.preferences = { density: 'large' };
  value.modes.desktop.routes.other = { focusId: 'other', scrollY: 22, filter: { year: 2024 } };
  value.modes.tv.routes.other = { focusId: 'other-tv', scrollY: 99 };
  value.gamepads = { deadZone: 0.4, bindings: { confirm: 'Button0' } };
  return value;
}

test('S01 preserves envelope partitions on successful switch', async () => {
  const envelope = configuredEnvelope(); const before = structuredClone(envelope);
  const h = harness({ envelope });
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
  const loaded = new ModePersistence(h.storage).load();
  assert.deepEqual(loaded.gamepads, before.gamepads);
  assert.deepEqual(loaded.modes.desktop.preferences, before.modes.desktop.preferences);
  assert.deepEqual(loaded.modes.tv.preferences, before.modes.tv.preferences);
  assert.deepEqual(loaded.modes.desktop.routes.other, before.modes.desktop.routes.other);
  assert.deepEqual(loaded.modes.tv.routes.other, before.modes.tv.routes.other);
  assert.equal(loaded.startupMode, 'tv');
  assert.equal(loaded.lastMode, 'tv');
  assert.deepEqual(envelope, before);
});

test('S02 startup setting is persisted independently without changing lastMode or layout', async () => {
  const h = harness({ envelope: configuredEnvelope() });
  for (const mode of ['last', 'desktop', 'tv']) {
    h.manager.setStartupMode(mode);
    const loaded = new ModePersistence(h.storage).load();
    assert.equal(loaded.startupMode, mode);
    assert.equal(loaded.lastMode, 'desktop');
    assert.deepEqual(loaded.gamepads, configuredEnvelope().gamepads);
    assert.deepEqual(h.calls, []);
  }
  await h.manager.switchTo('tv'); await h.manager.switchTo('desktop');
  assert.equal(new ModePersistence(h.storage).load().startupMode, 'tv');
  assert.equal(h.manager.current(), 'desktop');
});

test('S03 lastMode changes only from checkpoint to completed commit', async () => {
  let checkpoint;
  const h = harness({ apply(mode, _context, h) { checkpoint = h.persistence.load(); h.render(mode); } });
  assert.equal((await h.manager.switchTo('tv')).ok, true);
  assert.equal(checkpoint.lastMode, 'desktop');
  assert.equal(h.persistence.load().lastMode, 'tv');
  assert.equal(h.storage.writes, 2);
});

test('C01 real managers preserve focus, scroll and route-specific filters', async () => {
  const route = { kind: 'library', query: 'film', filters: { year: 2024 }, sort: 'title' };
  const h = harness({ route }); h.focus.focus('second'); h.scroll = 120;
  assert.equal((await h.manager.switchTo('tv')).ok, true);
  assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 120);
  const loaded = h.persistence.load(); const key = h.router.snapshot().snapshotKey;
  assert.deepEqual(loaded.modes.desktop.routes[key], { focusId: 'second', scrollY: 120, filter: { year: 2024 }, sort: 'title' });
  h.focus.focus('first'); h.scroll = 300;
  assert.equal((await h.manager.switchTo('desktop')).ok, true);
  assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 120);
  assert.deepEqual(h.router.current(), route);
});

test('L02 load exception returns persist_failed without writing defaults', async () => {
  const h = harness(); h.persistence.load = () => { throw new Error('load'); };
  const raw = h.storage.value;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(h.storage.value, raw); assert.deepEqual(h.calls, []);
  assert.equal(h.key(), true);
});

test('S05 commit write failure rolls back UI and compensates persistence', async () => {
  const h = harness({ envelope: configuredEnvelope() });
  h.focus.focus('second'); h.scroll = 120; h.storage.failures.add(2);
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.deepEqual(h.calls, ['tv', 'desktop']);
  assert.equal(h.layout, 'desktop'); assert.equal(h.manager.current(), 'desktop');
  assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 120);
  assert.equal(h.persistence.load().lastMode, 'desktop');
  assert.deepEqual(h.persistence.load().gamepads, configuredEnvelope().gamepads);
  const d = h.events.at(-1).detail;
  assert.equal(d.application.targetLayout, 'applied');
  assert.equal(d.persistence.commit, 'failed');
  assert.equal(d.persistence.compensation, 'saved');
  assert.equal(d.transaction, 'rolled_back');
  assert.equal(d.inputReleased, true);
});

test('C04 compensation failure is explicit and never silently falls back to memory success', async () => {
  const h = harness({ envelope: configuredEnvelope() }); const before = h.storage.value;
  h.storage.unavailable = true;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(h.storage.value, before);
  const d = h.events.at(-1).detail;
  assert.equal(d.persistence.checkpoint, 'failed');
  assert.equal(d.persistence.memory, 'unknown');
  assert.equal(d.persistence.compensation, 'failed');
  assert.equal(d.recoveryRequired, true); assert.equal(d.transaction, 'recovery_required');
  assert.equal(h.key(), true);
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
});

test('A01 async apply cannot settle or commit lastMode before readiness', async () => {
  const gate = deferred(); let settled = false;
  const h = harness({ apply(mode, context, h) { return context.phase === 'apply' ? gate.promise.then(() => h.render(mode)) : h.render(mode); } });
  const pending = h.manager.switchTo('tv').then(result => { settled = true; return result; });
  try {
    await Promise.resolve(); await Promise.resolve();
    assert.equal(settled, false);
    assert.equal(h.manager.current(), 'desktop'); assert.equal(h.persistence.load().lastMode, 'desktop');
    assert.equal(h.key(), false); assert.equal(h.events.length, 0);
  } finally { gate.resolve(); await pending; }
  assert.deepEqual(await pending, { ok: true, mode: 'tv' });
  assert.equal(h.layout, 'tv'); assert.equal(h.persistence.load().lastMode, 'tv'); assert.equal(h.key(), true);
});

test('A02 async apply rejection rolls back actual layout focus and scroll', async () => {
  const h = harness({ apply(mode, context, h) {
    h.render(mode);
    if (context.phase === 'apply') { const p = Promise.reject(new Error('async render')); p.catch(() => {}); return p; }
  } });
  h.focus.focus('second'); h.scroll = 120;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(h.layout, 'desktop'); assert.equal(h.manager.current(), 'desktop');
  assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 120);
  assert.equal(h.persistence.load().lastMode, 'desktop');
  assert.equal(h.events.filter(e => e.type === 'success').length, 0);
  assert.equal(h.events.at(-1).detail.rollback.layout, 'ok');
  assert.equal(h.key('ArrowLeft'), true); assert.equal(h.domFocus, 'first');
});

test('A03 async rollback is awaited before releasing frozen input', async () => {
  const gate = deferred(); let settled = false;
  const h = harness({ apply(mode, context, h) {
    if (context.phase === 'apply') { h.render(mode); throw new Error('render'); }
    return gate.promise.then(() => h.render(mode));
  } });
  const pending = h.manager.switchTo('tv').then(result => { settled = true; return result; });
  try {
    await Promise.resolve(); await Promise.resolve();
    assert.equal(settled, false); assert.equal(h.key(), false);
    assert.deepEqual(await h.manager.switchTo('desktop'), { ok: false, reason: 'busy' });
    assert.equal(h.events.length, 0);
  } finally { gate.resolve(); await pending; }
  assert.deepEqual(await pending, { ok: false, reason: 'render_failed' });
  assert.equal(h.layout, 'desktop'); assert.equal(h.key(), true);
});

test('A04 async rollback rejection reports recoveryRequired without claiming recovery', async () => {
  const h = harness({ apply(mode, context, h) {
    if (context.phase === 'apply') { h.render(mode); throw new Error('render'); }
    const p = Promise.reject(new Error('rollback')); p.catch(() => {}); return p;
  } });
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  const d = h.events.at(-1).detail;
  assert.equal(d.rollback.layout, 'failed'); assert.equal(d.recoveryRequired, true);
  assert.equal(d.inputReleased, true); assert.equal(h.key(), true);
  assert.equal(h.manager.current(), 'desktop'); assert.equal(h.layout, 'tv');
  const calls = h.calls.length;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(h.calls.length, calls);
});

test('C02 concurrent switch and startup requests cannot race a pending transaction', async () => {
  const gate = deferred();
  const h = harness({ apply(mode, context, h) { return context.phase === 'apply' ? gate.promise.then(() => h.render(mode)) : h.render(mode); } });
  const pending = h.manager.switchTo('tv');
  try {
    assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'busy' });
    assert.deepEqual(await h.manager.switchTo('desktop'), { ok: false, reason: 'busy' });
    assert.throws(() => h.manager.setStartupMode('desktop'), { code: 'busy' });
    assert.equal(h.storage.writes, 1); assert.deepEqual(h.calls, ['tv']);
  } finally { gate.resolve(); await pending; }
  assert.equal(h.manager.current(), 'tv'); assert.equal(h.persistence.load().lastMode, 'tv');
});

test('C03 synchronous callback and idle same-mode requests are harmless', async () => {
  const h = harness();
  assert.deepEqual(await h.manager.switchTo('desktop'), { ok: true, mode: 'desktop' });
  assert.equal(h.storage.writes, 0); assert.deepEqual(h.calls, []); assert.equal(h.events.length, 0);
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
  const writes = h.storage.writes;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
  assert.equal(h.storage.writes, writes); assert.equal(h.events.length, 1);
});

test('C01 target-mode snapshot and preferences take precedence without mutating stored partitions', async () => {
  const envelope = configuredEnvelope(); envelope.modes.tv.routes.home = { focusId: 'second', scrollY: 99, custom: 'keep' };
  let contextSeen;
  const h = harness({ envelope, apply(mode, context, h) { contextSeen = context; context.preferences.density = 'mutated-copy'; h.render(mode); } });
  h.scroll = 12;
  assert.equal((await h.manager.switchTo('tv')).ok, true);
  assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 99);
  assert.deepEqual(contextSeen.route, { kind: 'home' });
  const loaded = h.persistence.load();
  assert.equal(loaded.modes.tv.routes.home.custom, 'keep');
  assert.equal(loaded.modes.tv.preferences.density, 'large');
  assert.equal(loaded.modes.desktop.routes.home.scrollY, 12);
});

test('L03 failed target focus restores the old focus and releases input', async () => {
  const h = harness(); const restore = h.focus.restore.bind(h.focus); let calls = 0;
  h.focus.restore = (...args) => ++calls === 1 ? false : restore(...args);
  h.focus.focus('second'); h.scroll = 120;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(h.layout, 'desktop'); assert.equal(h.domFocus, 'second'); assert.equal(h.scroll, 120);
  assert.equal(h.events.at(-1).detail.rollback.focus, 'ok');
  assert.equal(h.key('ArrowLeft'), true); assert.equal(h.domFocus, 'first');
});

test('L03 cleanup exception is explicit, never reports success or leaves a busy lock', async () => {
  const h = harness(); h.input.unfreeze = () => { throw new Error('unfreeze'); };
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  const d = h.events.at(-1).detail;
  assert.equal(d.inputReleased, false); assert.equal(d.recoveryRequired, true);
  assert.equal(h.manager.current(), 'desktop'); assert.equal(h.persistence.load().lastMode, 'desktop');
  assert.equal(h.events.filter(e => e.type === 'success').length, 0);
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(h.events.at(-1).detail.phase, 'recovery-required');
  assert.equal(h.events.at(-1).detail.inputReleased, false);
});

test('C05 active modal blocks switching without changing stacks, storage or input', async () => {
  const h = harness(); h.router.openModal({ id: 'info', openerFocusId: 'first' });
  const modals = h.router.modalStack(); const raw = h.storage.value;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'busy' });
  assert.deepEqual(h.router.modalStack(), modals); assert.equal(h.storage.value, raw);
  assert.equal(h.storage.writes, 0); assert.deepEqual(h.calls, []); assert.equal(h.key(), true);
  assert.equal(h.events.at(-1).detail.phase, 'preflight-modal');
});

test('C05 illegal route mutation reports incomplete recovery instead of inventing stack restoration', async () => {
  const h = harness({ apply(mode, context, h) { h.render(mode); if (context.phase === 'apply') h.router.push({ kind: 'settings', section: 'general' }); } });
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  const d = h.events.at(-1).detail;
  assert.equal(d.rollback.routes, 'failed'); assert.equal(d.recoveryRequired, true);
  assert.equal(h.manager.current(), 'desktop'); assert.equal(h.key(), true);
});

test('S02 startup write failure preserves the previous setting and reports failed persistence', () => {
  const h = harness({ envelope: configuredEnvelope() }); const before = h.storage.value;
  h.storage.failures.add(1);
  assert.throws(() => h.manager.setStartupMode('desktop'), { code: 'persist_failed' });
  assert.equal(h.storage.value, before); assert.equal(h.persistence.load().startupMode, 'tv');
  assert.equal(h.events.at(-1).detail.phase, 'startup-setting');
  assert.equal(h.events.at(-1).detail.persistence.commit, 'failed');
  assert.equal(h.events.at(-1).detail.persistence.compensation, 'saved');
  assert.deepEqual(h.calls, []); assert.equal(h.key(), true);
});

test('L02 thrown save keeps original configuration and distinguishes failed commit from memory certainty', async () => {
  const h = harness({ envelope: configuredEnvelope() }); const before = h.storage.value;
  const save = h.persistence.save.bind(h.persistence); let calls = 0;
  h.persistence.save = value => { if (++calls === 2) throw new Error('storage threw'); return save(value); };
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(h.persistence.load().startupMode, JSON.parse(before).startupMode);
  assert.deepEqual(h.persistence.load().gamepads, JSON.parse(before).gamepads);
  const d = h.events.at(-1).detail;
  assert.equal(d.application.targetLayout, 'applied'); assert.equal(d.persistence.memory, 'unknown');
  assert.equal(d.persistence.commit, 'failed'); assert.equal(d.transaction, 'rolled_back');
});

test('review P1 unreadable storage cannot turn a default fallback into destructive configuration writes', async () => {
  const h = harness({ envelope: configuredEnvelope() }); const before = h.storage.value;
  h.storage.getItem = () => { throw new Error('storage read denied'); };
  // A new real carrier has no trusted in-memory copy of the original configuration.
  const persistence = new ModePersistence(h.storage);
  const manager = new ModeManager({ input: h.input, router: h.router, focus: h.focus, persistence, applyMode: mode => h.render(mode) });
  assert.deepEqual(await manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(h.storage.value, before); assert.equal(h.storage.writes, 0);
  assert.equal(h.layout, 'desktop'); assert.equal(h.key(), true);
  assert.throws(() => manager.setStartupMode('desktop'), { code: 'persist_failed' });
  assert.equal(h.storage.value, before); assert.equal(h.storage.writes, 0);
  // Existing read-only consumers keep their startup-safe fallback contract.
  assert.deepEqual(persistence.load(), defaultPersistence());
});

test('review P1 absent storage cannot be reported as a complete successful transaction', async () => {
  const h = harness(); const persistence = new ModePersistence(null);
  const manager = new ModeManager({ input: h.input, router: h.router, focus: h.focus, persistence, applyMode: mode => h.render(mode) });
  assert.deepEqual(persistence.save(defaultPersistence()), { ok: false, reason: 'unavailable' });
  assert.deepEqual(await manager.switchTo('tv'), { ok: false, reason: 'persist_failed' });
  assert.equal(manager.current(), 'desktop'); assert.equal(h.layout, 'desktop'); assert.equal(h.key(), true);
});

test('P1 lastMode remains the previously committed mode after failed switch compensation', async () => {
  const envelope = configuredEnvelope();
  envelope.lastMode = 'tv';
  envelope.startupMode = 'desktop';
  const h = harness({ envelope, apply(mode, context, h) {
    if (context.phase === 'apply') throw new Error('target render');
    h.render(mode);
  } });

  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  const persisted = new ModePersistence(h.storage).load();
  assert.equal(persisted.lastMode, 'tv');
  assert.equal(persisted.startupMode, 'desktop');
  assert.equal(h.manager.current(), 'desktop');
  assert.equal(h.layout, 'desktop');
});

test('P1 successful switch keeps the original lastMode contract and fixed startup setting', async () => {
  const envelope = configuredEnvelope();
  envelope.lastMode = 'tv';
  envelope.startupMode = 'desktop';
  const h = harness({ envelope });

  assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
  const persisted = new ModePersistence(h.storage).load();
  assert.equal(persisted.lastMode, 'tv');
  assert.equal(persisted.startupMode, 'desktop');
});

test('P1 retry after a failed switch does not reuse a stale checkpoint', async () => {
  const envelope = configuredEnvelope();
  envelope.lastMode = 'tv';
  envelope.startupMode = 'desktop';
  let failTarget = true;
  const h = harness({ envelope, apply(mode, context, h) {
    if (context.phase === 'apply' && failTarget) throw new Error('target render');
    h.render(mode);
  } });

  assert.deepEqual(await h.manager.switchTo('tv'), { ok: false, reason: 'render_failed' });
  assert.equal(new ModePersistence(h.storage).load().lastMode, 'tv');
  failTarget = false;
  assert.deepEqual(await h.manager.switchTo('tv'), { ok: true, mode: 'tv' });
  assert.deepEqual(await h.manager.switchTo('desktop'), { ok: true, mode: 'desktop' });
  const persisted = new ModePersistence(h.storage).load();
  assert.equal(persisted.lastMode, 'desktop');
  assert.equal(persisted.startupMode, 'desktop');
});
