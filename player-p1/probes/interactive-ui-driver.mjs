// CDP reads DOM/state only. Mouse/keyboard actions use Win32 native input.
import {readFileSync,writeFileSync,copyFileSync,existsSync,appendFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
const folder=process.argv[2],launch=JSON.parse(readFileSync(join(folder,'launch.json'),'utf8'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[],observations=[];let socket,native,sequence=0,nativePending=[];const pending=new Map();
function save(){writeFileSync(join(folder,'ui-driver-result.json'),JSON.stringify({case:launch.case,results,observations},null,2));}
function check(name,ok,detail={}){results.push({name,status:ok?'PASS':'FAIL',...detail});save();if(!ok)throw new Error(name);}
async function until(fn,label,timeout=15000){const end=Date.now()+timeout;let value;while(Date.now()<end){try{value=await fn();if(value)return value;}catch{}await sleep(200);}throw new Error('TIMEOUT: '+label);}
function cdp(method,params={}){const id=++sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP_TIMEOUT '+method));},8000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const v=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(v.exceptionDetails)throw new Error(JSON.stringify(v.exceptionDetails));return v.result.value;}
const state=()=>evaluate('window.p1Evidence');
function input(message){return new Promise((resolve,reject)=>{nativePending.push({resolve,reject});native.stdin.write(JSON.stringify(message)+'\n');});}
async function bounds(){return until(async()=>{const v=await input({action:'bounds'});if(!v.ok){observations.push({native_error:v});save();}return v.ok?v:false;},'foreground window',6000);}
async function snapshot(name){const s=await state(),b=await bounds();observations.push({name,at_utc:new Date().toISOString(),state:s,bounds:b});save();const r=await input({action:'capture',name});check(name+'-capture',r.ok,r.ok?{}:{error:r.error});return s;}
async function click(id,fraction=.5){
 const b=await bounds(),web=b.children.find(v=>v.cls==='WRY_WEBVIEW');if(!web)throw new Error('WEBVIEW_NOT_FOUND');
 const dom=await evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)}),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,dpr:devicePixelRatio,disabled:e.disabled,hit:document.elementFromPoint(r.x+r.width*${fraction},r.y+r.height/2)?.id}})()`);
 if(dom.disabled)throw new Error('CONTROL_DISABLED '+id);
 const coords={action:'click',x:Math.round(web.rect.L+(dom.x+dom.w*fraction)*dom.dpr),y:Math.round(web.rect.T+(dom.y+dom.h/2)*dom.dpr)};
 observations.push({native_click:id,at_utc:new Date().toISOString(),dom,web,coords});save();
 const r=await input(coords);
 if(!r.ok)throw new Error(r.error);await sleep(400);
}
async function ready(expected){return until(async()=>{const s=await state();return s?.state===expected?s:false;},expected);}
async function played(){return until(async()=>{const s=await state();return s?.state==='playing'&&s.engine?.position_sec>.1&&s.engine.duration_sec>1?s:false;},'playing frames',22000);}
async function trusted(control){return until(async()=>{const s=await state();return s?.interactions?.findLast(v=>v.control===control&&v.trusted&&v.ok)?s:false;},control+' trusted successful click');}
function layout(b){const video=b.children.find(v=>v.cls.toLowerCase()==='static'),web=b.children.find(v=>v.cls==='WRY_WEBVIEW');return !!video&&!!web&&video.rect.B<=web.rect.T&&video.rect.R>video.rect.L&&video.rect.B>video.rect.T;}
async function close(){await click('close');await sleep(1000);}
try{
 const page=await until(async()=>{const pages=await fetch(`http://127.0.0.1:${launch.port}/json/list`).then(v=>v.json());return pages.find(v=>v.type==='page'&&v.webSocketDebuggerUrl);},'CDP page',18000);
 socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);const p=pending.get(msg.id);if(p){pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(new Error(JSON.stringify(msg.error))):p.resolve(msg.result);}});
 native=spawn('powershell',['-NoProfile','-WindowStyle','Hidden','-File',join(import.meta.dirname,'native-ui-input.ps1'),'-TargetProcessId',String(launch.pid),'-EvidenceDirectory',folder],{windowsHide:true,stdio:['pipe','pipe','pipe']});
 native.stderr.on('data',chunk=>writeFileSync(join(folder,'native-input-error.log'),chunk,{flag:'a'}));
 createInterface({input:native.stdout}).on('line',line=>{const p=nativePending.shift();if(p){try{p.resolve(JSON.parse(line));}catch{p.reject(new Error('NATIVE_INVALID_JSON '+line));}}});
 native.once('exit',()=>{for(const p of nativePending.splice(0))p.reject(new Error('NATIVE_EXIT'));});
 await until(async()=>(await state())?.mode==='interactive','interactive mode');
 await snapshot('00-initial');
 if(launch.case==='remote-observation')await evaluate('document.getElementById("open").click()');else await click('open');
 if(['missing','history-failure','journal-failure'].includes(launch.case)){
  const failure=await ready('error');await snapshot('01-playback-error');await trusted('open');
  const expected={missing:'ENGINE_PLAYBACK_FAILED','history-failure':'HISTORY_WRITE_FAILED','journal-failure':'EVENT_JOURNAL_FAILED'}[launch.case];
  check('expected-error-class',failure.error?.code===expected,{expected,actual:failure.error?.code});
  await close();
 }else{
  const first=await played();if(launch.case!=='remote-observation')await trusted('open');await snapshot('01-playing');await sleep(1700);await snapshot('02-playing-later');
  check('video-and-controls-disjoint',layout(await bounds()));
  if(launch.case==='remote-observation'){
   await evaluate('(()=>{const e=document.getElementById("seek");e.value=Number(e.max)*.35;e.dispatchEvent(new Event("change",{bubbles:true}));})()');await sleep(3000);
   const remoteStart=await snapshot('remote-visible-start');
   writeFileSync(join(folder,'remote-live.json'),JSON.stringify({at_utc:new Date().toISOString(),phase:'human-observation',session_id:remoteStart.session_id,position:remoteStart.engine.position_sec}));
   for(let i=1;i<=3;i++){
    await sleep(15000);const remoteState=await snapshot('remote-visible-'+(i*15)+'sec');
    check('remote-playing-'+i,remoteState.state==='playing'&&remoteState.engine.position_sec>remoteStart.engine.position_sec+i*10);
   }
   await evaluate('document.getElementById("pause").click()');await ready('paused');await snapshot('remote-paused');
   await evaluate('document.getElementById("play").click()');await ready('playing');await sleep(2000);await evaluate('document.getElementById("stop").click()');await ready('stopped');await evaluate('document.getElementById("close").click()');await sleep(1000);
  }else if(launch.case==='soak'){
   await click('seek',.065);await trusted('seek');await sleep(2000);await snapshot('soak-start');
   const start=performance.now(),samples=[];let nextFrame=300,lastPosition=(await state()).engine.position_sec;
   while(performance.now()-start<1800_000){
    await sleep(10000);
    const s=await state(),b=await input({action:'inspect'});
    const setup=readFileSync(join(folder,'setup.log'),'utf8');
    const pids=[launch.pid,...[...setup.matchAll(/interactive (?:helper spawned|bridge spawned) pid=(\d+)/g)].map(m=>Number(m[1]))];
    const resources=await input({action:'metrics',pids:[...new Set(pids)]});
    const row={at_utc:new Date().toISOString(),elapsed_sec:(performance.now()-start)/1000,state:s.state,position:s.engine.position_sec,engine:s.engine,window:b,resources:resources.metrics};
    row.total_rss=(row.resources??[]).reduce((sum,r)=>sum+(r.working_set??0),0);row.total_handles=(row.resources??[]).reduce((sum,r)=>sum+(r.handles??0),0);
    samples.push(row);appendFileSync(join(folder,'soak-samples.ndjson'),JSON.stringify(row)+'\n');
    if(s.state!=='playing'||row.position<=lastPosition-2||row.position-lastPosition<5||(row.resources??[]).some(r=>r.exited))throw new Error('SOAK_PLAYBACK_INTERRUPTED');
    if(row.total_rss>2*1024**3)throw new Error('SOAK_RSS_LIMIT');lastPosition=row.position;
    if(row.elapsed_sec>=nextFrame){await snapshot('soak-'+Math.floor(nextFrame/60)+'min');nextFrame+=300;}
    writeFileSync(join(folder,'soak-live.json'),JSON.stringify({elapsed_sec:row.elapsed_sec,sample_count:samples.length,state:s.state,position:row.position,total_rss:row.total_rss,total_handles:row.total_handles}));
   }
   const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
   const tail=samples.filter(s=>s.elapsed_sec>=1500),prior=samples.filter(s=>s.elapsed_sec>=1200&&s.elapsed_sec<1500);
   const rssGrowth=median(tail.map(s=>s.total_rss))-median(prior.map(s=>s.total_rss));
   const handlesGrowth=median(tail.map(s=>s.total_handles))-median(prior.map(s=>s.total_handles));
   check('soak-1800-real-seconds',(performance.now()-start)>=1800_000,{elapsed_sec:(performance.now()-start)/1000,samples:samples.length});
   check('soak-rss-tail-growth',rssGrowth<=128*1024**2,{bytes:rssGrowth});check('soak-handle-tail-growth',handlesGrowth<=50,{handles:handlesGrowth});
   await snapshot('soak-end');await click('stop');await ready('stopped');await close();
  }else if(launch.case==='cycles'){
   const sessions=[];
   for(let i=0;i<20;i++){
    if(i>0){await click('open');await played();}
    const active=await state();check('cycle-new-session-'+i,!sessions.includes(active.session_id));sessions.push(active.session_id);
    await sleep(1100);if([0,9,19].includes(i))await snapshot('cycle-'+(i+1));
    await click('stop');await ready('stopped');
   }
   writeFileSync(join(folder,'cycle-sessions.json'),JSON.stringify(sessions));check('twenty-distinct-sessions',new Set(sessions).size===20);await close();
  }else if(launch.case==='eof'){
   await click('seek');await input({action:'key',key:35});await trusted('seek');await ready('ended');await snapshot('03-ended');check('natural-eof',true);await close();
  }else if(['helper-crash','host-kill','bridge-crash'].includes(launch.case)){
   const b=await bounds(),pid=launch.case==='host-kill'?launch.pid:launch.case==='bridge-crash'?Number(readFileSync(join(folder,'setup.log'),'utf8').match(/interactive bridge spawned pid=(\d+)/)?.[1]):b.children.find(v=>v.cls==='mpv')?.pid;
   if(!pid)throw new Error('OWN_PROCESS_PID_MISSING');
   writeFileSync(join(folder,'fault-target.json'),JSON.stringify({case:launch.case,pid,bounds:b}));
   const killer=spawn('taskkill',['/PID',String(pid),'/F'],{windowsHide:true});await new Promise(r=>killer.on('exit',r));
   if(launch.case!=='host-kill'){const error=await ready('error');await snapshot('03-engine-disconnected');check('engine-crash-error',error.error?.code===(launch.case==='bridge-crash'?'BRIDGE_DISCONNECTED':'ENGINE_DISCONNECTED'),{error:error.error});await sleep(3500);await close();}
   else {await sleep(3000);check('host-force-terminated',true);}
  }else{
   if(launch.case==='lifecycle'){
    const original=(await bounds()).hwnd;
    for(const target of ['playing','paused']){
     if(target==='paused'){await click('pause');await ready('paused');}
     for(let i=0;i<3;i++){
      for(const action of ['minimize','hide']){
       const before=await state();await input({action});await sleep(700);const hidden=await input({action:'inspect'});
       observations.push({lifecycle:action,phase:target,iteration:i,window:hidden});save();
       check(action+'-observed-'+target+'-'+i,action==='minimize'?hidden.iconic===true:hidden.visible===false);
       await input({action:'restore'});await sleep(700);const restored=await bounds(),after=await state();
       check(action+'-restored-'+target+'-'+i,restored.hwnd===original&&restored.visible&&!restored.iconic&&layout(restored)&&after.state===target);
       if(target==='paused')check('pause-preserved-'+action+'-'+i,Math.abs(after.engine.position_sec-before.engine.position_sec)<.2);
       else check('play-preserved-'+action+'-'+i,after.engine.position_sec>before.engine.position_sec+.3);
       await snapshot('restore-'+target+'-'+action+'-'+i);
      }
     }
    }
    await click('play');await ready('playing');
    for(const [width,height] of [[1020,640],[1440,900],[1200,760]]){await input({action:'resize',width,height});await sleep(500);check('size-'+width,layout(await bounds()));await snapshot('size-'+width);}
   }
   await click('pause');const paused=await ready('paused');await trusted('pause');await sleep(1200);const still=await state();check('pause-position-stable',Math.abs(still.engine.position_sec-paused.engine.position_sec)<.2);await snapshot('03-paused');
   await click('play');await trusted('play');await ready('playing');await sleep(1000);check('resume-position-advances',(await state()).engine.position_sec>still.engine.position_sec+.3);
   await click('seek',.065);await trusted('seek');await sleep(1600);const sought=await state();check('seek-position-changed',sought.engine.position_sec>first.engine.position_sec+60);await snapshot('04-seek');
   const thumb=await evaluate(`({value:Number(document.getElementById('seek').value),position:window.p1Evidence.engine.position_sec})`);check('focused-seek-thumb-tracks-playback',Math.abs(thumb.value-thumb.position)<.2,thumb);
   await click('volume',.35);await trusted('volume');check('volume-engine-ack',Math.abs((await state()).engine.volume-35)<4);
   await click('fullscreen');await trusted('fullscreen');await sleep(600);check('fullscreen-state',(await state()).fullscreen);await snapshot('05-fullscreen');
   await input({action:'key',key:27});await until(async()=>!(await state()).fullscreen,'escape fullscreen');await sleep(400);await snapshot('06-windowed');
   await input({action:'resize',width:1100,height:720});await sleep(700);check('resize-regions-disjoint',layout(await bounds()));await snapshot('07-resized');
   const oldSession=(await state()).session_id;await click('stop');await ready('stopped');await trusted('stop');await snapshot('08-stopped');
   await click('open');const second=await played();await trusted('open');check('reopen-new-session',oldSession!==second.session_id);await snapshot('09-reopened');
   for(const name of ['bridge-result.json','engine-result.json'])if(existsSync(join(folder,name)))copyFileSync(join(folder,name),join(folder,'first-session-'+name));
   // Direct IPC negative probe is reported separately from native UI operations.
   const stale=await evaluate(`window.__TAURI_INTERNALS__.invoke('p1_control',{command:{schemaVersion:1,request_id:crypto.randomUUID(),session_id:${JSON.stringify(oldSession)},action:'pause',args:{}}}).then(()=>({rejected:false}),()=>({rejected:true}))`);
   check('ipc-stale-session-rejected',stale.rejected);await sleep(600);check('stale-session-did-not-pause',(await state()).state==='playing');
   const rejected=await evaluate(`(async()=>{const invoke=window.__TAURI_INTERNALS__.invoke;const test=async(name,args)=>invoke(name,args).then(()=>false,()=>true);const base={schemaVersion:1,request_id:crypto.randomUUID(),session_id:window.p1Evidence.session_id,action:'queryState',args:{}};return {version:await test('p1_control',{command:{...base,schemaVersion:2}}),arbitraryAction:await test('p1_control',{command:{...base,action:'exec'}}),duplicateOpen:await test('p1_open_playback',{schemaVersion:1,requestId:crypto.randomUUID()})};})()`);
   check('ipc-version-action-active-open-rejected',Object.values(rejected).every(Boolean),rejected);
   await close();
  }
 }
 save();process.stdout.write(JSON.stringify({status:'PASS',case:launch.case,evidence_directory:folder})+'\n');
}catch(error){results.push({name:'driver-completed',status:'FAIL',error:String(error)});save();process.stderr.write(String(error)+'\n');process.exitCode=1;
 try{await snapshot('failure-state');}catch{}
 try{if(native)await click('close');}catch{}
}finally{if(socket)socket.close();if(native){native.stdin.end(JSON.stringify({action:'exit'})+'\n');native.unref();}for(const p of pending.values())clearTimeout(p.timer);}
