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
  if (version !== '1.1.3' || !['stable', 'rc'].includes(channel)) throw new Error('only Lumora 1.1.3 stable/rc manifests are accepted');
  if (!releaseUrl.startsWith('https://')) throw new Error('release URL must use HTTPS');
  const payload = await readFile(installer);
  const signature = (await readFile(signaturePath, 'utf8')).trim();
  if (!signature) throw new Error('signature is empty');
  const manifest = {
    version,
    notes: 'Lumora 1.1.3：更新播放稳定性、Jarvis 集成与应用内更新体验。',
    pub_date: arg('--pub-date') || new Date().toISOString(),
    sha256: createHash('sha256').update(payload).digest('hex'),
    platforms: { 'windows-x86_64-nsis': { url: releaseUrl, signature } },
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ output, version, channel, sha256: manifest.sha256 })}\n`);
}

main().catch((error) => fail(error.message));
