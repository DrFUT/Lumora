const KEY = 'lumora.tv-mode.v1';

export function defaultPersistence() {
  return {
    schemaVersion: 1,
    lastMode: 'desktop',
    startupMode: 'last',
    modes: { desktop: { preferences: {}, routes: {} }, tv: { preferences: {}, routes: {} } },
    gamepads: { deadZone: 0.25, bindings: {} },
  };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function valid(value) {
  if (!value || value.schemaVersion !== 1 || !['desktop', 'tv'].includes(value.lastMode) || !['last', 'desktop', 'tv'].includes(value.startupMode)) return false;
  if (!value.modes || !value.modes.desktop || !value.modes.tv || typeof value.modes.desktop !== 'object' || typeof value.modes.tv !== 'object') return false;
  if (!value.gamepads || typeof value.gamepads !== 'object' || typeof value.gamepads.deadZone !== 'number' || value.gamepads.deadZone < 0 || value.gamepads.deadZone > 1) return false;
  return Object.values(value.modes).every((mode) => mode.preferences && typeof mode.preferences === 'object' && mode.routes && typeof mode.routes === 'object');
}

export class ModePersistence {
  #storage;
  #key;
  #memory = defaultPersistence();

  constructor(storage = globalThis.localStorage, key = KEY) { this.#storage = storage; this.#key = key; }
  load({ forWrite = false } = {}) {
    let raw;
    try {
      if (forWrite && typeof this.#storage?.getItem !== 'function') throw new Error('storage unavailable for read-modify-write');
      raw = this.#storage?.getItem(this.#key);
    } catch (error) { if (forWrite) throw error; return clone(this.#memory); }
    if (!raw) return clone(this.#memory);
    try {
      const parsed = JSON.parse(raw);
      if (!valid(parsed)) {
        if (forWrite) throw new Error('invalid snapshot cannot be overwritten by a fallback');
        return defaultPersistence();
      }
      this.#memory = clone(parsed); return clone(parsed);
    } catch (error) { if (forWrite) throw error; return defaultPersistence(); }
  }
  save(next) {
    if (!valid(next)) return { ok: false, reason: 'invalid' };
    const copy = clone(next); this.#memory = copy;
    try {
      if (typeof this.#storage?.setItem !== 'function') throw new Error('storage unavailable');
      this.#storage.setItem(this.#key, JSON.stringify(copy)); return { ok: true };
    }
    catch { return { ok: false, reason: 'unavailable' }; }
  }
  clearRoute(mode, routeKey) {
    const next = this.load();
    if (next.modes[mode]?.routes) delete next.modes[mode].routes[routeKey];
    return this.save(next);
  }
}

export { KEY as MODE_PERSISTENCE_KEY };
