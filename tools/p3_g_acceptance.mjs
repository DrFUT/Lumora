// Real AList/OpenList -> production Lumora GUI -> P1 -> main SQLite acceptance.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';
import {spawn,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,readdirSync,statSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createRealService,readDavSecret} from './p3_g_environment.mjs';
import {ownedProcessSnapshot} from './p3_process_ownership.mjs';
import {openDb} from '../repository/db.ts';
import {insertSource,insertLibrary} from '../repository/library.ts';
import {insertWork} from '../repository/work.ts';
import {insertMediaFile} from '../repository/media_file.ts';
import {saveCredentialAtRef} from '../service/source_secret_store.ts';
import {handle} from '../service/ipc_host.ts';
const root=resolve('.rc-runtime/p3-g');mkdirSync(root,{recursive:true});const folder=mkdtempSync(join(root,'acceptance-'));
const results=[],services=[],save=()=>writeFileSync(join(folder,'result.json'),JSON.stringify({folder,results,services},null,2));
function check(name,ok,detail={}){results.push({name,status:ok?'PASS':'FAIL',...detail});save();assert.ok(ok,name);}
async function until(fn,label,timeout=40000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const v=await fn();if(v)return v;}catch(e){last=e.message;}await delay(150);}throw Error('Timed out: '+label+(last?' ('+last+')':''));}
const config=JSON.parse(readFileSync('player-p1/evidence/local/webdav-acceptance-config.json','utf8')),secret=readDavSecret();
const exe=resolve(process.env.LUMORA_P3_APP_EXE||'src-tauri/target/debug/app.exe');
writeFileSync(join(folder,'binary.json'),JSON.stringify({exe,sha256:createHash('sha256').update(readFileSync(exe)).digest('hex')},null,2));
const kinds=process.argv.includes('--alist')?['alist']:process.argv.includes('--openlist')?['openlist']:['alist','openlist'];
for(const kind of kinds){
 let service,proxy,browser,app,page;const run=join(folder,kind);mkdirSync(run,{recursive:true});
 const dbPath=join(run,'library.db'),appData=join(run,'appdata'),store=join(run,'secrets');
 process.env.LUMORA_DB_PATH=dbPath;process.env.LUMORA_SECRET_STORE_DIR=store;
 let known,mode='normal';const transfers=[],active=new Map();
 const inspect=(fn,write=false)=>{const db=new DatabaseSync(dbPath,{readOnly:!write,timeout:5000});try{return fn(db);}finally{db.close();}};
 const count=()=>inspect(db=>db.prepare('SELECT count(*) n FROM play_history').get().n);
 function processes(){const p=spawnSync('powershell',['-NoProfile','-Command',"Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{Name='CreationDate';Expression={$_.CreationDate.ToUniversalTime().ToString('o')}} | ConvertTo-Json -Depth 3 -Compress"],{encoding:'utf8',windowsHide:true});assert.equal(p.status,0);return ownedProcessSnapshot(known,[].concat(JSON.parse(p.stdout)||[]));}
 function actor(){const base=join(appData,'Lumora/config/player-sessions');const dirs=readdirSync(base).map(d=>join(base,d)).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs);const log=readFileSync(join(dirs[0],'host.log'),'utf8');const helper=Number(/interactive helper spawned pid=(\d+)/.exec(log)?.[1]),bridge=Number(/interactive bridge spawned pid=(\d+)/.exec(log)?.[1]);const list=processes();const p=list.find(p=>p.ProcessId===helper);assert.ok(p);return {pid:p.ParentProcessId,helper,bridge,run:dirs[0]};}
 function native(pid,name,close=false){const out=spawnSync('powershell',['-NoProfile','-WindowStyle','Hidden','-File',resolve('tools/p3_capture_window.ps1'),'-TargetProcessId',String(pid),...(close?['-Close']:['-OutputPath',join(run,name+'.png')])],{encoding:'utf8',windowsHide:true});assert.equal(out.status,0,out.stderr);}
 const invoke=(cmd,args={})=>page.evaluate(({cmd,args})=>window.LUMORA.invokeSafe(cmd,args,{timeoutMs:60000}),{cmd,args});
 const state=async()=>{const r=await invoke('playback_status');assert.ok(r.ok);return r.data;};
 const business=(action,arg)=>page.evaluate(({action,arg})=>window.LumoraPlayback[action](arg),{action,arg});
 let firstFile,work,secondWork,secondFile,badFile,missingFile,networkFile;
 const open=async(file=firstFile,w=work)=>{const r=await business('openMedia',{workId:`movie:${w}`,mediaFileId:file});return r.playback;};
 const fault=next=>{mode=next;if(next==='read-failure')return;for(const [c,row] of active){row.interruptedBy=next;c.abort();}};
 async function startApp(){
  const port=19484;
  app=spawn(exe,[],{cwd:dirname(exe),windowsHide:true,env:{...process.env,LUMORA_DB_PATH:dbPath,LUMORA_APP_DATA_DIR:appData,LUMORA_SECRET_STORE_DIR:store,PYTHONIOENCODING:'utf-8',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`},stdio:'ignore'});
  known=new Map([[app.pid,null]]);writeFileSync(join(run,'app-starts.ndjson'),JSON.stringify({pid:app.pid,at:new Date().toISOString()})+'\n',{flag:'a'});
  await until(async()=>(await fetch(`http://127.0.0.1:${port}/json/version`)).ok,'main WebView');
  browser=await chromium.connectOverCDP(`http://127.0.0.1:${port}`);page=await until(()=>browser.contexts()[0]?.pages().find(p=>!p.url().startsWith('devtools:')),'page');
  await page.waitForFunction(()=>!!window.LumoraPlayback&&!!window.LUMORA?.invokeSafe,{timeout:30000});processes();
 }
 async function closeMain(){
  processes();await invoke('window_close').catch(()=>{});await until(()=>app.exitCode!==null,'main exit');
  const exited=Date.now(),timeline=[];let remaining=processes();timeline.push({elapsedMs:Date.now()-exited,processes:remaining});
  // Tauri's WebView2 browser host can outlive its native window briefly. Engine,
  // bridge and gateway must already be gone; observe the browser's actual exit.
  assert.ok(remaining.every(p=>p.Name==='msedgewebview2.exe'),'native playback processes must exit with main');
  if(remaining.length)await until(()=>{remaining=processes();timeline.push({elapsedMs:Date.now()-exited,processes:remaining});return remaining.length===0;},'native WebView2 cleanup',5000);
  writeFileSync(join(run,'shutdown-timelines.ndjson'),JSON.stringify({mainPid:app.pid,timeline})+'\n',{flag:'a'});
  check(kind+': main shutdown releases owned processes',remaining.length===0,{remaining,cleanupMs:Date.now()-exited});await browser.close().catch(()=>{});browser=null;
 }
 function decodeEvent(row){const [schemaVersion,event_id,session_id,sequence,occurred_at,c,type,p]=JSON.parse(row.canonical_json),[work_id,work_kind,media_file_id,episode_id]=JSON.parse(c);return {schemaVersion,event_id,session_id,sequence,occurred_at,context:{work_id,work_kind,media_file_id,episode_id},type,payload:Object.fromEntries(p)};}
 const eventFor=session=>inspect(db=>decodeEvent(db.prepare('SELECT canonical_json FROM lumora_player_event WHERE session_id=? ORDER BY sequence DESC LIMIT 1').get(session)));
 try{
  service=await createRealService(run,kind);services.push(service.summary());save();
  const username=kind==='openlist'?'lumora-p3-g-test':secret.username;
  const auth='Basic '+Buffer.from(username+':'+secret.password).toString('base64');
  const mediaPath=kind==='openlist'?config.media_path.replace(/^[^/]+/,'P3-Remote'):config.media_path;
  const parent=mediaPath.slice(0,mediaPath.lastIndexOf('/')+1),filename=decodeURIComponent(mediaPath.slice(mediaPath.lastIndexOf('/')+1));
  const unauth=await fetch(service.origin+'/dav/',{method:'PROPFIND',headers:{Depth:'1'}});check(kind+': unauthenticated DAV is rejected',unauth.status===401);await unauth.body?.cancel();
  const discovery=await until(async()=>{const r=await fetch(service.origin+'/dav/'+parent,{method:'PROPFIND',headers:{Depth:'1',Authorization:auth},signal:AbortSignal.timeout(15000)});const xml=await r.text();const paths=[...xml.matchAll(/<(?:\w+:)?href[^>]*>([^<]+)</g)].map(m=>decodeURIComponent(new URL(m[1].replaceAll('&amp;','&'),service.origin).pathname));return r.status===207&&paths.some(p=>p==='/dav/'+decodeURIComponent(mediaPath))?{status:r.status,xml}:null;},'real directory discovery');
  writeFileSync(join(run,'discovery.xml'),discovery.xml);check(kind+': real authenticated discovery finds cloud media',discovery.status===207);
  const probe=await fetch(service.origin+'/dav/'+mediaPath,{headers:{Authorization:auth,Range:'bytes=0-65535'},signal:AbortSignal.timeout(30000)});check(kind+': actual cloud media Range is 206',probe.status===206&&probe.headers.get('content-range')==='bytes 0-65535/2592204942',{contentRange:probe.headers.get('content-range')});await probe.body?.cancel();
  const wrongAuth=await fetch(service.origin+'/dav/',{method:'PROPFIND',headers:{Depth:'0',Authorization:'Basic '+Buffer.from(username+':'+randomUUID()).toString('base64')}});check(kind+': invalid credentials receive real service 401',wrongAuth.status===401);await wrongAuth.body?.cancel();
  const notFound=await fetch(service.origin+'/dav/'+parent+'lumora-p3-g-absent-'+randomUUID()+'.mp4',{headers:{Authorization:auth,Range:'bytes=0-1023'}});check(kind+': absent remote resource receives real service 404',notFound.status===404);await notFound.body?.cancel();
  proxy=createServer(async(req,res)=>{
   const c=new AbortController();res.once('close',()=>c.abort());const row={method:req.method,range:req.headers.range||null,mode,bytes:0};active.set(c,row);transfers.push(row);
   try{
    if(mode==='drop'){row.fault='connection_reset';res.destroy();return;}
    if(mode==='stall'){await new Promise(r=>c.signal.addEventListener('abort',r,{once:true}));return;}
    const r=await fetch(service.origin+req.url,{method:req.method,headers:{...(req.headers.authorization?{Authorization:req.headers.authorization}:{}),...(req.headers.range?{Range:req.headers.range}:{})},redirect:'manual',signal:c.signal});row.upstreamStatus=r.status;
    const headers={};for(const k of ['content-type','content-length','content-range','accept-ranges']){const v=r.headers.get(k);if(v)headers[k]=v;}res.writeHead(r.status,headers);
    if(!r.body){res.end();return;}const stream=Readable.fromWeb(r.body);stream.on('data',data=>{row.bytes+=data.length;if(mode==='read-failure'&&row.bytes>65536){row.fault='incomplete_real_upstream_read';res.destroy();c.abort();}});await pipeline(stream,res);
   }catch{row.aborted=true;if(!res.destroyed)res.destroy();}finally{active.delete(c);}
  });await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
  const db=openDb({path:dbPath});
  const validRef='lumora:p3-g:'+randomUUID(),badRef='lumora:p3-g:'+randomUUID();saveCredentialAtRef(validRef,username,secret.password);saveCredentialAtRef(badRef,username,randomUUID());
  function source(baseUrl,ref){return insertSource(db,{kind:'webdav',name:kind+' actual service',secret_ref:ref,config:JSON.stringify({baseUrl,timeoutMs:15000})});}
  function file(sourceId,w,rel=filename){const lib=insertLibrary(db,{source_id:sourceId,name:kind+' real cloud',root_path:decodeURIComponent(parent)});return insertMediaFile(db,{source_id:sourceId,library_id:lib,work_id:w,rel_path:rel,file_name:rel,is_primary:true});}
  work=insertWork(db,{kind:'movie',title:'魔方小姐 · '+kind+' 真实服务验收',year:2026});secondWork=insertWork(db,{kind:'movie',title:'流浪地球2 · P3-G 会话切换',year:2023});
  const directSource=source(service.origin+'/dav',validRef);firstFile=file(directSource,work);
  const sample=JSON.parse(readFileSync('player-p1/evidence/local/local-capabilities-20261025T064725/result.json','utf8')).samples.find(s=>s.sample==='hdr-multi-track').path;
  const localSource=insertSource(db,{kind:'local',name:'P3-G second actual film'}),localLibrary=insertLibrary(db,{source_id:localSource,name:'P3-G local second film',root_path:dirname(sample)});
  secondFile=insertMediaFile(db,{source_id:localSource,library_id:localLibrary,work_id:secondWork,rel_path:basename(sample),file_name:basename(sample),is_primary:true});
  badFile=file(source(service.origin+'/dav',badRef),work);missingFile=file(directSource,work,'lumora-p3-g-missing-'+randomUUID()+'.mp4');networkFile=file(source(`http://127.0.0.1:${proxy.address().port}/dav`,validRef),work);db.close();
  await startApp();
  if(!process.argv.includes('--lifecycle-only')){
  const configPath=join(appData,'Lumora/config/player.json');
  const before=count();writeFileSync(configPath,JSON.stringify({lumoraPlayerPath:join(run,'missing-player.exe')}));const badStart=await invoke('play_launch',{workId:`movie:${work}`,mediaFileId:firstFile});writeFileSync(configPath,'{}');check(kind+': Player launch failure creates no history',!badStart.ok&&count()===before);
  for(const [name,file] of [['wrong authentication',badFile],['missing remote file',missingFile]]){const n=count();const r=await invoke('play_launch',{workId:`movie:${work}`,mediaFileId:file});check(kind+': '+name+' fails without history',!r.ok&&count()===n,{error:r.error?.code});}
  await page.evaluate(id=>openDetail(id),`movie:${work}`);const button=page.locator(`[data-detail-panel] [data-play="movie:${work}"]`).first();await button.waitFor({state:'visible'});await button.click();
  const first=await until(async()=>{const s=await state();return s.state==='playing'&&s.history_saved&&s.engine?.position_sec>0?s:null;},'detail playback');
  const startedAt=Date.now();await delay(15000);const middle=await state();await delay(15000);const later=await state();
  check(kind+': detail UI real video plays continuously for 30 seconds',later.state==='playing'&&middle.engine.position_sec>first.engine.position_sec+10&&later.engine.position_sec>middle.engine.position_sec+10,{elapsedMs:Date.now()-startedAt,positions:[first.engine.position_sec,middle.engine.position_sec,later.engine.position_sec],video:later.engine.video_params});
  const owned=actor();native(owned.pid,'real-cloud-frame');await page.screenshot({path:join(run,'main-playing.png')});
  await business('pause');const paused=(await state()).engine.position_sec;await delay(1000);assert.ok(Math.abs((await state()).engine.position_sec-paused)<0.3);await business('play');await until(async()=>(await state()).engine.position_sec>paused+0.5,'resume');
  for(const fraction of [.13,.51,.89]){const target=later.engine.duration_sec*fraction;await business('seek',target);await until(async()=>Math.abs((await state()).engine.position_sec-target)<3,'seek '+fraction);}
  await business('pause');const precise=await state();const rows=inspect(db=>({h:db.prepare('SELECT * FROM play_history WHERE media_file_id=?').all(firstFile),s:db.prepare('SELECT * FROM playback_state WHERE media_file_id=?').get(firstFile),session:db.prepare('SELECT * FROM lumora_player_session WHERE session_id=?').get(first.session_id)}));
  check(kind+': controls and exact main database identity time progress',rows.h.length===1&&rows.h[0].work_id===work&&rows.h[0].media_file_id===firstFile&&rows.h[0].started_at===rows.session.started_at&&Math.abs(rows.s.position_sec-precise.engine.position_sec)<2&&rows.s.position_sec>later.engine.duration_sec*.88,{rows,position:precise.engine.position_sec});
  const stale=eventFor(first.session_id);await business('stop');await until(async()=>(await state()).state==='stopped','stop');check(kind+': stop keeps single history',count()===1);
  const actualStart=inspect(db=>decodeEvent(db.prepare("SELECT canonical_json FROM lumora_player_event WHERE session_id=? AND canonical_json LIKE '%\"started\"%' LIMIT 1").get(first.session_id)));
  const dup=handle({cmd:'player_event',args:{event:actualStart}},{dbPath});check(kind+': actual started event duplicate has one durable receipt',dup.ok&&dup.data.status==='duplicate'&&inspect(db=>db.prepare('SELECT count(*) n FROM lumora_player_event WHERE event_id=?').get(actualStart.event_id).n)===1&&count()===1);
  const second=await open(secondFile,secondWork);const beforeState=inspect(db=>db.prepare('SELECT * FROM playback_state WHERE media_file_id=?').get(secondFile));
  const latest=eventFor(second.session_id),gap={...latest,event_id:randomUUID(),sequence:latest.sequence+100,type:'progress',payload:{position_sec:99999,duration_sec:100000}};
  const late={...stale,event_id:randomUUID(),sequence:stale.sequence+1,type:'progress',payload:{position_sec:99999,duration_sec:100000}};
  const badOrder=handle({cmd:'player_event',args:{event:gap}},{dbPath}),badOld=handle({cmd:'player_event',args:{event:late}},{dbPath});
  const current=await state();check(kind+': out of order and delayed old-session events cannot pollute new media',!badOrder.ok&&!badOld.ok&&current.session_id===second.session_id&&current.context.work_id===secondWork&&inspect(db=>db.prepare('SELECT position_sec FROM playback_state WHERE media_file_id=?').get(secondFile).position_sec)<1000,{beforeState,errors:[badOrder.error?.code,badOld.error?.code]});
  const normal=actor();native(normal.pid,'',true);const normallyClosed=await until(async()=>{const s=await state();return ['stopped','error'].includes(s.state)?s:null;},'Player normal close');check(kind+': Player window closes gracefully without duplicate history',normallyClosed.state==='stopped'&&count()===2,{state:normallyClosed.state});
  await open();const killed=actor();process.kill(killed.pid);const lost=await until(async()=>{const s=await state();return s.state==='error'?s:null;},'Player crash');check(kind+': Player abnormal exit preserves one started history and reports error',lost.error?.code==='PLAYER_DISCONNECTED'&&count()===3,{state:lost});
  await service.stop();const n=count(),offline=await invoke('play_launch',{workId:`movie:${work}`,mediaFileId:firstFile});check(kind+': stopped real service fails without new history',!offline.ok&&count()===n);
  await service.start();const resumed=await open();check(kind+': service restart opens fresh session',resumed.session_id!==lost.session_id&&resumed.state==='playing');
  await service.stop();await business('seek',1000).catch(()=>{});const stoppedMid=await until(async()=>{const s=await state();return s.state==='error'?s:null;},'service stopped while playing',45000);check(kind+': real service stops mid-playback without false ended or duplicate history',stoppedMid.state==='error'&&count()===n+1,{state:stoppedMid});
  await service.start();const restored=await open();check(kind+': second service restoration plays again',restored.state==='playing'&&restored.session_id!==resumed.session_id);
  const network=await open(networkFile);fault('drop');await business('seek',2000).catch(()=>{});const drop=await until(async()=>{const s=await state();return s.state==='error'?s:null;},'test network connection interrupted',45000);check(kind+': test connection network loss is error with existing history',drop.state==='error'&&transfers.some(t=>t.fault==='connection_reset'||(t.interruptedBy==='drop'&&t.aborted)),{state:drop});
  fault('normal');const networkRestored=await open(networkFile);check(kind+': network restoration reopens in fresh session',networkRestored.state==='playing'&&networkRestored.session_id!==network.session_id);
  fault('read-failure');await business('seek',3000).catch(()=>{});await until(async()=>(await state()).state==='error','partial remote read failure',45000);check(kind+': incomplete real remote read reports error',transfers.some(t=>t.fault==='incomplete_real_upstream_read'));
  fault('normal');await open();
  const failingSession=(await state()).session_id,prior=count();
  inspect(db=>db.exec(`CREATE TRIGGER p3_g_fail_progress BEFORE INSERT ON lumora_player_event WHEN NEW.canonical_json LIKE '%"progress"%' BEGIN SELECT RAISE(ABORT,'P3_G_INJECTED_PROGRESS_WRITE_FAILURE'); END;`),true);
  const writeFailure=await until(async()=>{const s=await state();return s.state==='error'?s:null;},'progress database failure');
  inspect(db=>db.exec('DROP TRIGGER p3_g_fail_progress'),true);
  check(kind+': progress transaction failure is explicit without duplicate history',writeFailure.error?.code==='HISTORY_WRITE_FAILED'&&count()===prior,{session:failingSession,error:writeFailure.error});
  const dbRecovered=await open();check(kind+': database recovery permits explicit new session',dbRecovered.session_id!==failingSession&&dbRecovered.state==='playing');
  const rapid=await page.evaluate(async ({work,firstFile,secondWork,secondFile})=>Promise.allSettled([window.LumoraPlayback.openMedia({workId:`movie:${work}`,mediaFileId:firstFile}),window.LumoraPlayback.openMedia({workId:`movie:${secondWork}`,mediaFileId:secondFile})]).then(x=>x.map(i=>i.status)),{work,firstFile,secondWork,secondFile});
  const switched=await state();check(kind+': rapid different-film opens retain latest accepted media',switched.context.work_id===secondWork&&switched.context.media_file_id===secondFile&&switched.state==='playing',{rapid});
  const previousPlayer=actor().pid;fault('stall');const startupCount=count();const pending=invoke('play_launch',{workId:`movie:${work}`,mediaFileId:networkFile});const opening=await until(()=>{const a=actor();return a.pid!==previousPlayer?a:null;},'Player spawning during stalled open');process.kill(opening.pid);const earlyExit=await pending;check(kind+': Player exits during startup without new history',!earlyExit.ok&&count()===startupCount);
  }
  fault('normal');await open();await closeMain();
  for(let i=0;i<2;i++){await startApp();await open(i%2?secondFile:firstFile,i%2?secondWork:work);await closeMain();}
  await startApp();fault('stall');const mainOpening=invoke('play_launch',{workId:`movie:${work}`,mediaFileId:networkFile}).catch(()=>{});await delay(200);await closeMain();await mainOpening;fault('normal');
  const audit=inspect(db=>({integrity:db.prepare('PRAGMA integrity_check').get(),history:db.prepare('SELECT * FROM play_history').all(),state:db.prepare('SELECT * FROM playback_state').all(),sessions:db.prepare('SELECT * FROM lumora_player_session').all(),events:db.prepare('SELECT event_id,session_id,sequence,canonical_json FROM lumora_player_event ORDER BY session_id,sequence').all()}));
  const started=audit.events.filter(e=>JSON.parse(e.canonical_json)[6]==='started');check(kind+': final database history session event consistency',Object.values(audit.integrity)[0]==='ok'&&audit.history.length===started.length&&new Set(audit.sessions.filter(s=>s.history_id!==null).map(s=>s.history_id)).size===audit.history.length&&new Set(audit.events.map(e=>e.event_id)).size===audit.events.length,{historyCount:audit.history.length,eventCount:audit.events.length});
  writeFileSync(join(run,'database-audit.json'),JSON.stringify(audit,null,2));
 }catch(e){results.push({name:kind+': run',status:'FAIL',error:e.stack});save();console.error(JSON.stringify({kind,folder,error:e.stack}));process.exitCode=1;try{if(page)writeFileSync(join(run,'failure-state.json'),JSON.stringify(await state(),null,2));}catch{}}
 finally{
  try{if(app?.exitCode===null){await invoke('window_close').catch(()=>{});await until(()=>app.exitCode!==null,'cleanup exit',20000);}}catch{app?.kill();}
  await browser?.close().catch(()=>{});for(const c of active.keys())c.abort();if(proxy){proxy.closeAllConnections();await new Promise(r=>proxy.close(r));}
  await service?.stop();service?.verifyOriginalConfig();writeFileSync(join(run,'transport-audit.json'),JSON.stringify(transfers,null,2));save();
 }
}
console.log(JSON.stringify({folder,status:process.exitCode?'FAIL':'PASS',checks:results.length}));
