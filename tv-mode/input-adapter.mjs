const DIRECTIONS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };

export class InputAdapter {
  #listeners = new Set();
  #deviceListeners = new Set();
  #frozen = false;
  #running = false;
  #bindings = new Map();
  #pads = new Map();
  #activePad = null;
  #deadZone = 0.25;
  #initialRepeatMs = 250;
  #repeatMs = 60;

  constructor({ deadZone = 0.25, initialRepeatMs = 250, repeatMs = 60 } = {}) {
    this.#deadZone = deadZone; this.#initialRepeatMs = initialRepeatMs; this.#repeatMs = repeatMs;
  }
  start() { this.#running = true; }
  stop() { this.#running = false; this.#pads.clear(); this.#activePad = null; }
  freeze() { this.#frozen = true; }
  unfreeze() { this.#frozen = false; }
  setBinding(action, binding) { this.#bindings.set(action, binding); }
  onInput(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  onDevice(listener) { this.#deviceListeners.add(listener); return () => this.#deviceListeners.delete(listener); }
  #emit(event) { if (!this.#frozen) for (const listener of this.#listeners) listener(event); }
  #device(state) { for (const listener of this.#deviceListeners) listener(state); }

  handleKey(event) {
    if (this.#frozen || !event || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName) || event.target?.isContentEditable) return false;
    const key = typeof event.key === 'string' ? event.key : '';
    const direction = DIRECTIONS[key] || DIRECTIONS[key.toLowerCase()];
    const action = direction ? { type: 'move', direction, source: 'keyboard', repeat: !!event.repeat } :
      key === 'Enter' ? { type: 'confirm', source: 'keyboard' } :
      key === 'Escape' ? { type: 'back', source: 'keyboard' } :
      key === 'Home' ? { type: 'home', source: 'keyboard' } :
      key === 'End' ? { type: 'end', source: 'keyboard' } :
      ((event.ctrlKey && key.toLowerCase() === 'k') || key === '/') ? { type: 'search', source: 'keyboard' } : null;
    if (!action) return false;
    event.preventDefault?.(); this.#emit(action); return true;
  }

  #directionState(pad) {
    const [x = 0, y = 0] = pad.axes || [];
    const dirs = new Set();
    if (x <= -this.#deadZone || pad.buttons?.[14]?.pressed) dirs.add('left');
    if (x >= this.#deadZone || pad.buttons?.[15]?.pressed) dirs.add('right');
    if (y <= -this.#deadZone || pad.buttons?.[12]?.pressed) dirs.add('up');
    if (y >= this.#deadZone || pad.buttons?.[13]?.pressed) dirs.add('down');
    return dirs;
  }

  poll(getGamepads, now = Date.now(), visible = true) {
    if (this.#frozen || !this.#running && getGamepads == null || !visible) return;
    const pads = typeof getGamepads === 'function' ? (getGamepads() || []) : (getGamepads || []);
    const standard = [...pads].find((pad) => pad && pad.connected !== false && pad.mapping === 'standard');
    const connected = [...pads].find((pad) => pad && pad.connected !== false);
    if (!standard) {
      if (this.#activePad) { this.#device({ kind: 'gamepad', active: false, reason: 'disconnected' }); this.#activePad = null; this.#pads.clear(); }
      if (connected) this.#device({ kind: 'gamepad', active: false, reason: 'unrecognized' });
      return;
    }
    const key = `${standard.index}:${standard.id}`;
    if (this.#activePad !== key) {
      this.#activePad = key; this.#pads.set(key, { directions: new Set(), buttons: new Set(), nextRepeat: new Map() });
      this.#device({ kind: 'gamepad', active: true, id: standard.id, index: standard.index, mapping: 'standard' });
    }
    const state = this.#pads.get(key);
    const directions = this.#directionState(standard);
    for (const direction of directions) {
      if (!state.directions.has(direction)) {
        this.#emit({ type: 'move', direction, source: 'gamepad', repeat: false });
        state.nextRepeat.set(direction, now + this.#initialRepeatMs);
      } else if (now >= (state.nextRepeat.get(direction) ?? Infinity)) {
        this.#emit({ type: 'move', direction, source: 'gamepad', repeat: true });
        state.nextRepeat.set(direction, now + this.#repeatMs);
      }
    }
    for (const direction of state.directions) if (!directions.has(direction)) state.nextRepeat.delete(direction);
    state.directions = directions;
    const pressed = new Set((standard.buttons || []).map((button, index) => button?.pressed ? index : -1).filter((index) => index >= 0));
    for (const button of [0, 1]) {
      if (pressed.has(button) && !state.buttons.has(button)) this.#emit({ type: button === 0 ? 'confirm' : 'back', source: 'gamepad' });
    }
    state.buttons = pressed;
  }
}
