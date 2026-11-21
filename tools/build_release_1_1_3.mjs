import { access, mkdir, readdir, writeFile, copyFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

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
  const output = resolve(arg('--output', '.rc-runtime/release-1.1.3'));
  const dryRun = has('--dry-run');
  const allowDirty = has('--allow-dirty');
  const key = arg('--key');
  const version = '1.1.3';
  const status = await new Promise((resolveStatus, reject) => {
    const child = spawn('git', ['status', '--porcelain'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; child.stdout.on('data', (chunk) => { stdout += chunk; }); child.on('error', reject); child.on('close', () => resolveStatus(stdout.trim()));
  });
  if (status && !allowDirty && !dryRun) throw new Error('release Worktree is dirty; commit or pass --allow-dirty explicitly');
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
  const copied = join(output, 'Lumora_1.1.3_x64-setup.exe');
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
