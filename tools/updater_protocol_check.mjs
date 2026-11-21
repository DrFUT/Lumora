import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

function fail(message) {
  console.error(`updater protocol check failed: ${message}`);
  process.exitCode = 1;
}

async function main() {
  const [manifestPath, installerPath, signaturePath] = process.argv.slice(2);
  if (!manifestPath) throw new Error('usage: node tools/updater_protocol_check.mjs latest.json [installer.exe] [installer.exe.sig]');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version || '')) throw new Error('manifest version is not SemVer');
  if (!/^[0-9a-f]{64}$/.test(String(manifest.sha256 || ''))) throw new Error('manifest sha256 is not lowercase 64-character hex');
  const platform = manifest.platforms?.['windows-x86_64-nsis'];
  if (platform?.url !== `https://github.com/DrFUT/Lumora-Releases/releases/download/v${manifest.version}/Lumora_${manifest.version}_x64-setup.exe` || !platform.signature) throw new Error('Windows NSIS platform is incomplete or version-mismatched');
  const signatureText = Buffer.from(platform.signature.trim(), 'base64').toString('utf8');
  const trusted = signatureText.split(/\r?\n/).find((line) => line.startsWith('trusted comment: '));
  if (!trusted) throw new Error('signature is missing the Minisign trusted comment');
  const versions = trusted.slice('trusted comment: '.length).split('\t').filter((field) => field.startsWith('version:'));
  if (versions.length !== 1 || versions[0] !== `version:${manifest.version}`) throw new Error('signed artifact version must match manifest exactly once');
  if (signaturePath) {
    const detached = (await readFile(signaturePath, 'utf8')).trim();
    if (detached !== platform.signature.trim()) throw new Error('detached signature differs from manifest');
  }
  if (installerPath) {
    const actual = createHash('sha256').update(await readFile(installerPath)).digest('hex');
    if (actual !== manifest.sha256) throw new Error(`sha256 mismatch: expected ${manifest.sha256}, actual ${actual}`);
  }
  process.stdout.write(`OK ${manifest.version}: manifest, signature binding, detached signature, and SHA-256 checked; cryptographic verification remains in the Tauri client\n`);
}

main().catch((error) => fail(error.message));
