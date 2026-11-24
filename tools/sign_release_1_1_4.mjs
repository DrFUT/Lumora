import { access, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function fail(message) {
  console.error(`release signing failed: ${message}`);
  process.exitCode = 1;
}

async function main() {
  const installer = arg('--installer');
  const key = arg('--key') || process.env.LUMORA_UPDATER_SIGNING_KEY_PATH;
  const version = arg('--version');
  if (!installer || !key || !version) throw new Error('usage: set LUMORA_UPDATER_SIGNING_KEY_PATH or pass --key; node tools/sign_release_1_1_4.mjs --installer <path> --version 1.1.4');
  if (version !== '1.1.4') throw new Error(`refusing to sign unexpected version ${version}`);
  await access(installer);
  await access(key);
  const result = await new Promise((resolve, reject) => {
    const child = spawn('cargo', ['tauri', 'signer', 'sign', '--private-key-path', key, '--app-version', version, installer], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
  });
  if (result.code !== 0) throw new Error(result.stderr.trim() || `cargo tauri signer exited ${result.code}`);
  const signaturePath = `${installer}.sig`;
  await access(signaturePath);
  const signature = (await readFile(signaturePath, 'utf8')).trim();
  if (!signature) throw new Error('signer produced an empty signature');
  if (!Buffer.from(signature, 'base64').toString('utf8').includes(`version:${version}`)) throw new Error('signature does not contain the requested trusted version');
  process.stdout.write(`${JSON.stringify({ installer, signaturePath, version })}\n`);
}

main().catch((error) => fail(error.message));
