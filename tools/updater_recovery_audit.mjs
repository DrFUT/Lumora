// Destructive fault injection, restricted to an explicitly isolated test product.
// This is an audit harness, NOT an updater, rollback helper, or release tool.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { chromium } from '@playwright/test';

assert.equal(process.platform, 'win32', 'Windows only');
assert.equal(process.argv[2], '--isolated-fault-injection', 'Requires explicit fault-injection flag');
const workspace = resolve(import.meta.dirname, '..');
const root = join(workspace, '.rc-runtime', 'updater-recovery-audit');
const previous = join(workspace, '.rc-runtime', 'updater-e2e');
const install = join(root, 'install');
const executable = join(install, 'app.exe');
const resources = join(install, 'service', 'ipc_host.ts');
const marker = join(root, 'injection-marker.txt');
const bundle = join(workspace, '.cargo-target', 'debug', 'bundle', 'nsis');
const oldInstaller = join(bundle, 'Lumora Updater E2E_1.0.0_x64-setup.exe');
const newInstaller = join(bundle, 'Lumora Updater E2E_1.0.1_x64-setup.exe');
const generated = join(workspace, '.cargo-target', 'debug', 'nsis', 'x64');
const makensis = join(workspace, '.cargo-target', '.tauri', 'NSIS', 'makensis.exe');
const cdp = 'http://127.0.0.1:19223';
const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=19223',
  LUMORA_DB_PATH: join(root, 'isolated.db'), LUMORA_SECRET_STORE_DIR: join(root, 'secrets') };
