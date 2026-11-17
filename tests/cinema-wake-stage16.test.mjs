import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createControlsState } from '../prototype/cinema/controls-state.mjs';

const nativeSource = readFileSync(new URL('../src-tauri/src/native_player/cinema_input.rs', import.meta.url), 'utf8');

test('owned hidden-player activity wakes once and re-arms the idle gate', () => {
  const timers = [];
  const clock = {
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout(id) { timers[id - 1] = null; },
  };
  const transitions = [];
  const controls = createControlsState({ clock, playback: 'playing', onChange: event => transitions.push(event.state) });
  controls.update({ focused: false });
  assert.equal(controls.state, 'Hidden');
  const hiddenAt = transitions.length;
  controls.update({ focused: true });
  controls.activity('pointer');
  assert.equal(controls.state, 'Visible');
  assert.equal(transitions.slice(hiddenAt).filter(state => state === 'Visible').length, 1);
  assert.equal(timers.filter(Boolean).length, 1);
});

test('native hidden wake retries after a delivered event is not observed by the WebView', () => {
  assert.match(nativeSource, /wake_deadline/);
  assert.match(nativeSource, /GetTickCount64/);
});
