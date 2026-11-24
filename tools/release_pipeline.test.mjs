import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const signer = join(process.cwd(), 'tools', 'sign_release_1_1_4.mjs');
const manifestTool = join(process.cwd(), 'tools', 'generate_release_manifest.mjs');
const buildTool = join(process.cwd(), 'tools', 'build_release_1_1_4.mjs');

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-release-pipeline-'));
  const installer = join(dir, 'Lumora_1.1.4_x64-setup.exe');
  const key = join(dir, 'test.key');
  const manifest = join(dir, 'stable', 'latest.json');
  await writeFile(installer, 'fixture installer bytes');
  const keyResult = spawnSync('cargo', ['tauri', 'signer', 'generate', '--ci', '--write-keys', key], { encoding: 'utf8' });
  assert.equal(keyResult.status, 0, keyResult.stderr);
  return { dir, installer, key, manifest };
}

test('signs an installer with a trusted app version and generates a matching manifest', async () => {
  const f = await fixture();
  try {
    const signed = spawnSync(process.execPath, [signer, '--installer', f.installer, '--version', '1.1.4'], { encoding: 'utf8', env: { ...process.env, LUMORA_UPDATER_SIGNING_KEY_PATH: f.key } });
    assert.equal(signed.status, 0, signed.stderr);
    const signature = (await readFile(`${f.installer}.sig`, 'utf8')).trim();
    const decoded = Buffer.from(signature, 'base64').toString('utf8');
    assert.match(decoded, /trusted comment: .*version:1\.1\.4/);
    const generated = spawnSync(process.execPath, [manifestTool, '--installer', f.installer, '--signature', `${f.installer}.sig`, '--version', '1.1.4', '--channel', 'stable', '--release-url', 'https://github.com/DrFUT/Lumora-Releases/releases/download/v1.1.4/Lumora_1.1.4_x64-setup.exe', '--output', f.manifest], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);
    const value = JSON.parse(await readFile(f.manifest, 'utf8'));
    assert.equal(value.version, '1.1.4');
    assert.equal(value.sha256, createHash('sha256').update('fixture installer bytes').digest('hex'));
    assert.equal(value.platforms['windows-x86_64-nsis'].signature, signature);
  } finally { await rm(f.dir, { recursive: true, force: true }); }
});

test('refuses a missing signing key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-release-key-'));
  const installer = join(dir, 'a.exe');
  await writeFile(installer, 'bytes');
  try {
    const result = spawnSync(process.execPath, [signer, '--installer', installer, '--key', join(dir, 'missing.key'), '--version', '1.1.4'], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('dry-run build wrapper records the release command without producing an installer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-release-build-'));
  try {
    const result = spawnSync(process.execPath, [buildTool, '--output', dir, '--dry-run'], { cwd: process.cwd(), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /1\.1\.4/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('refuses to overwrite an existing release output directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-release-existing-'));
  await writeFile(join(dir, 'existing.txt'), 'keep');
  try {
    const result = spawnSync(process.execPath, [buildTool, '--output', dir, '--allow-dirty'], { cwd: process.cwd(), encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /refusing to overwrite/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
