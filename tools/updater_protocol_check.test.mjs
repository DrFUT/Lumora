import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createHash } from 'node:crypto';

const checker = resolve('tools/updater_protocol_check.mjs');
// Synthetic Minisign-shaped text exercises protocol linting only; the Tauri
// updater's Ed25519 verification is a separate runtime check.
const payload = Buffer.from('minimal signed installer fixture');
const sha256 = createHash('sha256').update(payload).digest('hex');
const signedText = [
  'untrusted comment: signature from test fixture',
  Buffer.alloc(64, 1).toString('base64'),
  'trusted comment: timestamp:1\tfile:Lumora_1.0.1_x64-setup.exe\tversion:1.0.1',
  Buffer.alloc(64, 2).toString('base64'),
].join('\n');
const signature = Buffer.from(signedText).toString('base64');

async function withFixture(run) {
  const dir = await mkdtemp(join(tmpdir(), 'lumora-updater-protocol-'));
  try {
    const installerPath = join(dir, 'Lumora_1.0.1_x64-setup.exe');
    const signaturePath = `${installerPath}.sig`;
    const manifestPath = join(dir, 'latest.json');
    const manifest = {
      version: '1.0.1',
      notes: 'Updater protocol fixture',
      pub_date: '2026-10-17T00:00:00Z',
      sha256,
      platforms: {
        'windows-x86_64-nsis': {
          url: 'https://updates.invalid/update/Lumora_1.0.1_x64-setup.exe',
          signature,
        },
      },
    };
    await writeFile(installerPath, payload);
    await writeFile(signaturePath, signature);
    await writeFile(manifestPath, JSON.stringify(manifest));
    await run({ dir, installerPath, signaturePath, manifestPath, manifest });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function invoke(manifestPath, installerPath, signaturePath) {
  return spawnSync(process.execPath, [checker, manifestPath, installerPath, signaturePath], {
    encoding: 'utf8',
  });
}

test('accepts a Tauri static manifest with matching signature version and installer hash', async () => {
  await withFixture(({ installerPath, signaturePath, manifestPath }) => {
    const result = invoke(manifestPath, installerPath, signaturePath);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /SHA-256 checked/);
  });
});

test('rejects a malformed SemVer, unsigned platform and version-mismatched signature', async () => {
  await withFixture(async ({ installerPath, signaturePath, manifestPath, manifest }) => {
    const invalidCases = [
      { ...manifest, version: '1.01.0' },
      { ...manifest, platforms: {} },
      {
        ...manifest,
        version: '1.0.2',
      },
    ];
    for (const invalid of invalidCases) {
      await writeFile(manifestPath, JSON.stringify(invalid));
      const result = invoke(manifestPath, installerPath, signaturePath);
      assert.notEqual(result.status, 0);
    }
  });
});

test('rejects a changed payload hash or a detached signature that differs from latest.json', async () => {
  await withFixture(async ({ installerPath, signaturePath, manifestPath, manifest }) => {
    await writeFile(manifestPath, JSON.stringify({ ...manifest, sha256: '0'.repeat(64) }));
    const badHash = invoke(manifestPath, installerPath, signaturePath);
    assert.notEqual(badHash.status, 0);
    assert.match(badHash.stderr, /sha256 mismatch/i);

    await writeFile(manifestPath, JSON.stringify(manifest));
    await writeFile(signaturePath, 'different detached signature');
    const badSignatureFile = invoke(manifestPath, installerPath, signaturePath);
    assert.notEqual(badSignatureFile.status, 0);
    assert.match(badSignatureFile.stderr, /\.sig file content differs/i);
  });
});
