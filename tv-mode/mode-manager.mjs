function clone(value) { return JSON.parse(JSON.stringify(value)); }

function failureDetail(previousMode, targetMode) {
  return {
    previousMode, targetMode, phase: 'prepare', reason: 'render_failed',
    application: { targetLayout: 'not_started', targetFocus: 'not_started' },
    persistence: { checkpoint: 'not_attempted', commit: 'not_attempted', compensation: 'not_attempted', memory: 'unknown' },
    rollback: { layout: 'not_needed', focus: 'not_needed', persistence: 'not_needed', routes: 'not_needed' },
    inputReleased: true, recoveryRequired: false, transaction: 'failed',
  };
}

function mergeSnapshot(envelope, mode, key, route, snapshot) {
  const previous = envelope.modes[mode].routes[key] || {};
  envelope.modes[mode].routes[key] = {
    ...previous, ...snapshot,
    ...(route.kind === 'library' ? { filter: clone(route.filters), sort: route.sort } : {}),
  };
}

export class ModeManager {
  #mode;
  #busy = false;
  #recoveryRequired = false;
  #recoveryInputReleased = true;
  #input;
  #persistence;
  #router;
  #focus;
  #applyMode;
  #listeners = new Map([['modeChanged', new Set()], ['modeSwitchFailed', new Set()]]);

  constructor({ initialMode = 'desktop', input, persistence, router, focus, applyMode }) {
    if (!['desktop', 'tv'].includes(initialMode)) throw new TypeError('invalid initial mode');
    this.#mode = initialMode; this.#input = input; this.#persistence = persistence;
    this.#router = router; this.#focus = focus; this.#applyMode = applyMode;
  }

  current() { return this.#mode; }
  on(event, listener) {
    const set = this.#listeners.get(event);
    if (!set) throw new TypeError('unknown mode event');
    set.add(listener); return () => set.delete(listener);
  }
  #emit(event, detail) {
    for (const listener of [...this.#listeners.get(event)]) {
      try { listener(clone(detail)); }
      catch (error) { try { console.warn('TV mode observer failed', error); } catch { /* diagnostics cannot change the transaction */ } }
    }
  }

  #save(envelope, detail, stage) {
    try {
      const saved = this.#persistence.save(clone(envelope));
      if (saved?.ok !== true) throw new Error(saved?.reason || 'invalid save result');
      detail.persistence[stage] = 'saved';
    } catch (error) {
      detail.persistence[stage] = 'failed';
      detail.storageError = String(error?.message || error);
      throw error;
    }
  }

  #compensate(envelope, detail) {
    try { this.#save(envelope, detail, 'compensation'); detail.rollback.persistence = 'ok'; }
    catch { detail.rollback.persistence = 'failed'; }
  }

