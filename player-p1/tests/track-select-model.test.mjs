import assert from 'node:assert/strict';
import test from 'node:test';
import { trackSelectModel } from '../host/tauri-window/ui/track-select-model.mjs';

test('track dropdown follows the engine selection rather than its prior UI value', () => {
  const tracks = [{ type: 'video', id: 1, selected: true }, { type: 'sub', id: 1, lang: 'en', selected: false }, { type: 'sub', id: 2, lang: 'zh', selected: true }];
  assert.equal(trackSelectModel(tracks, 'sub').value, '2');
  assert.deepEqual(trackSelectModel(tracks, 'sub').options.map(o => o.value), ['1', '2']);
  tracks[1].selected = true; tracks[2].selected = false;
  assert.equal(trackSelectModel(tracks, 'sub').value, '1');
});

test('disabled subtitles, disappearing tracks and disconnected snapshots clear selection', () => {
  assert.equal(trackSelectModel([{ type: 'sub', id: 2, selected: false }], 'sub').value, '');
  assert.deepEqual(trackSelectModel([], 'sub'), { value: '', options: [] });
  assert.deepEqual(trackSelectModel(undefined, 'sub'), { value: '', options: [] });
});
