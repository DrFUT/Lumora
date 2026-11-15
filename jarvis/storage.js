import { STORAGE_VERSION, createInitialState, normalizeState } from './state.js';

export const STORAGE_KEY = 'lumora.jarvis.state.v1';

export function loadState(storage = globalThis.localStorage, clock) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return createInitialState(clock);
    const parsed = JSON.parse(raw);
    if (parsed?.version !== STORAGE_VERSION) return normalizeState(parsed, clock);
    return normalizeState(parsed, clock);
  } catch {
    return createInitialState(clock);
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify({ ...state, version: STORAGE_VERSION })); return true; } catch { return false; }
}
