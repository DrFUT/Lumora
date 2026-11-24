import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = join(process.cwd(), 'tools', 'public_release_audit.mjs');
const manifest = JSON.stringify({
  version: '1.1.4', notes: 'notes', pub_date: '2026-11-21T00:00:00Z', sha256: 'a'.repeat(64),
  platforms: { 'windows-x86_64-nsis': { url: 'https://github.com/DrFUT/Lumora-Releases/releases/download/v1.1.4/Lumora_1.1.4_x64-setup.exe', signature: 'sig' } },
});

async function validTree() {
  const root = await mkdtemp(join(tmpdir(), 'lumora-public-audit-'));
  await mkdir(join(root, 'stable'), { recursive: true });
  await writeFile(join(root, 'README.md'), '# Lumora Releases\n');
  await writeFile(join(root, 'stable', 'latest.json'), manifest);
  return root;
}

function run(root) { return spawnSync(process.execPath, [script, root], { encoding: 'utf8' }); }

test('accepts a manifest-only public release tree', async () => {
  const root = await validTree();
  try {
    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    const evidence = JSON.parse(result.stdout);
    assert.equal(evidence.files, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects source, private key, debug symbol, and database files', async () => {
  const cases = ['src-tauri/lib.rs', '.lumora-updater.key', 'debug/app.pdb', 'data/catalog.db'];
  for (const relative of cases) {
    const root = await validTree();
    try {
      await mkdir(join(root, relative, '..'), { recursive: true });
      await writeFile(join(root, relative), 'secret/source');
      assert.notEqual(run(root).status, 0, relative);
    } finally { await rm(root, { recursive: true, force: true }); }
  }
});
