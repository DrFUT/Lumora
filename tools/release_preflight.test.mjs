import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = join(process.cwd(), 'tools', 'release_preflight.mjs');
const endpoint = 'https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json';

async function fixture({ version = '1.1.4', endpointValue = endpoint } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'lumora-release-preflight-'));
  await mkdir(join(root, 'src-tauri'), { recursive: true });
  await mkdir(join(root, 'stable'), { recursive: true });
  await writeFile(join(root, 'package.json'), JSON.stringify({ version }));
  await writeFile(join(root, 'src-tauri', 'Cargo.toml'), `[package]\nversion = "${version}"\n`);
  await writeFile(join(root, 'src-tauri', 'tauri.conf.json'), JSON.stringify({ version, plugins: { updater: { endpoints: [endpointValue] } } }));
  await writeFile(join(root, 'stable', 'latest.json'), JSON.stringify({ version, sha256: 'a'.repeat(64), platforms: { 'windows-x86_64-nsis': { url: `https://github.com/DrFUT/Lumora-Releases/releases/download/v${version}/Lumora_${version}_x64-setup.exe`, signature: 'sig' } } }));
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [script, '--root', root, '--channel', 'stable'], { encoding: 'utf8' });
}

test('accepts consistent 1.1.4 stable configuration', async () => {
  const root = await fixture();
  try {
    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    const evidence = JSON.parse(result.stdout);
    assert.equal(evidence.version, '1.1.4');
    assert.equal(evidence.channel, 'stable');
    assert.equal(evidence.endpoint, endpoint);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects version drift and placeholder endpoints', async () => {
  const drift = await fixture({ version: '1.1.2' });
  const placeholder = await fixture({ endpointValue: 'https://your-update-server.example.com/update/latest.json' });
  try {
    assert.notEqual(run(drift).status, 0);
    assert.notEqual(run(placeholder).status, 0);
  } finally {
    await rm(drift, { recursive: true, force: true });
    await rm(placeholder, { recursive: true, force: true });
  }
});
