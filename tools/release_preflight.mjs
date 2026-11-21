import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const EXPECTED_VERSION = '1.1.3';
const CHANNELS = {
  stable: 'https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json',
  rc: 'https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/rc/latest.json',
};

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function fail(message) {
  console.error(`release preflight failed: ${message}`);
  process.exitCode = 1;
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function main() {
  const root = resolve(arg('--root', process.cwd()));
  const channel = arg('--channel', 'stable');
  if (!CHANNELS[channel]) throw new Error(`unsupported channel: ${channel}`);
  const packageJson = await readJson(join(root, 'package.json'));
  const tauri = await readJson(join(root, 'src-tauri', 'tauri.conf.json'));
  const cargo = await readFile(join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
  let manifest;
  try { manifest = await readJson(join(root, channel, 'latest.json')); }
  catch { manifest = await readJson(join(root, 'release', 'public-repo', channel, 'latest.json')); }
  const versions = {
    package: packageJson.version,
    tauri: tauri.version,
    cargo: cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1],
    manifest: manifest.version,
  };
  const expectedEndpoint = CHANNELS[channel];
  const endpoint = tauri.plugins?.updater?.endpoints?.[0];
  const errors = [];
  for (const [name, version] of Object.entries(versions)) {
    if (version !== EXPECTED_VERSION) errors.push(`${name} version is ${version ?? 'missing'}, expected ${EXPECTED_VERSION}`);
  }
  if (endpoint !== expectedEndpoint) errors.push(`updater endpoint is ${endpoint ?? 'missing'}, expected ${expectedEndpoint}`);
  if (!/^[0-9a-f]{64}$/.test(String(manifest.sha256 || '').toLowerCase())) errors.push('manifest sha256 must be 64 lowercase hexadecimal characters');
  const platform = manifest.platforms?.['windows-x86_64-nsis'];
  if (platform?.url !== `https://github.com/DrFUT/Lumora-Releases/releases/download/v${manifest.version}/Lumora_${manifest.version}_x64-setup.exe` || !platform?.signature) errors.push('manifest Windows NSIS platform must target the exact Lumora-Releases asset for its version');
  if (errors.length) {
    for (const error of errors) console.error(`release preflight failed: ${error}`);
    process.exitCode = 1;
    return;
  }
  let head = null;
  let gitStatus = null;
  try {
    head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    gitStatus = execFileSync('git', ['status', '--short', '--branch'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    // Fixture roots used by unit tests do not need to be Git repositories.
  }
  process.stdout.write(`${JSON.stringify({ version: EXPECTED_VERSION, channel, endpoint, versions, head, gitStatus })}\n`);
}

main().catch((error) => { fail(error.message); });
