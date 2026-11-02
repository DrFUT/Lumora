// Actual Lumora Tauri -> P1 native video -> service -> authoritative SQLite.
// Isolated catalogue points at an existing real video. No production DB writes.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {spawn,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,createReadStream,statSync,readdirSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {createServer} from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {openDb} from '../repository/db.ts';
import {insertSource,insertLibrary} from '../repository/library.ts';
import {insertWork} from '../repository/work.ts';
import {insertMediaFile} from '../repository/media_file.ts';
import {handle} from '../service/ipc_host.ts';
import {ownedProcessSnapshot} from './p3_process_ownership.mjs';
const root=resolve('.rc-runtime/p3-integration');mkdirSync(root,{recursive:true});
const folder=mkdtempSync(join(root,'real-gui-'));
const samples=JSON.parse(readFileSync('player-p1/evidence/local/local-capabilities-20261025T064725/result.json','utf8'));
const media=process.env.LUMORA_P3_REAL_MEDIA||samples.samples.find(s=>s.sample==='hdr-multi-track').path;
assert.ok(statSync(media).isFile());
const results=[],save=()=>writeFileSync(join(folder,'result.json'),JSON.stringify({folder,results},null,2));
function check(name,ok,detail={}){results.push({name,status:ok?'PASS':'FAIL',...detail});save();assert.ok(ok,name);}
async function until(fn,label,timeout=40000){const end=Date.now()+timeout;while(Date.now()<end){try{const value=await fn();if(value)return value;}catch{}await delay(150);}throw Error('Timed out: '+label);}
const requests=[];
const server=createServer((req,res)=>{
 requests.push({method:req.method,path:req.url,range:req.headers.range||null});
 if(req.url.startsWith('/dav/')){res.writeHead(302,{location:'/stream/movie.mkv?ticket=p3-loopback'});res.end();return;}
 const size=statSync(media).size,match=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');
 const start=match?Number(match[1]):0,end=match&&match[2]?Math.min(Number(match[2]),size-1):size-1;
 if(start>=size){res.writeHead(416,{'content-range':`bytes */${size}`});res.end();return;}
 const headers={'content-type':'video/x-matroska','accept-ranges':'bytes','content-length':String(end-start+1)};
 if(match)headers['content-range']=`bytes ${start}-${end}/${size}`;
 res.writeHead(match?206:200,headers);if(req.method==='HEAD'){res.end();return;}
 const stream=createReadStream(media,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const remotePort=server.address().port;
const dbPath=join(folder,'library.db'),appData=join(folder,'appdata');mkdirSync(join(appData,'Lumora/config'),{recursive:true});
const db=openDb({path:dbPath});
const source=insertSource(db,{kind:'local',name:'P3 actual local video'}),library=insertLibrary(db,{source_id:source,name:'P3 real media',root_path:dirname(media)});
const work=insertWork(db,{kind:'movie',title:'流浪地球2 · P3 集成验收',year:2023});
const primary=insertMediaFile(db,{source_id:source,library_id:library,work_id:work,rel_path:basename(media),file_name:basename(media),is_primary:true});
const selected=insertMediaFile(db,{source_id:source,library_id:library,work_id:work,rel_path:'./'+basename(media),file_name:basename(media)});
const remoteSource=insertSource(db,{kind:'webdav',name:'P3 actual HTTP video via DAV redirect',config:JSON.stringify({baseUrl:`http://127.0.0.1:${remotePort}/dav`})});
const remoteLibrary=insertLibrary(db,{source_id:remoteSource,name:'P3 DAV',root_path:'/movies'});
const remoteWork=insertWork(db,{kind:'movie',title:'流浪地球2 · WebDAV 集成验收',year:2023});
const remoteFile=insertMediaFile(db,{source_id:remoteSource,library_id:remoteLibrary,work_id:remoteWork,rel_path:'电影/real-video.mkv',file_name:'real-video.mkv',is_primary:true});db.close();
const exe=resolve(process.env.LUMORA_P3_APP_EXE||'src-tauri/target/debug/app.exe');
writeFileSync(join(folder,'launch.json'),JSON.stringify({exe,sha256:createHash('sha256').update(readFileSync(exe)).digest('hex'),dbPath,appData,work,primary,selected,remoteWork,remoteFile,media},null,2));
const port=19483;
const app=spawn(exe,[],{cwd:dirname(exe),windowsHide:true,env:{...process.env,LUMORA_APP_DATA_DIR:appData,LUMORA_DB_PATH:dbPath,LUMORA_P1_PYTHON:spawnSync('python',['-c','import sys;print(sys.executable)'],{encoding:'utf8',windowsHide:true}).stdout.trim(),PYTHONIOENCODING:'utf-8',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`},stdio:['ignore','pipe','pipe']});
app.stdout.on('data',b=>writeFileSync(join(folder,'main.stdout.log'),b,{flag:'a'}));app.stderr.on('data',b=>writeFileSync(join(folder,'main.stderr.log'),b,{flag:'a'}));
let browser,page;
const invoke=(cmd,args={})=>page.evaluate(({cmd,args})=>window.LUMORA.invokeSafe(cmd,args,{timeoutMs:60000}),{cmd,args});
const status=async()=>{const r=await invoke('playback_status');if(!r.ok)throw Error(JSON.stringify(r));return r.data;};
const business=(action,arg)=>page.evaluate(({action,arg})=>window.LumoraPlayback[action](arg),{action,arg});
const ownedPids=new Map([[app.pid,null]]);
function processes(){
 const ps=spawnSync('powershell',['-NoProfile','-Command',"Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{Name='CreationDate';Expression={$_.CreationDate.ToUniversalTime().ToString('o')}} | ConvertTo-Json -Depth 3 -Compress"],{encoding:'utf8',windowsHide:true});
 assert.equal(ps.status,0,'process ownership query must succeed');
 const all=[].concat(JSON.parse(ps.stdout)||[]);
 return ownedProcessSnapshot(ownedPids,all);
}
function playerPid(){
 const base=join(appData,'Lumora/config/player-sessions');const dirs=readdirSync(base).map(d=>join(base,d));const newest=dirs.sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
 const log=readFileSync(join(newest,'host.log'),'utf8'),helper=Number(/interactive helper spawned pid=(\d+)/.exec(log)?.[1]),bridge=Number(/interactive bridge spawned pid=(\d+)/.exec(log)?.[1]);
 const all=processes(),actor=all.find(p=>p.ProcessId===helper);return {pid:actor?.ParentProcessId,helper,bridge,run:newest};
}
function native(pid,name,close=false){const out=spawnSync('powershell',['-NoProfile','-WindowStyle','Hidden','-File',resolve('tools/p3_capture_window.ps1'),'-TargetProcessId',String(pid),...(close?['-Close']:['-OutputPath',join(folder,name+'.png')])],{encoding:'utf8',windowsHide:true});assert.equal(out.status,0,out.stderr);}
try{
 await until(async()=>(await fetch(`http://127.0.0.1:${port}/json/version`)).ok,'main WebView');
 browser=await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
 page=await until(()=>browser.contexts()[0]?.pages().find(p=>!p.url().startsWith('devtools:')),'main page');
 await page.waitForFunction(()=>!!window.LUMORA?.invokeSafe&&!!window.LumoraPlayback,{timeout:30000});
 check('real main UI bridge initialized',!(await page.evaluate(()=>window.__LUMORA_INIT_ERROR__)));
 if(process.argv.includes('--close-during-open')){
  const opening=invoke('play_launch',{workId:`movie:${remoteWork}`,mediaFileId:remoteFile}).catch(()=>null);
  await delay(100);processes();await invoke('window_close').catch(()=>{});await opening;
  await until(()=>app.exitCode!==null,'main exit during open');await delay(2000);
  const remaining=processes();check('main close during pending open leaves no late player or gateway',remaining.length===0,{remaining});
  console.log(JSON.stringify({status:'PASS',mode:'close-during-open',folder,checks:results.length}));
 }else{
 const configPath=join(appData,'Lumora/config/player.json');
 writeFileSync(configPath,JSON.stringify({lumoraPlayerPath:join(folder,'missing-player.exe')}));
 const failed=await invoke('play_launch',{workId:`movie:${work}`});
 const before=new DatabaseSync(dbPath,{readOnly:true,timeout:5000});const beforeCount=before.prepare('SELECT count(*) n FROM play_history').get().n;before.close();
 check('real player startup failure creates no history',!failed.ok&&failed.error.code==='PLAYBACK_START_FAILED'&&beforeCount===0);
 writeFileSync(configPath,'{}');
 await page.evaluate(id=>openDetail(id),`movie:${work}`);
 const button=page.locator(`[data-detail-panel] [data-play="movie:${work}"]`).first();await button.waitFor({state:'visible',timeout:20000});
 await page.screenshot({path:join(folder,'main-detail.png')});await button.click();
 const first=await until(async()=>{const s=await status();return s.state==='playing'&&s.history_saved&&s.engine?.position_sec>0?s:null;},'real playback from detail button');
 check('detail UI starts real P1 playback',first.context.media_file_id===primary,{session:first.session_id,context:first.context});
 await business('pause');await until(async()=>(await status()).state==='paused','pause');
 await business('seek',602.708);await business('play');await until(async()=>(await status()).engine?.position_sec>603,'seek/play');await business('pause');
 const playing=await status();check('pause play and exact seek work',playing.engine.position_sec>=602.6&&playing.engine.position_sec<610,{position:playing.engine.position_sec});
 const owned=playerPid();writeFileSync(join(folder,'owned-processes.json'),JSON.stringify(owned,null,2));assert.ok(owned.pid);native(owned.pid,'player-real-frame');
 await page.screenshot({path:join(folder,'main-playing.png')});
 const inspect=new DatabaseSync(dbPath,{readOnly:true,timeout:5000});const history=inspect.prepare('SELECT * FROM play_history').all(),state=inspect.prepare('SELECT * FROM playback_state').get();inspect.close();
 check('main database owns exact identity and precise progress',history.length===1&&history[0].work_id===work&&history[0].media_file_id===primary&&state.position_sec>=602.6&&state.play_count===1,{history,state});
 await business('stop');await until(async()=>(await status()).state==='stopped','stop');
 const second=await business('openMedia',{workId:`movie:${work}`,mediaFileId:selected});
 check('explicit non-primary media switch creates new Core session',second.playback.session_id!==first.session_id&&second.playback.context.media_file_id===selected);
 const stale=await invoke('playback_control',{command:{schemaVersion:1,request_id:randomUUID(),session_id:first.session_id,action:'stop',args:{}}});check('old session command rejected',stale.ok===false);
 const audit=new DatabaseSync(dbPath,{readOnly:true,timeout:5000});const canon=JSON.parse(audit.prepare("SELECT canonical_json FROM lumora_player_event WHERE session_id=? AND canonical_json LIKE '%started%' LIMIT 1").get(second.playback.session_id).canonical_json);audit.close();
 const [schemaVersion,event_id,session_id,sequence,occurred_at,c,type,p]=canon,[work_id,work_kind,media_file_id,episode_id]=JSON.parse(c);
 const duplicate=handle({cmd:'player_event',args:{event:{schemaVersion,event_id,session_id,sequence,occurred_at,context:{work_id,work_kind,media_file_id,episode_id},type,payload:Object.fromEntries(p)}}},{dbPath});
 check('actual engine event replay is persistently deduplicated',duplicate.ok&&duplicate.data.status==='duplicate');
 const secondOwned=playerPid();native(secondOwned.pid,'',true);await until(async()=>['stopped','ended','error'].includes((await status()).state),'player window close');
 check('player window close synchronizes main status',true,{state:await status()});
 await business('openMedia',{workId:`movie:${work}`,mediaFileId:primary});await delay(500);const thirdOwned=playerPid();process.kill(thirdOwned.bridge);
 const disconnected=await until(async()=>{const s=await status();return s.state==='error'?s:null;},'bridge abnormal exit');
 check('bridge abnormal exit clears application playing state',disconnected.error?.code==='BRIDGE_DISCONNECTED',{state:disconnected});
 const remote=await business('openMedia',{workId:`movie:${remoteWork}`,mediaFileId:remoteFile});
 await business('seek',602.708);await business('play');await until(async()=>(await status()).engine?.position_sec>603,'remote seek');await business('pause');
 check('real WebDAV gateway redirect Range playback and seek',remote.playback.context.media_file_id===remoteFile&&requests.some(r=>r.range)&&requests.some(r=>r.path.startsWith('/dav/'))&&requests.some(r=>r.path.startsWith('/stream/')),{requests:requests.slice(-12)});
 const remoteOwned=playerPid();native(remoteOwned.pid,'player-remote-frame');
 process.kill(remoteOwned.pid);const playerLost=await until(async()=>{const s=await status();return s.state==='error'?s:null;},'player abnormal exit');check('player abnormal exit reported',playerLost.error?.code==='PLAYER_DISCONNECTED');
 const rapid=await page.evaluate(async ({work,primary,selected})=>Promise.allSettled([
  window.LumoraPlayback.openMedia({workId:`movie:${work}`,mediaFileId:primary}),
  window.LumoraPlayback.openMedia({workId:`movie:${work}`,mediaFileId:selected})
 ]).then(items=>items.map(i=>({status:i.status,session:i.value?.playback?.session_id,error:i.reason?.message}))),{work,primary,selected});
 const rapidState=await status();check('rapid opens retain latest accepted media without stale state',rapidState.context.media_file_id===selected&&rapidState.state==='playing',{rapid,context:rapidState.context});
 const finalOwned=playerPid();
 await invoke('window_close').catch(()=>{});await until(()=>app.exitCode!==null,'main normal exit');
 await delay(1500);const released=processes();check('main close releases player helper bridge and gateway',released.length===0,{remaining:released,finalOwned});
 const finalDb=new DatabaseSync(dbPath,{readOnly:true,timeout:5000});const final={history:finalDb.prepare('SELECT * FROM play_history').all(),state:finalDb.prepare('SELECT * FROM playback_state').all(),sessions:finalDb.prepare('SELECT * FROM lumora_player_session').all(),integrity:finalDb.prepare('PRAGMA integrity_check').get()};finalDb.close();
 writeFileSync(join(folder,'database-audit.json'),JSON.stringify(final,null,2));writeFileSync(join(folder,'remote-requests.json'),JSON.stringify(requests,null,2));
 check('all actual sessions counted once and SQLite integrity holds',final.history.length>=5&&final.history.length<=6&&new Set(final.sessions.filter(s=>s.history_id!==null).map(s=>s.history_id)).size===final.history.length&&Object.values(final.integrity)[0]==='ok',{historyCount:final.history.length});
 console.log(JSON.stringify({status:'PASS',folder,checks:results.length}));
 }
}catch(error){if(page){try{writeFileSync(join(folder,'failure-state.json'),JSON.stringify(await status(),null,2));await page.screenshot({path:join(folder,'failure-main.png')});}catch{}}results.push({name:'run',status:'FAIL',error:error.stack});save();console.error(JSON.stringify({status:'FAIL',folder,error:error.stack}));process.exitCode=1;}
finally{await browser?.close().catch(()=>{});if(app.exitCode===null){app.kill();await delay(1000);}server.closeAllConnections();await new Promise(r=>server.close(r));save();}
