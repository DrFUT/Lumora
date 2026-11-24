import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function fail(message) {
  console.error(`release manifest failed: ${message}`);
  process.exitCode = 1;
}

async function main() {
  const installer = arg('--installer');
  const signaturePath = arg('--signature');
  const version = arg('--version');
  const channel = arg('--channel');
  const releaseUrl = arg('--release-url');
  const output = arg('--output');
  if (!installer || !signaturePath || !version || !channel || !releaseUrl || !output) throw new Error('installer, signature, version, channel, release-url, and output are required');
  if (version !== '1.1.4' || channel !== 'stable') throw new Error('stable 1.1.4 manifest generation is the only supported release path; RC uses a separate prerelease pipeline');
  const expectedUrl = `https://github.com/DrFUT/Lumora-Releases/releases/download/v${version}/Lumora_${version}_x64-setup.exe`;
  if (releaseUrl !== expectedUrl) throw new Error('release URL must target the exact Lumora-Releases GitHub asset for this version');
  const payload = await readFile(installer);
  const signature = (await readFile(signaturePath, 'utf8')).trim();
  if (!signature) throw new Error('signature is empty');
  const trusted = Buffer.from(signature, 'base64').toString('utf8').split(/\r?\n/).find((line) => line.startsWith('trusted comment: '));
  const versions = trusted ? trusted.slice('trusted comment: '.length).split('\t').filter((field) => field.startsWith('version:')) : [];
  if (versions.length !== 1 || versions[0] !== `version:${version}`) throw new Error('signature trusted comment must bind exactly once to the manifest version');
  const manifest = {
    version,
    notes: 'Lumora 1.1.4：修复 Windows 用户级系统代理环境下的应用内更新连接；保留有限网络重试、TLS 证书验证、更新签名验证和 SHA-256 完整性校验。',
    pub_date: arg('--pub-date') || new Date().toISOString(),
    sha256: createHash('sha256').update(payload).digest('hex'),
    platforms: { 'windows-x86_64-nsis': { url: releaseUrl, signature } },
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ output, version, channel, sha256: manifest.sha256 })}\n`);
}

main().catch((error) => fail(error.message));
