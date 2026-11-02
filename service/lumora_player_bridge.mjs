// Lumora service integration host. Reuses P1 Core; writes only main repository.
import {createInterface} from 'node:readline';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PlayerCore} from '../player-p1/core/player-core.mjs';
import {validateCommand,validateOpen} from '../repository/player_contract.mjs';
import {handle} from './ipc_host.ts';
const request=validateOpen(JSON.parse(readFileSync(process.env.LUMORA_P1_BRIDGE_REQUEST,'utf8')));
request.request_id=process.env.LUMORA_P1_OPEN_REQUEST_ID??request.request_id;
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const pending=new Map();let engine={},error=null,historySaved=false,notifications=Promise.resolve(),controls=Promise.resolve(),controlDeadline=null;
const current=()=>({schemaVersion:1,session_id:core.session?.session_id,context:core.session?.context,state:error?'error':core.state,engine,error,history_saved:historySaved});
function command(action,args={}){const request_id=randomUUID();return new Promise((resolve,reject)=>{
 const budget=controlDeadline===null?6500:Math.max(1,Math.min(6500,controlDeadline-Date.now()));
 const timer=setTimeout(()=>{pending.delete(request_id);reject(Error('ENGINE_RESPONSE_TIMEOUT'));},budget);
 pending.set(request_id,{resolve,reject,timer});send({kind:'engine_command',request_id,action,args});
});}
const core=new PlayerCore({engine:{open:()=>command('open'),control:c=>command(c.action,c.args),dispose:async()=>{}},history:{recordStarted:async()=>{}},onEvent:async event=>{
 const receipt=handle({cmd:'player_event',args:{event}});
 if(!receipt.ok){error={code:'HISTORY_WRITE_FAILED',retryable:true};send({kind:'fatal',result:current()});throw Error('HISTORY_WRITE_FAILED');}
 if(event.type==='started')historySaved=true;
 if(event.type==='error')error=event.payload;
 send({kind:'state',session_id:event.session_id,sequence:event.sequence,state:core.state,event,receipt:receipt.data,result:current()});
}});
async function flushControlProgress(){
 // A seek/pause snapshot can precede the next periodic progress tick. Persist
 // that real engine position through Core's ordered event stream before ack.
 const position_sec=engine.position_sec,duration_sec=engine.duration_sec??null;
 if(!historySaved||error||core.canReopen||!Number.isFinite(position_sec)||position_sec<0)return;
 notifications=notifications.then(()=>core.notify({type:'progress',position_sec,duration_sec}));
 await notifications;
}
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
const closed=new Promise(resolve=>input.once('close',resolve));
input.on('line',line=>{
 if(line.length>65536)return;let m;try{m=JSON.parse(line);}catch{return;}
 if(m.type==='commandResult'){
  const p=pending.get(m.request_id);if(!p)return;pending.delete(m.request_id);clearTimeout(p.timer);engine=m.snapshot??engine;
  if(m.ok)p.resolve(engine);else p.reject(Error('ENGINE_COMMAND_FAILED'));return;
 }
 if(m.kind==='control'){
  controls=controls.then(async()=>{const c=m.command;try{
   validateCommand(c,{activeSession:core.session?.session_id,duration:engine.duration_sec??null});await notifications;
   // One business control must finish within P1's outer 8-second bound, even
   // when stop needs both a fresh snapshot and a terminal engine request.
   controlDeadline=Date.now()+6500;
   if(error&&c.action!=='queryState')throw Error('SESSION_FAILED');
   // Stop's terminal notification arrives before its commandResult. Read and
   // persist the current engine position while the session is still active.
   if(c.action==='stop'){await command('queryState');await notifications;await flushControlProgress();}
   if(c.action!=='queryState'||!core.canReopen)await core.control(c);await notifications;
   if(['seek','pause','queryState'].includes(c.action))await flushControlProgress();
   send({kind:'response',request_id:c.request_id,ok:true,result:{...current(),request_id:c.request_id}});
  }catch{send({kind:'response',request_id:c?.request_id,ok:false,error:'CONTROL_REJECTED_OR_FAILED'});}finally{controlDeadline=null;}});return;
 }
 if(m.type==='engineDisconnected'){
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('ENGINE_DISCONNECTED'));}pending.clear();engine={};
  notifications=notifications.then(()=>core.notify({type:'error',code:'ENGINE_DISCONNECTED',retryable:true})).catch(()=>{});return;
 }
 if(!['playing','paused','progress','ended','stopped','error'].includes(m.type))return;
 if(m.type==='progress')engine={...engine,position_sec:m.position_sec,duration_sec:m.duration_sec};
 const safe=m.type==='progress'?{type:m.type,position_sec:m.position_sec,duration_sec:m.duration_sec??null}:m.type==='error'?{type:'error',code:'ENGINE_PLAYBACK_FAILED',retryable:false}:{type:m.type};
 notifications=notifications.then(()=>core.notify(safe)).catch(()=>{if(!error){error={code:'EVENT_PIPELINE_FAILED',retryable:false};send({kind:'fatal',result:current()});}});
});
try{await core.open(request);writeFileSync(process.env.LUMORA_P1_OPEN_RESULT,JSON.stringify({schemaVersion:1,request_id:request.request_id,session_id:core.session.session_id,context:request.context}));}
catch{if(!error){error={code:'ENGINE_OPEN_FAILED',retryable:false};send({kind:'fatal',result:current()});}}
await closed;
for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('ENGINE_DISCONNECTED'));}pending.clear();
await controls;await notifications;await core.close().catch(()=>{});
