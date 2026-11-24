import { access, mkdir, readdir, writeFile, copyFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function arg(name, fallback = null) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : fallback; }
function has(name) { return process.argv.includes(name); }
function fail(message) { console.error(`release build failed: ${message}`); process.exitCode = 1; }

async function findInstaller(root) {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) { const found = await findInstaller(full); if (found) return found; }
    else if (/\.exe$/i.test(entry.name) && /setup/i.test(entry.name)) return full;
  }
  return null;
}

async function main() {
  const expectedRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const actualRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  if (resolve(actualRoot) !== expectedRoot) throw new Error(`release build must run from its own Worktree (${expectedRoot})`);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (head === 'ee08599b3c391904a24406b6d81e6ec0cb70338b') throw new Error('release Worktree is still at the RC2 baseline; apply the 1.1.3 and 1.1.4 release changes first');
  const output = resolve(arg('--output', '.rc-runtime/release-1.1.4'));
  const dryRun = has('--dry-run');
  const allowDirty = has('--allow-dirty');
  const key = arg('--key') || process.env.LUMORA_UPDATER_SIGNING_KEY_PATH;
  const version = '1.1.4';
  const status = await new Promise((resolveStatus, reject) => {
    const child = spawn('git', ['status', '--porcelain'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; child.stdout.on('data', (chunk) => { stdout += chunk; }); child.on('error', reject); child.on('close', () => resolveStatus(stdout.trim()));
  });
  if (status && !allowDirty && !dryRun) throw new Error('release Worktree is dirty; commit or pass --allow-dirty explicitly');
  try {
    const existing = await readdir(output);
    if (existing.length > 0) throw new Error(`refusing to overwrite existing release output directory: ${output}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!dryRun && !key) throw new Error('set LUMORA_UPDATER_SIGNING_KEY_PATH or pass --key with the protected production key path');
  await mkdir(output, { recursive: true });
  const evidence = { version, output, dryRun, allowDirty, sourceStatus: status || 'clean', command: ['cargo', 'tauri', 'build', '--ci', '--bundles', 'nsis'] };
  if (dryRun) { await writeFile(join(output, 'build-plan.json'), `${JSON.stringify(evidence, null, 2)}\n`); process.stdout.write(`${JSON.stringify(evidence)}\n`); return; }
  const target = resolve(join(output, 'cargo-target'));
  const env = { ...process.env, CARGO_TARGET_DIR: target };
  if (key) env.TAURI_SIGNING_PRIVATE_KEY = (await readFile(resolve(key), 'utf8')).trim();
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn('cargo', ['tauri', 'build', '--ci', '--bundles', 'nsis'], { cwd: process.cwd(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; child.stdout.on('data', (chunk) => { stdout += chunk; }); child.stderr.on('data', (chunk) => { stderr += chunk; }); child.on('error', reject); child.on('close', (code) => resolveResult({ code, stdout, stderr }));
  });
  await writeFile(join(output, 'build.log'), `${result.stdout}\n${result.stderr}`);
  if (result.code !== 0) throw new Error(`cargo tauri build exited ${result.code}; see ${join(output, 'build.log')}`);
  const installer = await findInstaller(join(target, 'release', 'bundle'));
  if (!installer) throw new Error('NSIS installer was not found under the release target');
  const copied = join(output, 'Lumora_1.1.4_x64-setup.exe');
  await copyFile(installer, copied);
  const generatedSignature = `${installer}.sig`;
  try { await access(generatedSignature); await copyFile(generatedSignature, `${copied}.sig`); }
  catch { throw new Error('Tauri did not produce the signed updater artifact alongside the NSIS installer'); }
  evidence.installer = copied;
  evidence.signature = `${copied}.sig`;
  await writeFile(join(output, 'build-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(evidence)}\n`);
}

main().catch((error) => fail(error.message));
