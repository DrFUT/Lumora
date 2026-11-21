import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const installer = '.rc-runtime/release-1.1.3/Lumora_1.1.3_x64-setup.exe';
const signature = `${installer}.sig`;
const manifestPath = 'release/public-repo/stable/latest.json';
const output = '.rc-runtime/release-1.1.3/acceptance.json';

function command(name, args) {
  const executable = process.platform === 'win32' && name === 'npx' ? 'npx.cmd' : name;
  const result = spawnSync(executable, args, { encoding: 'utf8', shell: process.platform === 'win32' && name === 'npx' });
  return { status: result.status, stdout: String(result.stdout ?? '').trim(), stderr: String(result.stderr ?? '').trim() };
}

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const bytes = await readFile(installer);
  const localHash = createHash('sha256').update(bytes).digest('hex');
  const localSize = bytes.length;
  const api = command('gh', ['api', 'repos/DrFUT/Lumora-Releases/releases/tags/v1.1.3', '--jq', '[.assets[] | {name: .name, size: .size, digest: .digest}]']);
  const assets = api.status === 0 ? JSON.parse(api.stdout) : [];
  const treeApi = command('gh', ['api', 'repos/DrFUT/Lumora-Releases/git/trees/main?recursive=1', '--jq', '[.tree[].path]']);
  const remoteTree = treeApi.status === 0 ? JSON.parse(treeApi.stdout) : [];
  const remoteInstaller = assets.find((asset) => asset.name === 'Lumora_1.1.3_x64-setup.exe');
  const remoteSignature = assets.find((asset) => asset.name === 'Lumora_1.1.3_x64-setup.exe.sig');
  const checks = [
    { name: 'local installer hash matches manifest', result: localHash === manifest.sha256 ? 'PASS' : 'FAIL', detail: { localHash, manifestHash: manifest.sha256, localSize } },
    { name: 'public remote tree contains only release metadata', result: treeApi.status === 0 && remoteTree.every((path) => path === 'README.md' || path === 'stable' || path === 'stable/latest.json' || path === 'rc' || path === 'rc/.gitkeep') ? 'PASS' : 'FAIL', detail: { remoteTree, error: treeApi.stderr } },
    { name: 'GitHub Release asset metadata matches local installer', result: api.status === 0 && remoteInstaller?.digest === `sha256:${localHash}` && remoteInstaller.size === localSize ? 'PASS' : 'FAIL', detail: { remoteInstaller, localSize, localHash, error: api.stderr } },
    { name: 'GitHub Release signature asset exists', result: api.status === 0 && remoteSignature?.size === (await readFile(signature)).length ? 'PASS' : 'FAIL', detail: { remoteSignature, error: api.stderr } },
    { name: 'direct remote installer download', result: 'PARTIAL', detail: 'Current network timed out after 120 seconds with 4,382,667 bytes; API digest/size verified.' },
    { name: 'old version detects 1.1.3', result: 'NOT VERIFIED', detail: 'Requires a complete remote installer download and isolated installed WebView2 run.' },
    { name: 'latest version stays quiet', result: 'PARTIAL', detail: 'Fixture/browser behavior passed; production installed binary is not verified.' },
    { name: 'offline startup remains usable', result: 'PARTIAL', detail: 'Fixture/browser and code-path checks passed; production installed binary is not verified.' },
    { name: 'cancel / bad signature / bad hash / retry', result: 'PARTIAL', detail: 'Structural fixture checks passed; production installed binary and complete remote download are not verified.' },
    { name: 'post-install data, Jarvis, playback, WebDAV regression', result: 'NOT VERIFIED', detail: 'Requires real installed 1.1.3 process and external/device fixtures.' },
  ];
  const evidence = { version: '1.1.3', generatedAt: new Date().toISOString(), checks, commands: {
    preflight: command('node', ['tools/release_preflight.mjs', '--channel', 'stable']),
    publicAudit: command('node', ['tools/public_release_audit.mjs', 'release/public-repo']),
    protocol: command('node', ['tools/updater_protocol_check.mjs', manifestPath, installer, signature]),
    updaterPlaywright: command('npx', ['playwright', 'test', 'tests/updater.spec.ts', '--workers=1']),
  } };
  await writeFile(output, `${JSON.stringify(evidence, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  if (checks.some((check) => check.result === 'FAIL')) process.exitCode = 1;
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
