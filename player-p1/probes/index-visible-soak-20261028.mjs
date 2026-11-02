import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const run = resolve(root, 'evidence/local/interactive-native-soak-20261028T054359-794332');
const out = resolve(root, 'evidence/manifests/p1-visible-soak-20261028-final2.json');
if (existsSync(out)) throw new Error('INDEX_ALREADY_EXISTS_DO_NOT_OVERWRITE');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const rel = path => relative(root, path).replaceAll('\\', '/');
const files = [];
const add = (path, category) => {
  if (!existsSync(path)) return;
  files.push({ path: rel(path), category, bytes: statSync(path).size, sha256: hash(path) });
};
const names = [
  'host-result.json', 'native-soak-result.json', 'native-soak-live.json',
  'native-soak-samples.ndjson', 'observer-cleanup.json', 'visible-result.json',
  'visible-ready.json', 'visible-preflight.json', 'visible-calibration.json',
  'visible-samples.ndjson', 'visible-stop.json', 'setup.log', 'launch.json',
  'open-result.json', 'database-audit.json', 'bridge-result.json',
  'engine-result.json', 'frontend-result.json', 'mouse-observer-result.json'
];
for (const name of names) add(join(run, name), 'final-visible-soak-run');
const frames = resolve(run, 'visible-frames');
for (const name of ['00000.jpg', '00300.jpg', '00600.jpg', '00900.jpg', '01200.jpg', '01500.jpg', '01800.jpg', '01810.jpg']) {
  add(join(frames, name), 'representative-visual-review');
}
for (const path of [
  resolve(root, 'reports/23-long-stability-and-admission-diagnosis.md'),
  resolve(root, 'reports/24-visible-soak-fixed-protocol.md'),
  resolve(root, 'probes/observe-visible-video.ps1'),
  resolve(root, 'probes/native-soak-driver.mjs'),
  resolve(root, 'evidence/local/precise-history-restart-2026-10-28T05-36-36-750Z/result.json'),
  resolve(root, 'evidence/local/original-exit-review-2026-10-28T05-40-41-361Z/result.json'),
  resolve(root, 'evidence/local/visible-soak-current-20261028.pointer')
]) add(path, 'scope-and-prior-evidence');
const result = {
  schemaVersion: 1,
  at_utc: new Date().toISOString(),
  p1_status: 'PARTIAL',
  p3: 'NOT AUTHORIZED / NOT STARTED',
  distribution: 'NOT CLEARED',
  run: rel(run),
  statuses: {
    visible_1hz_1800s: 'PASS (限定范围)',
    representative_frames: 'PASS',
    engine_position_and_planned_release: 'PASS (限定范围)',
    production_ipc_exact_history: 'BLOCKED',
    old_232s_exit_initiator: 'NOT VERIFIED',
    hdr_audio_full_tracks_longer_soak: 'NOT VERIFIED'
  },
  measured: JSON.parse(readFileSync(join(run, 'visible-result.json'), 'utf8')),
  native: JSON.parse(readFileSync(join(run, 'native-soak-result.json'), 'utf8')),
  host: JSON.parse(readFileSync(join(run, 'host-result.json'), 'utf8')),
  limits: [
    '1Hz sampling is not per-frame rendering proof',
    'representative frames do not prove HDR output or audio perception',
    'production IPC mapping remains blocked and no production database was written',
    'historical failures remain in prior evidence directories'
  ],
  files
};
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ index: rel(out), files: files.length, p1: result.p1_status }));