for (const [file, version] of [['old.json', '1.0.0'], ['new.json', '1.0.1']]) {
  const config = JSON.parse(await readFile(join(previous, file), 'utf8'));
  assert.equal(config.identifier, 'com.lumora.updater-e2e');
  assert.equal(config.productName, 'Lumora Updater E2E');
  assert.equal(config.version, version);
}
// No production key is read; modified installers are deliberately NOT signed.
// They are launched directly to audit the installation stage, not to bypass the
// real client's signature checks. The unmodified signed package is used for IPC.
const originalScript = await readFile(join(generated, 'installer.nsi'), 'utf8');
assert(originalScript.includes('!define PRODUCTNAME "Lumora Updater E2E"'));
assert(originalScript.includes('!define BUNDLEID "com.lumora.updater-e2e"'));
assert(originalScript.includes('!define VERSION "1.0.1"'));
assert(originalScript.includes('!define INSTALLMODE "currentUser"'));
await mkdir(root, { recursive: true });
function withinTest(path) {
  const rel = relative(root, resolve(path));
  assert(rel && !rel.startsWith('..') && !isAbsolute(rel), `Outside test root: ${path}`);
}
withinTest(install);
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 45000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { const result = await fn(); if (result) return result; } catch (e) { last = e; }
    await delay(200);
  }
  throw new Error(`Timeout: ${last?.message || fn.toString()}`);
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function manifest(dir = install, prefix = '') {
  const result = {};
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    assert(!entry.isSymbolicLink(), 'Reparse/symlink trees are not supported by this test');
    const name = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(result, await manifest(join(dir, entry.name), `${name}/`));
    else result[name] = hash(await readFile(join(dir, entry.name)));
  }
  return result;
}
function changes(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    .filter(file => before[file] !== after[file]);
}
const records = [];
async function record(name, fn) {
  const row = { name, started: new Date().toISOString() };
  records.push(row);
  try { row.detail = await fn(); row.testExecution = 'passed'; console.log(`${name}: ${JSON.stringify(row.detail)}`); }
  catch (e) { row.testExecution = 'failed'; row.error = String(e.stack || e); throw e; }
  finally { await writeFile(join(root, 'results.json'), JSON.stringify(records, null, 2)); }
}
function start(file, args = [], options = {}) {
  let child;
  try { child = spawn(file, args, { cwd: root, env, windowsHide: true, stdio: 'ignore', ...options }); }
  catch (error) { return { child: undefined, ended: Promise.resolve({ spawnError: error.message, code: error.code }) }; }
  const ended = new Promise(r => {
    child.once('error', e => r({ spawnError: e.message, code: e.code }));
    child.once('exit', (code, signal) => r({ code, signal }));
  });
  return { child, ended };
}
async function runInstaller(file, args = [], timeout = 90000) {
  const process = start(file, ['/S', '/UPDATE', '/NS', ...args, `/D=${install}`]);
  let timer;
  try {
    return await Promise.race([process.ended, new Promise((_, reject) => {
      timer = setTimeout(() => { process.child.kill(); reject(new Error(`Installer timed out: ${file}`)); }, timeout);
    })]);
  } finally { clearTimeout(timer); }
}
let browser, page, appProcess, server;
async function attach() {
  await until(async () => (await fetch(`${cdp}/json/version`)).ok);
  browser = await chromium.connectOverCDP(cdp);
  page = await until(() => browser.contexts()[0]?.pages().find(p => !p.url().startsWith('devtools:')));
  await page.waitForFunction(() => !!window.LUMORA?.invokeSafe && !!window.__TAURI_INTERNALS__, { timeout: 45000 });
}
async function invoke(command) {
  return page.evaluate(command => window.LUMORA.invokeSafe(command, {}, { timeoutMs: Infinity }), command);
}
async function stopApp(force = false) {
  if (!force && browser?.isConnected()) {
    await Promise.race([invoke('window_close').catch(() => {}), delay(1000)]);
  }
  if (appProcess?.child && appProcess.child.exitCode === null) appProcess.child.kill();
  if (appProcess) await appProcess.ended;
  if (browser) await browser.close().catch(() => {});
  browser = page = appProcess = undefined;
  // WebView children take a moment to release the debug socket.
  await until(async () => { try { await fetch(`${cdp}/json/version`); return false; } catch { return true; } });
}
async function smoke(expected) {
  appProcess = start(executable);
  await attach();
  const version = await invoke('updater_version');
  const channels = await invoke('channel_list');
  const library = await invoke('library_list');
  assert.equal(version.data, expected);
  assert.equal(channels.ok, true);
  assert.equal(library.ok, true);
  await stopApp();
  return { version: version.data, channelList: channels.ok, libraryList: library.ok };
}
let baseline;
async function restoreOld() {
  const result = await runInstaller(oldInstaller);
  assert.equal(result.code, 0);
  if (baseline) assert.deepEqual(changes(baseline, await manifest()), [], 'Trusted old NSIS must restore every original file');
  return { installer: result, ...(await smoke('1.0.0')) };
}
async function build(name, injection, anchor, before = false) {
  const dir = join(root, `build-${name}`);
  await mkdir(dir, { recursive: true });
  for (const file of ['utils.nsh', 'FileAssociation.nsh', 'English.nsh']) {
    await copyFile(join(generated, file), join(dir, file));
  }
  const output = join(root, `${name}.exe`);
  let script = originalScript
    .replace(/!define MAINBINARYSRCPATH "[^"\r\n]+"/, `!define MAINBINARYSRCPATH "${join(root, 'new-app.exe')}"`)
    .replace('!define OUTFILE "nsis-output.exe"', `!define OUTFILE "${output}"`);
  assert.equal(script.split(anchor).length, 2, 'Injection anchor must be unique');
  script = script.replace(anchor, before ? `${injection}\n${anchor}` : `${anchor}\n${injection}`);
  const source = join(dir, 'installer.nsi');
  await writeFile(source, script);
  const logFile = join(root, `build-${name}.log`);
  const child = spawn(makensis, ['-V2', source], { cwd: dir, windowsHide: true });
  let outputText = '';
  child.stdout.on('data', c => { outputText += c; });
  child.stderr.on('data', c => { outputText += c; });
  const code = await new Promise((r, reject) => { child.once('error', reject); child.once('exit', r); });
  await writeFile(logFile, outputText);
  assert.equal(code, 0, outputText);
  return output;
}
const writeMarker = text => `FileOpen $9 "${marker}" w\nFileWrite $9 "${text}"\nFileClose $9`;
const damageResource = 'FileOpen $9 "$INSTDIR\\app.exe" w\nFileWrite $9 "MZinjected partial main executable"\nFileClose $9\nFileOpen $9 "$INSTDIR\\service\\ipc_host.ts" w\nFileWrite $9 "injected real partial resource overwrite"\nFileClose $9';
try {
  await record('prepare-isolated-real-installations', async () => {
    // Snapshot the actual new packaged EXE, not an arbitrary current build output.
    assert.equal((await runInstaller(newInstaller)).code, 0);
    await copyFile(executable, join(root, 'new-app.exe'));
    await restoreOld();
    baseline = await manifest();
    await writeFile(join(root, 'old-files-sha256.json'), JSON.stringify(baseline, null, 2));
    return { oldSmoke: '1.0.0/channel_list/library_list passed', fileCount: Object.keys(baseline).length,
      installedBytes: (await Promise.all(Object.keys(baseline).map(f => readFile(join(install, f))))).reduce((sum, b) => sum + b.length, 0),
      oldInstallerSha256: hash(await readFile(oldInstaller)), newInstallerSha256: hash(await readFile(newInstaller)) };
  });
  let early, partial, killed, broken;
  await record('compile-real-tauri-nsis-fault-variants', async () => {
    early = await build('early-abort', `${writeMarker('entered installer before file writes')}\nSetErrorLevel 42\nAbort`, '  File "${MAINBINARYSRCPATH}"', true);
    partial = await build('partial-abort', `${damageResource}\n${writeMarker('new exe and resource written; abort next')}\nSetErrorLevel 43\nAbort`, '  File "${MAINBINARYSRCPATH}"');
    killed = await build('partial-killed', `${damageResource}\n${writeMarker('new exe and resource written; kill while sleeping')}\nSleep 60000`, '  File "${MAINBINARYSRCPATH}"');
    broken = await build('broken-new-executable', `FileOpen $9 "$INSTDIR\\app.exe" w\nFileWrite $9 "MZinjected broken new executable"\nFileClose $9\n${writeMarker('postinstall complete but new executable invalid')}`, '  ; Create uninstaller', true);
    return { variants: [early, partial, killed, broken], source: 'real generated Tauri NSIS template with real app/resources', signed: false };
  });
  await record('installer-launch-failure', async () => {
    const invalid = join(root, 'not-executable.exe');
    await writeFile(invalid, 'MZinvalid installer');
    const result = await runInstaller(invalid);
    assert(result.spawnError);
    assert.deepEqual(changes(baseline, await manifest()), []);
    return { result, oldFilesIntact: true, oldLaunch: await smoke('1.0.0'), automaticRecovery: false,
      manualAction: 'Launch old app; plugin ShellExecute behavior separately covered by native E2E' };
  });
  await record('installer-execution-failure-before-writes', async () => {
    const result = await runInstaller(early);
    assert.notEqual(result.code, 0);
    assert.deepEqual(changes(baseline, await manifest()), []);
    return { result, marker: await readFile(marker, 'utf8'), oldFilesIntact: true, oldLaunch: await smoke('1.0.0'), automaticRecovery: false };
  });
  await record('installer-aborts-after-real-partial-overwrite', async () => {
    const result = await runInstaller(partial);
    assert.notEqual(result.code, 0);
    const modifiedFiles = changes(baseline, await manifest());
    assert(modifiedFiles.includes('app.exe') && modifiedFiles.includes('service/ipc_host.ts'));
    const newExeInstalled = hash(await readFile(executable)) === hash(await readFile(join(root, 'new-app.exe')));
    appProcess = start(executable); await attach();
    const runningVersion = await invoke('updater_version');
    const channelList = await invoke('channel_list');
    assert.equal(runningVersion.data, '1.0.1'); assert.equal(channelList.ok, false);
    await stopApp();
    return { result, modifiedFiles, newExeInstalled, runningVersion, channelList, oldVersionLaunchable: false,
      automaticRecovery: false, manualRepair: await restoreOld() };
  });
  await record('installer-killed-during-real-partial-overwrite', async () => {
    await writeFile(marker, 'waiting');
    const process = start(killed, ['/S', '/UPDATE', '/NS', `/D=${install}`]);
    await until(async () => (await readFile(marker, 'utf8')).includes('kill while sleeping'));
    const midWriteChanges = changes(baseline, await manifest());
    assert(midWriteChanges.includes('app.exe') && midWriteChanges.includes('service/ipc_host.ts'));
    process.child.kill(); const result = await process.ended;
    await delay(1500);
    const modifiedFiles = changes(baseline, await manifest());
    assert.deepEqual(modifiedFiles, midWriteChanges);
    appProcess = start(executable); await attach();
    const version = await invoke('updater_version'), core = await invoke('channel_list');
    assert.equal(version.data, '1.0.1'); assert.equal(core.ok, false); await stopApp();
    return { result, modifiedFiles, version, core, automaticRecovery: false, rebootRecovery: 'No journal or independent recovery entrypoint in product',
      manualRepair: await restoreOld() };
  });
  await record('new-resource-file-write-blocked-by-real-os-lock', async () => {
    // A separate OS handle holds the late resource; main EXE is still overwritten.
    const lockScript = join(root, 'hold-file.ps1');
    await writeFile(lockScript, 'param([string]$Target,[string]$Marker)\n$f=[IO.File]::Open($Target,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)\ntry { [IO.File]::WriteAllText($Marker,"locked"); Start-Sleep -Seconds 90 } finally { $f.Dispose() }\n');
    const lockMarker = join(root, 'locked.txt'); await writeFile(lockMarker, 'waiting');
    const holder = start('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', lockScript, resources, lockMarker]);
    let result;
    try { await until(async () => (await readFile(lockMarker, 'utf8')) === 'locked'); result = await runInstaller(newInstaller); }
    finally { holder.child.kill(); await holder.ended; }
    assert.notEqual(result.code, 0);
    const modifiedFiles = changes(baseline, await manifest());
    assert(modifiedFiles.includes('app.exe'));
    assert.equal(hash(await readFile(resources)), baseline['service/ipc_host.ts']);
    return { result, modifiedFiles, blockedResourceIntact: true, automaticRecovery: false,
      manualRepair: await restoreOld(), limitation: 'Sharing violation, not physical disk full or ACL denial' };
  });
  await record('real-permission-denial-on-new-resource', async () => {
    // Restore exact original DACL in the same PowerShell process, even on error.
    withinTest(resources);
    const psFile = join(root, 'permission-fault.ps1');
    await writeFile(psFile, `param([string]$Target,[string]$Installer,[string]$InstallDir,[string]$ResultPath)\n$ErrorActionPreference='Stop'\n$acl=Get-Acl -LiteralPath $Target\n$original=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access)\ntry {\n $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User\n $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]'WriteData,AppendData,Delete',[Security.AccessControl.AccessControlType]::Deny)\n $acl.AddAccessRule($rule)\n Set-Acl -LiteralPath $Target -AclObject $acl\n $denied=$false\n try { $f=[IO.File]::Open($Target,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite); $f.Dispose() } catch [UnauthorizedAccessException] { $denied=$true }\n if (!$denied) { throw 'ACL injection did not deny actual write access' }\n $p=Start-Process -FilePath $Installer -ArgumentList @('/S','/UPDATE','/NS',('/D='+$InstallDir)) -PassThru -WindowStyle Hidden\n if (!$p.WaitForExit(90000)) { $p.Kill(); throw 'Installer timeout under ACL denial' }\n @{ actualWriteDenied=$denied; installerExit=$p.ExitCode } | ConvertTo-Json | Set-Content -LiteralPath $ResultPath\n} finally {\n $restore=Get-Acl -LiteralPath $Target\n $restore.SetSecurityDescriptorSddlForm($original,[Security.AccessControl.AccessControlSections]::Access)\n Set-Acl -LiteralPath $Target -AclObject $restore\n}\n`);
    const output = join(root, 'permission-result.json');
    const ps = start('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile, resources, newInstaller, install, output]);
    const ended = await ps.ended; assert.equal(ended.code, 0, 'See permission-result.json / PowerShell stderr');
    const result = JSON.parse((await readFile(output, 'utf8')).replace(/^\uFEFF/, ''));
    assert.equal(result.actualWriteDenied, true); assert.notEqual(result.installerExit, 0);
    const modifiedFiles = changes(baseline, await manifest());
    assert(modifiedFiles.includes('app.exe'));
    return { result, modifiedFiles, automaticRecovery: false, manualRepair: await restoreOld(), physicalDiskFullTested: false };
  });
  await record('installation-succeeds-but-new-executable-cannot-start', async () => {
    const result = await runInstaller(broken, ['/R']); assert.equal(result.code, 0);
    const launch = await start(executable).ended; assert(launch.spawnError);
    const modifiedFiles = changes(baseline, await manifest());
    return { result, launch, modifiedFiles, oldVersionLaunchable: false, automaticRecovery: false,
      manualRepair: await restoreOld() };
  });
  await record('app-crashes-during-real-tauri-download', async () => {
    const payload = await readFile(newInstaller);
    const signature = (await readFile(`${newInstaller}.sig`, 'utf8')).trim();
    let downloaded = 0;
    server = createServer(async (req, res) => {
      if (req.url === '/update/latest.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ version: '1.0.1', sha256: hash(payload), platforms: { 'windows-x86_64-nsis': { url: 'http://127.0.0.1:18765/installer.exe', signature } } }));
      } else {
        res.writeHead(200, { 'Content-Length': payload.length });
        for (let offset = 0; offset < payload.length && !res.destroyed; offset += 65536) {
          res.write(payload.subarray(offset, offset + 65536)); downloaded += 65536; await delay(100);
        }
        res.end();
      }
    });
    await new Promise((r, reject) => { server.once('error', reject); server.listen(18765, '127.0.0.1', r); });
    appProcess = start(executable); await attach();
    assert.equal((await invoke('updater_check')).data.version, '1.0.1');
    const installing = invoke('updater_install').catch(() => {});
    const progress = await until(async () => { const p = (await invoke('updater_progress')).data; return p.state === 'downloading' && p.downloaded > 0 && p; });
    await stopApp(true); await installing;
    server.closeAllConnections(); await new Promise(r => server.close(r)); server = undefined;
    assert.deepEqual(changes(baseline, await manifest()), []);
    return { progress, sentBytes: downloaded, oldFilesIntact: true, oldLaunchAfterCrash: await smoke('1.0.0'),
      automaticRecovery: false, manualAction: 'Restart old app; no installer ran. Installer-stage process death covered separately.' };
  });
  await record('unmodified-real-nsis-normal-update-and-automatic-restart', async () => {
    const result = await runInstaller(newInstaller, ['/R']); assert.equal(result.code, 0);
    // Harness does NOT launch the new app; NSIS /R must do it.
    await attach();
    const version = await invoke('updater_version'), channelList = await invoke('channel_list'), libraryList = await invoke('library_list');
    assert.equal(version.data, '1.0.1'); assert.equal(channelList.ok, true); assert.equal(libraryList.ok, true);
    await stopApp();
    return { result, version, channelList, libraryList, restartedBy: 'real NSIS /R', manualRestoreForTestCleanup: await restoreOld() };
  });
} finally {
  if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); }
  await stopApp().catch(() => {});
}
