import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const script = join(process.cwd(), 'tools', 'updater_protocol_check.mjs');
const payload = Buffer.from('installer bytes');
const hash = createHash('sha256').update(payload).digest('hex');
const signature = Buffer.from('untrusted comment: signature\nsignature-bytes\ntrusted comment: version:1.1.3\n').toString('base64');

async function fixture(overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-updater-protocol-'));
  const installer = join(dir, 'Lumora_1.1.3_x64-setup.exe');
  const sig = `${installer}.sig`;
const manifest = { version: '1.1.3', sha256: hash, platforms: { 'windows-x86_64-nsis': { url: 'https://github.com/DrFUT/Lumora-Releases/releases/download/v1.1.3/Lumora_1.1.3_x64-setup.exe', signature } }, ...overrides };
  await writeFile(installer, payload);
  await writeFile(sig, signature);
  const manifestPath = join(dir, 'latest.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  return { dir, installer, sig, manifestPath };
}

function run(f) { return spawnSync(process.execPath, [script, f.manifestPath, f.installer, f.sig], { encoding: 'utf8' }); }

test('accepts matching manifest, detached signature, and payload hash', async () => {
  const f = await fixture();
  try { assert.equal(run(f).status, 0); } finally { await rm(f.dir, { recursive: true, force: true }); }
});

test('rejects version binding or payload hash changes', async () => {
  const badVersion = await fixture({ version: '1.1.4' });
  const badHash = await fixture({ sha256: '0'.repeat(64) });
  try {
    assert.notEqual(run(badVersion).status, 0);
    assert.notEqual(run(badHash).status, 0);
  } finally {
    await rm(badVersion.dir, { recursive: true, force: true });
    await rm(badHash.dir, { recursive: true, force: true });
  }
});
