// Long-run observer: CDP is used only to open/seek, then all observations are
// native Win32/process/event-file reads. It never reads window.p1Evidence after
// the detach marker is written.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const folder=process.argv[2], launch=JSON.parse(readFileSync(join(folder,'launch.json'),'utf8'));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const observations=[]; const failures=[]; let socket; let mouseObserver; let visualObserver; let seq=0; const pending=new Map();
const visualMode=process.env.LUMORA_P1_VISUAL_SOAK==='1';
const native=spawn('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',join(import.meta.dirname,'native-ui-input.ps1'),'-TargetProcessId',String(launch.pid),'-EvidenceDirectory',folder],{windowsHide:true,stdio:['pipe','pipe','pipe']});
const nativePending=[]; createInterface({input:native.stdout}).on('line',line=>{const p=nativePending.shift();if(p){try{p.resolve(JSON.parse(line));}catch(e){p.reject(e);}}});
native.stderr.on('data',v=>appendFileSync(join(folder,'native-soak-observer.stderr.log'),v));
native.once('exit',()=>{while(nativePending.length)nativePending.shift().reject(new Error('NATIVE_INPUT_EXIT'));});
function input(value){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('NATIVE_OBSERVER_TIMEOUT '+value.action)),8000);nativePending.push({resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);reject(error)}});native.stdin.write(JSON.stringify(value)+'\n');});}
function cdp(method,params={}){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP_TIMEOUT '+method));},8000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const value=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw new Error(JSON.stringify(value.exceptionDetails));return value.result.value;}
async function page(){const end=Date.now()+18000;while(Date.now()<end){try{const rows=await fetch(`http://127.0.0.1:${launch.port}/json/list`).then(r=>r.json());const p=rows.find(v=>v.type==='page'&&v.webSocketDebuggerUrl);if(p)return p;}catch{}await sleep(200);}throw new Error('CDP_PAGE_TIMEOUT');}
async function bounds(){const value=await input({action:'bounds'});if(!value.ok)throw new Error(value.error);return value;}
async function click(id,fraction=.5){const b=await bounds(),web=b.children.find(v=>v.cls==='WRY_WEBVIEW');const dom=await evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)}),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,dpr:devicePixelRatio,disabled:e.disabled}})()`);if(dom.disabled)throw new Error('CONTROL_DISABLED '+id);const r=await input({action:'click',x:Math.round(web.rect.L+(dom.x+dom.w*fraction)*dom.dpr),y:Math.round(web.rect.T+(dom.y+dom.h/2)*dom.dpr)});if(!r.ok)throw new Error(r.error);await sleep(400);}
async function waitPlaying(){const end=Date.now()+25000;while(Date.now()<end){const s=await evaluate('window.p1Evidence');if(s?.state==='playing'&&s.engine?.position_sec>.1)return s;await sleep(250);}throw new Error('PLAYING_TIMEOUT');}
function pids(){const text=existsSync(join(folder,'setup.log'))?readFileSync(join(folder,'setup.log'),'utf8'):'';return [launch.pid,...[...text.matchAll(/interactive (?:helper spawned|bridge spawned) pid=(\d+)/g)].map(m=>Number(m[1]))];}
function latestEvents(){if(!existsSync(join(folder,'events.ndjson')))return {events:[],last:null,progress:null};const events=readFileSync(join(folder,'events.ndjson'),'utf8').split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line)}catch{return null}}).filter(Boolean);return {events,last:events.at(-1),progress:[...events].reverse().find(e=>e.type==='progress')};}
function hostStillRunning(){try{execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`if(Get-Process -Id ${launch.pid} -ErrorAction SilentlyContinue){exit 0}else{exit 1}`],{stdio:'ignore'});return true;}catch{return false;}}
async function run(){
 try{
  const p=await page();socket=new WebSocket(p.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});socket.addEventListener('message',event=>{const m=JSON.parse(event.data),item=pending.get(m.id);if(item){pending.delete(m.id);clearTimeout(item.timer);m.error?item.reject(new Error(JSON.stringify(m.error))):item.resolve(m.result);}});
  const readyUntil=Date.now()+18000;while(Date.now()<readyUntil){try{if(await evaluate('window.p1Evidence?.mode===\'interactive\' && !!document.getElementById("open")'))break;}catch{}await sleep(200);}
  mouseObserver=spawn(process.env.LUMORA_P1_PYTHON??'python',[join(import.meta.dirname,'observe-player-mouse.py'),'--pid',String(launch.pid),'--evidence',folder],{windowsHide:true,stdio:'ignore'});
  writeFileSync(join(folder,'observer-processes.json'),JSON.stringify({native_observer_pid:native.pid,mouse_observer_pid:mouseObserver.pid,target_pid:launch.pid}));
  // Startup actions are issued through the already-connected CDP session so
  // desktop focus cannot invalidate the long-run native observation.
  await evaluate('document.getElementById("open").click()');await waitPlaying();
  const session=await evaluate('window.p1Evidence.session_id');
  await evaluate(`window.__TAURI_INTERNALS__.invoke('p1_control',{command:{schemaVersion:1,request_id:crypto.randomUUID(),session_id:${JSON.stringify(session)},action:'seek',args:{position_sec:607}}})`);await sleep(1500);
  writeFileSync(join(folder,'cdp-detached.json'),JSON.stringify({at_utc:new Date().toISOString(),reason:'startup-and-seek-complete; no CDP after this marker'},null,2));socket.close();socket=null;
  if(visualMode){
   visualObserver=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',join(import.meta.dirname,'observe-visible-video.ps1'),'-TargetProcessId',String(launch.pid),'-EvidenceDirectory',folder],{windowsHide:true,stdio:['ignore','pipe','pipe']});
   visualObserver.stdout.on('data',v=>appendFileSync(join(folder,'visible-observer.stdout.log'),v));visualObserver.stderr.on('data',v=>appendFileSync(join(folder,'visible-observer.stderr.log'),v));
   writeFileSync(join(folder,'visible-observer-process.json'),JSON.stringify({pid:visualObserver.pid,target_pid:launch.pid}));
   const deadline=Date.now()+20_000;
   while(!existsSync(join(folder,'visible-ready.json'))){if(existsSync(join(folder,'visible-result.json'))||visualObserver.exitCode!==null)throw new Error('VISUAL_PREFLIGHT_FAILED');if(Date.now()>deadline)throw new Error('VISUAL_READY_TIMEOUT');await sleep(200);}
  }
  const initialCapture=await input({action:'capture-observe',name:'native-soak-start'});if(!initialCapture.ok)throw new Error('START_CAPTURE_FAILED '+initialCapture.error);
  let start=performance.now(),lastPosition=null,lastElapsed=0,lastEventAt=null,nextCapture=300,sequence=0;
  while(performance.now()-start<1800_000){
   await sleep(10_000);const elapsed=(performance.now()-start)/1000;const window=await input({action:'inspect'});const metrics=await input({action:'metrics',pids:[...new Set(pids())]});const {events,last,progress}=latestEvents();
   if(visualMode&&existsSync(join(folder,'visible-result.json'))){failures.push({elapsed,reason:'VISUAL_OBSERVER_ENDED_EARLY',result:JSON.parse(readFileSync(join(folder,'visible-result.json'),'utf8'))});break;}
   const row={at_utc:new Date().toISOString(),elapsed_sec:elapsed,window,metrics:metrics.metrics??[],event_type:last?.type??null,event_sequence:last?.sequence??null,event_at:last?.occurred_at??null,position:progress?.payload?.position_sec??null,duration:progress?.payload?.duration_sec??null};row.total_rss=row.metrics.reduce((n,v)=>n+(v.working_set??0),0);row.total_handles=row.metrics.reduce((n,v)=>n+(v.handles??0),0);observations.push(row);appendFileSync(join(folder,'native-soak-samples.ndjson'),JSON.stringify(row)+'\n');
   const mpv=(window.children??[]).filter(v=>v.cls==='mpv');const eventAt=progress?.occurred_at?Date.parse(progress.occurred_at):NaN;const eventAge=Number.isFinite(eventAt)?(Date.now()-eventAt)/1000:Infinity;
   if(!hostStillRunning()||!window.ok||window.visible!==true||window.iconic===true||mpv.length!==1){failures.push({elapsed,reason:'HOST_OR_VIDEO_WINDOW_UNAVAILABLE',window});break;}
   if(!progress||eventAge>15){failures.push({elapsed,reason:'EVENT_PROGRESS_STALE',eventAge});break;}
   if(['ended','stopped','error'].includes(last?.type)){failures.push({elapsed,reason:'UNEXPECTED_TERMINAL',event:last});break;}
   if(row.metrics.length!==3||row.metrics.some(v=>v.exited)){failures.push({elapsed,reason:'OWNED_PROCESS_UNAVAILABLE',metrics:row.metrics});break;}
   if(lastPosition!==null&&(row.position-lastPosition<elapsed-lastElapsed-3||row.position-lastPosition>elapsed-lastElapsed+3)){failures.push({elapsed,reason:'POSITION_NOT_REALTIME',previous:lastPosition,current:row.position,wall_delta:elapsed-lastElapsed});break;}
   if(lastPosition!==null&&(row.position<lastPosition-2)){failures.push({elapsed,reason:'POSITION_BACKWARD',previous:lastPosition,current:row.position});break;}
   if(row.total_rss>2*1024**3){failures.push({elapsed,reason:'RSS_LIMIT',bytes:row.total_rss});break;}
   if(row.event_sequence!==null&&row.event_sequence<sequence){failures.push({elapsed,reason:'EVENT_SEQUENCE_BACKWARD',previous:sequence,current:row.event_sequence});break;}sequence=row.event_sequence??sequence;lastPosition=row.position;lastElapsed=elapsed;lastEventAt=progress?.occurred_at??lastEventAt;
   if(events.some((e,i)=>i>0&&e.sequence!==events[i-1].sequence+1)){failures.push({elapsed,reason:'EVENT_SEQUENCE_GAP'});break;}
   if(elapsed>=nextCapture){const cap=await input({action:'capture-observe',name:`native-soak-${Math.floor(nextCapture/60)}min`});if(!cap.ok)failures.push({elapsed,reason:'CAPTURE_FAILED',error:cap.error});nextCapture+=300;}
   writeFileSync(join(folder,'native-soak-live.json'),JSON.stringify({elapsed_sec:elapsed,sample_count:observations.length,position:row.position,sequence:row.event_sequence,total_rss:row.total_rss,total_handles:row.total_handles,failures},null,2));
  }
  const elapsed=(performance.now()-start)/1000;if(elapsed>=1800&&!failures.length){const tail=observations.filter(v=>v.elapsed_sec>=1500),prior=observations.filter(v=>v.elapsed_sec>=1200&&v.elapsed_sec<1500);const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];const rssGrowth=median(tail.map(v=>v.total_rss))-median(prior.map(v=>v.total_rss));const handleGrowth=median(tail.map(v=>v.total_handles))-median(prior.map(v=>v.total_handles));if(rssGrowth>128*1024**2)failures.push({reason:'RSS_TAIL_GROWTH',bytes:rssGrowth});if(handleGrowth>50)failures.push({reason:'HANDLE_TAIL_GROWTH',handles:handleGrowth});}
  const finalCapture=await input({action:'capture-observe',name:'native-soak-end'});if(!finalCapture.ok)failures.push({reason:'END_CAPTURE_FAILED',error:finalCapture.error});
  writeFileSync(join(folder,'observer-cleanup.json'),JSON.stringify({at_utc:new Date().toISOString(),elapsed_sec:elapsed,reason:failures.length?'failure_cleanup':'planned_completion',failures},null,2));
  if(visualMode){
   writeFileSync(join(folder,'visible-stop.json'),JSON.stringify({at_utc:new Date().toISOString(),reason:failures.length?'failure_cleanup':'planned_completion'}));
   const deadline=Date.now()+10_000;while(!existsSync(join(folder,'visible-result.json'))&&Date.now()<deadline)await sleep(100);
   const result=existsSync(join(folder,'visible-result.json'))?JSON.parse(readFileSync(join(folder,'visible-result.json'),'utf8')):null;
   if(result?.status!=='PASS')failures.push({reason:'VISIBLE_ACCEPTANCE_FAILED',result});
  }
  const close=await input({action:'close-window'});if(!close.ok)failures.push({reason:'CLOSE_FAILED',error:close.error});await sleep(3000);const released=!hostStillRunning();if(!released)failures.push({reason:'HOST_NOT_RELEASED'});
  writeFileSync(join(folder,'native-soak-result.json'),JSON.stringify({status:elapsed>=1800&&!failures.length&&released?'PASS':'FAIL',elapsed_sec:elapsed,sample_count:observations.length,failures,released,cdp_observation:'startup_only',event_observation:'native_file_tail',window_observation:'Win32'},null,2));
 }catch(error){failures.push({reason:'OBSERVER_ABORTED',error:String(error)});writeFileSync(join(folder,'native-soak-result.json'),JSON.stringify({status:'FAIL',failures,cdp_observation:'startup_only'},null,2));if(visualMode){writeFileSync(join(folder,'visible-stop.json'),JSON.stringify({at_utc:new Date().toISOString(),reason:'observer_aborted'}));await sleep(1200);}writeFileSync(join(folder,'observer-cleanup.json'),JSON.stringify({at_utc:new Date().toISOString(),reason:'observer_aborted',failures}));try{await input({action:'close-window'});}catch{} }
 finally{try{native.stdin.end(JSON.stringify({action:'exit'})+'\n');}catch{}for(const p of pending.values())clearTimeout(p.timer);if(socket)socket.close();}
}
await run();