  setStartupMode(mode) {
    if (!['last', 'desktop', 'tv'].includes(mode)) throw new TypeError('invalid startup mode');
    if (this.#busy || this.#recoveryRequired) throw Object.assign(new Error('mode manager unavailable'), { code: this.#busy ? 'busy' : 'persist_failed' });
    const detail = failureDetail(this.#mode, this.#mode);
    detail.phase = 'startup-setting'; detail.reason = 'persist_failed';
    let base; let error;
    this.#busy = true;
    try {
      base = clone(this.#persistence.load({ forWrite: true }));
      const next = clone(base); next.startupMode = mode;
      this.#save(next, detail, 'commit');
    } catch (cause) {
      error = Object.assign(new Error('startup setting was not committed', { cause }), { code: 'persist_failed' });
      if (base && detail.persistence.commit === 'failed') this.#compensate(base, detail);
      detail.recoveryRequired = detail.rollback.persistence === 'failed';
      this.#recoveryRequired ||= detail.recoveryRequired;
      detail.transaction = detail.recoveryRequired ? 'recovery_required' : 'failed';
    } finally { this.#busy = false; }
    if (error) { this.#emit('modeSwitchFailed', detail); throw error; }
  }

  async switchTo(target) {
    if (!['desktop', 'tv'].includes(target)) return { ok: false, reason: 'render_failed' };
    if (this.#busy) return { ok: false, reason: 'busy' };
    if (this.#recoveryRequired) {
      const detail = failureDetail(this.#mode, target);
      detail.phase = 'recovery-required'; detail.recoveryRequired = true; detail.transaction = 'recovery_required';
      detail.inputReleased = this.#recoveryInputReleased;
      this.#emit('modeSwitchFailed', detail);
      return { ok: false, reason: 'render_failed' };
    }
    if (target === this.#mode) return { ok: true, mode: target };
    this.#busy = true;
    const previous = this.#mode;
    const detail = failureDetail(previous, target);
    let base; let checkpoint; let routeSnapshot; let focusSnapshot; let stacks;
    let freezeAttempted = false; let applyAttempted = false; let result;
    const stackState = () => JSON.stringify([this.#router.routeStack(), this.#router.modalStack()]);
    const rollback = async () => {
      if (applyAttempted) {
        try {
          await this.#applyMode(previous, { phase: 'rollback', route: clone(routeSnapshot.route), preferences: clone(base.modes[previous].preferences) });
          detail.rollback.layout = 'ok';
        } catch { detail.rollback.layout = 'failed'; }
        try { detail.rollback.focus = this.#focus.restore(routeSnapshot.route, focusSnapshot) ? 'ok' : 'failed'; }
        catch { detail.rollback.focus = 'failed'; }
        try { detail.rollback.routes = stackState() === stacks ? 'ok' : 'failed'; }
        catch { detail.rollback.routes = 'failed'; }
      }
      if (base && (detail.persistence.checkpoint === 'failed' || detail.persistence.checkpoint === 'saved' || detail.persistence.commit !== 'not_attempted')) {
        const compensation = clone(detail.persistence.checkpoint === 'failed' ? base : checkpoint);
        // The checkpoint protects the in-flight switch, but it is not the last
        // committed mode. Restore the original lastMode while preserving the
        // latest UI snapshot captured for the previous mode.
        compensation.lastMode = base.lastMode;
        this.#compensate(compensation, detail);
      }
      this.#mode = previous;
    };
    try {
      if (this.#router.modalStack().length) {
        detail.phase = 'preflight-modal'; detail.reason = 'busy';
        result = { ok: false, reason: 'busy' };
      } else {
        freezeAttempted = true; detail.inputReleased = false;
        this.#input.freeze('mode-switch');
        routeSnapshot = this.#router.snapshot();
        focusSnapshot = this.#focus.snapshot(routeSnapshot.route);
        stacks = stackState();
        detail.phase = 'load';
        base = clone(this.#persistence.load({ forWrite: true }));
        checkpoint = clone(base);
        mergeSnapshot(checkpoint, previous, routeSnapshot.snapshotKey, routeSnapshot.route, focusSnapshot);
        checkpoint.lastMode = previous;
        const targetSnapshot = clone(base.modes[target].routes[routeSnapshot.snapshotKey] || focusSnapshot);
        detail.phase = 'checkpoint'; this.#save(checkpoint, detail, 'checkpoint');
        detail.phase = 'apply'; applyAttempted = true; detail.application.targetLayout = 'started';
        await this.#applyMode(target, { phase: 'apply', route: clone(routeSnapshot.route), preferences: clone(base.modes[target].preferences) });
        detail.application.targetLayout = 'applied';
        if (stackState() !== stacks) throw new Error('layout callback changed route/modal stacks');
        detail.phase = 'focus';
        if (!this.#focus.restore(routeSnapshot.route, targetSnapshot)) {
          detail.application.targetFocus = 'failed'; throw new Error('focus restore failed');
        }
        detail.application.targetFocus = 'restored';
        const next = clone(checkpoint);
        mergeSnapshot(next, target, routeSnapshot.snapshotKey, routeSnapshot.route, this.#focus.snapshot(routeSnapshot.route));
        next.lastMode = target;
        detail.phase = 'commit'; this.#save(next, detail, 'commit');
        this.#mode = target; result = { ok: true, mode: target };
      }
    } catch (error) {
      detail.reason = ['load', 'checkpoint', 'commit'].includes(detail.phase) ? 'persist_failed' : 'render_failed';
      detail.error = String(error?.message || error);
      await rollback(); result = { ok: false, reason: detail.reason };
    } finally {
      try {
        if (freezeAttempted) this.#input.unfreeze();
        detail.inputReleased = true;
      } catch (error) {
        detail.phase = 'cleanup'; detail.reason = 'render_failed'; detail.error = String(error?.message || error);
        if (result?.ok) await rollback();
        result = { ok: false, reason: 'render_failed' };
      } finally { this.#busy = false; }
    }
    detail.recoveryRequired = !detail.inputReleased || Object.values(detail.rollback).includes('failed');
    this.#recoveryRequired ||= detail.recoveryRequired;
    if (detail.recoveryRequired) this.#recoveryInputReleased = detail.inputReleased;
    detail.transaction = result.ok ? 'committed' : detail.recoveryRequired ? 'recovery_required' : applyAttempted ? 'rolled_back' : 'failed';
    this.#emit(result.ok ? 'modeChanged' : 'modeSwitchFailed', result.ok ? { mode: target, previousMode: previous } : detail);
    return result;
  }
}
