import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,cp,rm,readdir,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chromium} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:https';
const root=resolve('.rc-runtime/release-acceptance'), results=[];
const selected=process.env.LUMORA_RELEASE_CASE;
const resultPath=join(root,selected?'release-results-focused.json':'release-results.json');
const evidence=JSON.parse(await readFile(join(root,'package-build.json'),'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const h=createHash('sha256');for(const p of evidence.sources){h.update(p);h.update(await readFile(p));}assert.equal(h.digest('hex'),evidence.sourceSha256);
for(const v of ['1.0.0','1.0.1'])assert.equal(hash(await readFile(join(root,v+'.exe'))),evidence.artifacts[v].sha256);
const dataRoot=join(process.env.APPDATA,'com.lumora.release-acceptance','Lumora');
const dbPath=join(dataRoot,'database','lumora.db');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,ms=90000){let last;for(const end=Date.now()+ms;Date.now()<end;){try{const v=await f();if(v)return v;}catch(e){last=e;}await sleep(200);}throw Error('Timeout '+(last?.stack||f));}
function q(s){return "'"+s.replaceAll("'","''")+"'";}
function ps(code){const r=spawnSync('powershell',['-NoProfile','-Command',code],{encoding:'utf8',timeout:20000,windowsHide:true});if(r.error||r.status)throw Error(r.error||r.stderr);return r.stdout.trim();}
let dir,browser,page;
const env=extra=>({...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=19226',LUMORA_TEST_NO_DIALOG:'1',...extra});
function run(file,args=[],extra,show=false){const p=spawn(file,args,{env:env(extra),windowsHide:!show,stdio:'ignore'});p.done=new Promise((r,j)=>{p.once('error',j);p.once('exit',r)});return p;}
async function exec(file,args=[],extra){let timer;try{return await Promise.race([run(file,args,extra).done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Process timeout '+file)),130000)})]);}finally{clearTimeout(timer);}}
async function stop(){await browser?.close().catch(()=>{});browser=page=null;if(!dir)return;assert.ok(dir.startsWith(root+'\\'));ps(`Get-Process | Where-Object {$_.Path -and $_.Path.StartsWith(${q(dir+'\\')},[StringComparison]::OrdinalIgnoreCase)} | Stop-Process -Force`);await sleep(500);}
async function state(){const a=[];for(let i=0;i<2;i++)try{a.push(JSON.parse(await readFile(join(dir,`launcher-state.${i}.json`),'utf8')).state);}catch{}return a.sort((a,b)=>b.generation-a.generation)[0];}
async function attach(ms=90000){await until(()=>fetch('http://127.0.0.1:19226/json/version').then(r=>r.ok),ms);browser=await chromium.connectOverCDP('http://127.0.0.1:19226');page=await until(()=>browser.contexts()[0]?.pages().find(p=>!p.url().startsWith('devtools:')));await page.waitForFunction(()=>!!window.LUMORA?.invokeSafe&&!!window.__TAURI_INTERNALS__,{timeout:60000});}
const invoke=(command,args={})=>page.evaluate(({command,args})=>window.LUMORA.invokeSafe(command,args,{timeoutMs:Infinity}),{command,args});
async function current(v){assert.equal((await invoke('updater_version')).data,v);for(const c of ['channel_list','library_list','player_config_get'])assert.equal((await invoke(c)).ok,true,c);}
async function launch(v){const p=run(join(dir,'app.exe'));await attach();assert.equal(await p.done,0);await current(v);}
async function install(v,extra={},args=[]){assert.equal(await exec(join(root,v+'.exe'),['/S',...args,`/D=${dir}`],extra),0);}
async function fresh(name){await stop();dir=join(root,'cases',name);await mkdir(join(root,'previous-cases'),{recursive:true});await rename(dir,join(root,'previous-cases',name+'-'+Date.now())).catch(e=>{if(e.code!=='ENOENT')throw e;});await mkdir(dir,{recursive:true});await install('1.0.0');await launch('1.0.0');}
function snapshot(){const db=new DatabaseSync(dbPath);try{return {library:db.prepare('SELECT name,root_path FROM library WHERE id=9292').get(),playback:db.prepare('SELECT position_sec,duration_sec FROM playback_state WHERE media_file_id=9292').get(),integrity:db.prepare('PRAGMA integrity_check').get()};}finally{db.close();}}
async function checkData(){const d=snapshot();assert.equal(d.library.name,'Release recovery library');assert.equal(d.library.root_path,'D:/Lumora-Test-Only/ReleaseMedia');assert.equal(d.playback.position_sec,321);assert.equal(d.integrity.integrity_check,'ok');assert.equal((await invoke('player_config_get')).data.player.potplayerPath,'D:\\Lumora-Test-Only\\ReleasePlayer.exe');return d;}
async function signedJob(v){const job={version:v,sha256:hash(await readFile(join(root,v+'.exe'))),signature:(await readFile(join(root,v+'.exe.sig'),'utf8')).trim()};const path=join(root,'repair-'+v+'.json');await writeFile(path,JSON.stringify(job));return path;}
async function apply(v,extra){await stop();const path=await signedJob(v);await mkdir(join(dir,'.updates'),{recursive:true});await cp(join(root,v+'.exe'),join(dir,'.updates/installer.exe'));await cp(path,join(dir,'.updates/job.json'));return run(join(dir,'app.exe'),['--lumora-apply','4294967294'],extra);}
async function finish(p,v){assert.equal(await p.done,0);await attach();await current(v);return await state();}
async function repair(v){await stop();return finish(run(join(dir,'app.exe'),['--lumora-repair',join(root,v+'.exe'),await signedJob(v)]),v);}
async function record(name,f){if(selected&&!name.includes('clean NSIS')&&!name.includes('data seed')&&!selected.split('|').some(s=>name.includes(s)))return;console.log('START '+name);const r={name,started:new Date().toISOString()};try{r.detail=await f();r.result='passed';console.log('PASS '+name+' '+JSON.stringify(r.detail));}catch(e){r.result='failed';r.error=String(e.stack||e);console.error('FAIL '+name+' '+r.error);}finally{results.push(r);await writeFile(resultPath,JSON.stringify(results,null,2));}}
async function arm(action){
 const id=Date.now(),ready=join(root,`watch-${id}.ready`),done=join(root,`watch-${id}.json`),script=join(root,`watch-${id}.ps1`);
 await writeFile(script,`$ErrorActionPreference='Stop'\n${action==='suspend'?`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class LumoraSuspend { [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr p); }'`:''}\n[IO.File]::WriteAllText(${q(ready)},'ready')\n$end=(Get-Date).AddSeconds(100)\nwhile((Get-Date) -lt $end){\n $p=Get-Process -Name app -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq ${q(join(dir,'versions/1.0.1/app.exe'))}} | Select-Object -First 1\n if($p){${action==='suspend'?`if([LumoraSuspend]::NtSuspendProcess($p.Handle) -ne 0){throw 'Suspend failed'}`:`Stop-Process -Id $p.Id -Force`}; @{pid=$p.Id;action='${action}';at=(Get-Date).ToUniversalTime().ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath ${q(done)}; exit 0}\n Start-Sleep -Milliseconds 5\n}\nthrow 'Candidate watcher timeout'\n`);
 const watcher=spawn('powershell',['-NoProfile','-File',script],{windowsHide:true,stdio:'ignore'});
 await until(()=>readFile(ready).catch(()=>null),15000);
 return {watcher,result:()=>until(async()=>JSON.parse(await readFile(done,'utf8')),20000)};
}
await mkdir(join(root,'cases'),{recursive:true});
try{
await record('Release clean NSIS installation, actual frontend/database startup and package fingerprints',async()=>{await fresh('baseline');assert.equal(hash(await readFile(join(dir,'app.exe'))),evidence.artifacts['1.0.0'].launcherSha256);assert.equal(hash(await readFile(join(dir,'versions/1.0.0/app.exe'))),evidence.artifacts['1.0.0'].appSha256);assert.equal(await readFile(join(dir,'versions/1.0.0/.complete'),'utf8'),'1.0.0');assert.equal(await readFile(join(dir,'versions/1.0.0/.sealed'),'utf8'),'1.0.0');await page.screenshot({path:join(root,'release-baseline.png')});return {profile:evidence.profile,sourceSha256:evidence.sourceSha256,state:await state(),dataRoot};});
if(results[0].result!=='passed')throw Error('Baseline failed; dependent runtime cases not executed');
await record('Release real data seed and stable appdata path',async()=>{const db=new DatabaseSync(dbPath);try{db.exec("INSERT OR IGNORE INTO source(id,kind,name,created_at,updated_at) VALUES(9292,'local','Release source',1,1); INSERT OR IGNORE INTO library(id,source_id,name,root_path,created_at,updated_at) VALUES(9292,9292,'Release recovery library','D:/Lumora-Test-Only/ReleaseMedia',1,1); INSERT OR IGNORE INTO work(id,kind,title,created_at,updated_at) VALUES(9292,'movie','Release sample',1,1); INSERT OR IGNORE INTO media_file(id,source_id,library_id,work_id,rel_path,file_name,added_at,updated_at) VALUES(9292,9292,9292,9292,'test.mp4','test.mp4',1,1); INSERT OR IGNORE INTO playback_state(media_file_id,work_id,position_sec,duration_sec,updated_at) VALUES(9292,9292,321,3600,1);");}finally{db.close();}assert.equal((await invoke('player_config_set',{potplayerPath:'D:\\Lumora-Test-Only\\ReleasePlayer.exe'})).ok,true);return await checkData();});
await record('Release unreachable update server and untrusted HTTPS safely refuse checks',async()=>{
 const offline=await invoke('updater_check');assert.equal(offline.ok,false);await current('1.0.0');
 const server=createServer({pfx:await readFile(join(root,'localhost-test.pfx')),passphrase:'lumora-local-acceptance-only'},(req,res)=>{res.end(JSON.stringify({version:'1.0.1'}));});
 await new Promise((r,j)=>{server.once('error',j);server.listen(18766,'::',r);});
 try{const tls=await invoke('updater_check');assert.equal(tls.ok,false);await current('1.0.0');return {offline,tls,oldUsable:true,scope:'Negative TLS path only; positive HTTPS/download remains unverified because Windows certificate trust was cancelled'};}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
await record('Release signed package apply, NSIS upgrade and actual health commit',async()=>{await fresh('upgrade');const old=hash(await readFile(join(dir,'versions/1.0.0/app.exe')));const s=await finish(await apply('1.0.1'),'1.0.1');assert.equal(s.previous,'1.0.0');assert.equal(hash(await readFile(join(dir,'versions/1.0.0/app.exe'))),old);assert.equal(hash(await readFile(join(dir,'versions/1.0.1/app.exe'))),evidence.artifacts['1.0.1'].appSha256);await page.screenshot({path:join(root,'release-upgraded.png')});return {state:s,data:await checkData(),scope:'Real Release launcher signed handoff + NSIS + health; network download separate'};});
await record('Release tampered candidate rejected before spawn and rollback remains usable',async()=>{await fresh('tampered');await stop();await install('1.0.1');const f=join(dir,'versions/1.0.1/service/ipc_host.ts');await writeFile(f,Buffer.concat([await readFile(f),Buffer.from('\n// isolated tamper\n')]));await launch('1.0.0');assert.ok(!(await readFile(join(dir,'launcher.log'),'utf8')).includes('spawn 1.0.1'));return {state:await state(),data:await checkData(),scope:'real resource modification, inventory rejection before process creation'};});
for(const kind of ['missing','tampered'])await record('Release full payload signed repair: '+kind,async()=>{await fresh('repair-'+kind);await stop();const f=join(dir,'versions/1.0.0/service/ipc_host.ts');if(kind==='missing')await rm(f);else await writeFile(f,'isolated corrupt resource');assert.equal(await exec(join(dir,'app.exe')),2);const s=await repair('1.0.0');assert.equal(s.active,'1.0.0');assert.ok((await readdir(join(dir,'.damaged'))).length>0);await stop();await repair('1.0.0');assert.equal((await state()).active,'1.0.0');return {state:await state(),data:await checkData(),repeatedSignedRepair:'passed',originalDamagedDirectory:'retained'};});
for(const action of ['kill','suspend'])await record(action==='kill'?'Release actual candidate killed during startup rolls back':'Release health timeout via OS suspension then automatic fallback',async()=>{
 await fresh('startup-'+action);await stop();await install('1.0.1');const monitor=await arm(action);
 try{const p=run(join(dir,'app.exe'));const injection=await monitor.result();await finish(p,'1.0.0');assert.ok((await state()).rejected.includes('1.0.1'));return {state:await state(),data:await checkData(),injection};}finally{monitor.watcher.kill();}
});
await record('Release coordinator killed during uncommitted switch; next launch recovers',async()=>{await fresh('switch-interrupt');await stop();await install('1.0.1');const p=run(join(dir,'app.exe'));await until(async()=> (await state()).pending==='1.0.1');p.kill();await p.done;await sleep(1500);await launch('1.0.0');assert.ok((await state()).rejected.includes('1.0.1'));return {state:await state(),data:await checkData()};});
for(const kind of ['disk-full','permission-denied','interrupted'])await record('Release installer failure recovery: '+kind,async()=>{await fresh(kind);const staging=join(dir,'.staging');await mkdir(staging,{recursive:true});if(kind==='permission-denied')ps(`icacls ${q(staging)} /deny ${q(process.env.USERNAME+':(OI)(CI)(W)')} | Out-Null; if($LASTEXITCODE -ne 0){throw 'ACL failed'}`);try{const p=await apply('1.0.1',kind==='permission-denied'?{}:{LUMORA_TEST_INSTALL_FAULT:kind==='disk-full'?'disk-full':'pause'});if(kind==='interrupted'){await until(()=>readFile(join(staging,'1.0.1/app.exe')).catch(()=>null));await stop();await launch('1.0.0');}else await finish(p,'1.0.0');assert.ok((await state()).rejected.includes('1.0.1'));return {state:await state(),data:await checkData(),injection:kind==='disk-full'?'controlled NSIS exit112 AFTER actual payload writes, not actual exhausted disk':kind==='permission-denied'?'real Windows write ACL denial':'real process termination while NSIS staging files exist'};}finally{if(kind==='permission-denied')ps(`icacls ${q(staging)} /remove:d ${q(process.env.USERNAME)} /T /C | Out-Null`);}});
await record('Release corrupt state safely stops, explicit selected recovery preserves data',async()=>{await fresh('state');await stop();for(let i=0;i<2;i++)await writeFile(join(dir,`launcher-state.${i}.json`),'corrupt');assert.equal(await exec(join(dir,'app.exe')),2);assert.equal(await exec(join(dir,'app.exe'),['--lumora-repair-state','1.0.0']),0);await launch('1.0.0');return {state:await state(),data:await checkData()};});
await record('Release damaged active fallback, all payloads damaged safe stop and signed repair',async()=>{
 await fresh('all-damaged');await finish(await apply('1.0.1'),'1.0.1');await stop();
 await rm(join(dir,'versions/1.0.1/app.exe'));await launch('1.0.0');assert.ok((await state()).rejected.includes('1.0.1'));
 await stop();await writeFile(join(dir,'versions/1.0.0/app.exe'),'isolated invalid PE');const launcherHash=hash(await readFile(join(dir,'app.exe')));
 assert.equal(await exec(join(dir,'app.exe')),2);assert.equal(await exec(join(dir,'app.exe')),2);
 assert.equal(hash(await readFile(join(dir,'app.exe'))),launcherHash);await repair('1.0.1');return {state:await state(),data:await checkData(),rootEntryPreserved:true,twoFailedLaunches:'bounded safe stop; signed repair resumes'};
});
await record('Release interrupted repair directory publication journal recovers on next launch',async()=>{
 await fresh('repair-journal');await finish(await apply('1.0.1'),'1.0.1');await stop();
 await mkdir(join(dir,'.damaged'),{recursive:true});await writeFile(join(dir,'payload-swap.json'),JSON.stringify({version:'1.0.1',backup:'123-456'}));
 await rename(join(dir,'versions/1.0.1'),join(dir,'.damaged/123-456'));await launch('1.0.1');
 assert.equal(await readFile(join(dir,'payload-swap.json')).catch(()=>null),null);return {state:await state(),data:await checkData(),injection:'Controlled on-disk snapshot after directory quarantine and before new directory publication; not a physical power-cut test'};
});
await record('Release NSIS /R starts through launcher before installer exits',async()=>{
 await stop();dir=join(root,'cases','installer-r-'+Date.now());await mkdir(dir,{recursive:true});await install('1.0.0',{},['/R']);await attach();await current('1.0.0');await until(async()=>!!(await readFile(join(dir,'launcher.log'),'utf8')).includes('healthy 1.0.0'));return {state:await state(),data:await checkData()};
});
await record('Release interactive NSIS Finish button launches real application',async()=>{
 await stop();dir=join(root,'cases','gui-finish-'+Date.now());await mkdir(dir,{recursive:true});
 // /UPDATE preserves existing shortcuts; establish the old installation at
 // this same root before exercising the interactive upgrade and its links.
 await install('1.0.0');
 const setup=join(dir,'acceptance-setup.exe');await cp(join(root,'1.0.1.exe'),setup);const p=run(setup,['/UPDATE',`/D=${dir}`],undefined,true);
 const path=join(root,'gui-finish-'+Date.now()+'.json');
 assert.equal(await exec('powershell',['-NoProfile','-File',resolve('tools/lumora_release_gui.ps1'),'-InstallerPid',String(p.pid),'-Evidence',path]),0);
 assert.equal(await p.done,0);await attach(20000);await current('1.0.1');await until(async()=>!!(await readFile(join(dir,'launcher.log'),'utf8')).includes('healthy 1.0.1'));
 const shortcuts=JSON.parse(ps(`$w=New-Object -ComObject WScript.Shell; $paths=@((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Lumora Release Acceptance.lnk'),(Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\\Lumora Release Acceptance.lnk')); ConvertTo-Json -InputObject @($paths | ForEach-Object {[pscustomobject]@{path=$_;target=$w.CreateShortcut($_).TargetPath}}) -Compress`));
 for(const shortcut of shortcuts){
  assert.equal(shortcut.target.toLowerCase(),join(dir,'app.exe').toLowerCase());await stop();
  const before=(await readFile(join(dir,'launcher.log'),'utf8')).split('healthy 1.0.1').length;
  assert.equal(await exec('powershell',['-NoProfile','-Command',`Start-Process -FilePath ${q(shortcut.path)} -WindowStyle Hidden`]),0);
  await attach(20000);await current('1.0.1');await until(async()=>(await readFile(join(dir,'launcher.log'),'utf8')).split('healthy 1.0.1').length>before);await checkData();
 }
 return {events:JSON.parse(await readFile(path,'utf8')),shortcutsLaunched:shortcuts,state:await state(),data:await checkData(),scope:'Actual interactive Release NSIS pages and Finish click, then actual desktop and Start Menu link launches; no direct application launch by harness'};
});
await record('Release launcher refuses invalid hash/signature/version/downgrade repair',async()=>{await fresh('security');await finish(await apply('1.0.1'),'1.0.1');await stop();const original=JSON.parse(await readFile(await signedJob('1.0.1'),'utf8'));for(const kind of ['hash','signature','version','downgrade']){const job={...original};if(kind==='hash')job.sha256='0'.repeat(64);if(kind==='signature'){const lines=Buffer.from(job.signature,'base64').toString().split('\n');const b=Buffer.from(lines[1],'base64');b[20]^=1;lines[1]=b.toString('base64');job.signature=Buffer.from(lines.join('\n')).toString('base64');}if(kind==='version')job.version='1.0.2';const v=kind==='downgrade'?'1.0.0':'1.0.1';const path=join(root,'invalid-job.json');await writeFile(path,JSON.stringify(kind==='downgrade'?JSON.parse(await readFile(await signedJob(v),'utf8')):job));assert.equal(await exec(join(dir,'app.exe'),['--lumora-repair',join(root,v+'.exe'),path]),2,kind);}await launch('1.0.1');return {cases:['hash','signature','signed-version-binding','downgrade'],data:await checkData()};});
await record('Release shortcuts through launcher, uninstall and reinstall keep real appdata',async()=>{await fresh('uninstall');await finish(await apply('1.0.1'),'1.0.1');const targets=JSON.parse(ps(`$w=New-Object -ComObject WScript.Shell; $paths=@((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Lumora Release Acceptance.lnk'),(Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\\Lumora Release Acceptance.lnk')); ConvertTo-Json -InputObject @($paths | ForEach-Object {if(Test-Path -LiteralPath $_){[pscustomobject]@{path=$_;target=$w.CreateShortcut($_).TargetPath}}}) -Compress`));assert.equal(targets.length,2);for(const t of targets)assert.equal(t.target.toLowerCase(),join(dir,'app.exe').toLowerCase());await stop();assert.equal(await exec(join(dir,'uninstall.exe'),['/S',`_?=${dir}`]),0);await until(()=>readFile(join(dir,'versions/1.0.1/app.exe')).then(()=>false,()=>true));assert.equal(snapshot().playback.position_sec,321);await install('1.0.1');await launch('1.0.1');return {targets,reinstalled:true,data:await checkData()};});
}finally{await stop().catch(console.error);}
if(results.some(r=>r.result==='failed'))process.exitCode=1;
