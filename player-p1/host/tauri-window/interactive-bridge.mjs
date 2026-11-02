// Interactive UI -> Rust -> Core.control -> fixed engine pipe -> libmpv.
// The same Core/EventBridge/receipt transaction remains the business boundary.
import { createInterface } from 'node:readline';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PlayerCore } from '../../core/player-core.mjs';
import { EventBridge } from '../../events/event-bridge.mjs';
import { EventReceiptStore } from '../../integration/event-receipt-store.mjs';
import { validateCommand } from '../../../player-p0/contracts/protocol.mjs';
import {validateExactRequest} from '../../integration/exact-history-projection.mjs';

const root=resolve(import.meta.dirname,'../..');
function local(name){const path=resolve(process.env[name]??'');const rel=relative(resolve(root,'evidence/local'),path);if(!rel||rel.startsWith('..')||/^[A-Za-z]:/.test(rel))throw new Error('P1_LOCAL_PATH_REQUIRED');mkdirSync(dirname(path),{recursive:true});return path;}
const receipts=new EventReceiptStore(local('LUMORA_P1_BRIDGE_DB'),{exactHistory:true});
const bridge=new EventBridge({receipts});
const eventFile=local('LUMORA_P1_BRIDGE_EVENTS'),resultFile=local('LUMORA_P1_BRIDGE_RESULT');
const request=JSON.parse(readFileSync(local('LUMORA_P1_BRIDGE_REQUEST'),'utf8'));
request.request_id=process.env.LUMORA_P1_OPEN_REQUEST_ID??request.request_id;
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const pending=new Map();let snapshot={},lastError=null,fatalError=null,historySaved=false,notifications=Promise.resolve(),controls=Promise.resolve(),failed=false;
const current=()=>({schemaVersion:1,session_id:core.session?.session_id,context:core.session?.context,state:fatalError?'error':core.state,engine:snapshot,error:fatalError??lastError,history_saved:historySaved});
function fail(code){
 if(fatalError)return;failed=true;fatalError={code,retryable:false};
 send({kind:'fatal',result:current()});
 for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error(code));}pending.clear();
}
function engineCommand(action,args={}){
 const request_id=randomUUID();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(request_id);reject(new Error('ENGINE_RESPONSE_TIMEOUT'));},6500);
  pending.set(request_id,{resolve,reject,timer});send({kind:'engine_command',request_id,action,args});
 });
}
const accepted=[];
const core=new PlayerCore({engine:{async open(){await engineCommand('open');},async control(command){return engineCommand(command.action,command.args);},async dispose(){}},history:{async recordStarted(){}},onEvent:async event=>{
 if(fatalError)throw new Error(fatalError.code);
 let receipt;
 try{receipt=await bridge.accept(event);}catch{fail('HISTORY_WRITE_FAILED');throw new Error('HISTORY_WRITE_FAILED');}
 accepted.push({type:event.type,sequence:event.sequence,event_id:event.event_id,status:receipt.status});
 if(accepted.length>256)accepted.splice(0,accepted.length-256);
 if(event.type==='started')historySaved=true;
 try{
  const journal=process.env.LUMORA_P1_JOURNAL_FAULT==='1'&&event.type==='started'?dirname(eventFile):eventFile;
  appendFileSync(journal,JSON.stringify(event)+'\n');
 }catch{fail('EVENT_JOURNAL_FAILED');throw new Error('EVENT_JOURNAL_FAILED');}
 if(event.type==='error')lastError=event.payload;
 send({kind:'state',session_id:event.session_id,state:core.state,sequence:event.sequence,result:current()});
}});
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
const closed=new Promise(resolve=>input.once('close',resolve));
input.on('line',line=>{
 if(line.length>65536)return;
 let message;try{message=JSON.parse(line);}catch{return;}
 if(message.type==='commandResult'){
  const item=pending.get(message.request_id);if(!item)return;
  pending.delete(message.request_id);clearTimeout(item.timer);snapshot=message.snapshot??snapshot;
  if(message.ok)item.resolve(snapshot);else item.reject(new Error('ENGINE_COMMAND_FAILED'));return;
 }
 if(message.kind==='control'){
  const command=message.command;
  controls=controls.then(async()=>{
   try{
    if(fatalError){if(command.action!=='queryState')throw new Error('SESSION_FAILED');}
    validateCommand(command,{activeSession:core.session?.session_id,duration:snapshot.duration_sec??null});
    await notifications;
    const terminal=['ended','stopped','error'].includes(core.state);
    if(command.action==='queryState' && (terminal||fatalError)){}else await core.control(command);
    await notifications;
    send({kind:'response',request_id:command.request_id,ok:true,result:{...current(),request_id:command.request_id}});
   }catch{send({kind:'response',request_id:command?.request_id,ok:false,error:'CONTROL_REJECTED_OR_FAILED'});}
  });return;
 }
 if(message.type==='engineDisconnected'){
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('ENGINE_DISCONNECTED'));}pending.clear();
   snapshot={};
  notifications=notifications.then(()=>core.notify({type:'error',code:'ENGINE_DISCONNECTED',retryable:true})).catch(()=>{if(!fatalError)fail('EVENT_PIPELINE_FAILED');});return;
 }
 if(!['playing','paused','progress','ended','stopped','error'].includes(message.type))return;
 const safe=message.type==='progress'?{type:'progress',position_sec:message.position_sec,duration_sec:message.duration_sec}:message.type==='error'?{type:'error',code:'ENGINE_PLAYBACK_FAILED',retryable:false}:{type:message.type,...(message.type==='stopped'?{reason:'user'}:{})};
 notifications=notifications.then(()=>core.notify(safe)).catch(()=>{if(!fatalError)fail('EVENT_PIPELINE_FAILED');});
});
try{
 validateExactRequest(local('LUMORA_P1_BRIDGE_DB'),request);
 await core.open(request);
}catch(error){if(!fatalError)fail(['HISTORY_CONTEXT_MISMATCH','MEDIA_LOCATION_MISMATCH'].includes(error.message)?error.message:'ENGINE_OPEN_FAILED');}
writeFileSync(local('LUMORA_P1_OPEN_RESULT'),JSON.stringify({schemaVersion:1,request_id:request.request_id,session_id:core.session?.session_id,context:request.context}));
await closed;
for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('ENGINE_DISCONNECTED'));}pending.clear();
await controls;await notifications;
 if(!fatalError&&!['ended','stopped','error'].includes(core.state)){snapshot={};await core.notify({type:'error',code:'ENGINE_DISCONNECTED',retryable:true}).catch(()=>fail('EVENT_PIPELINE_FAILED'));}
if(!fatalError)await core.close().catch(()=>{failed=true;});
const finalResult=JSON.stringify({schemaVersion:1,session_id:core.session?.session_id,state:current().state,error:current().error,history_saved:historySaved,exact_history:true,accepted_tail:accepted,receipt_count:receipts.count(core.session?.session_id),history:receipts.history(),failed},null,2);
writeFileSync(resultFile,finalResult);
writeFileSync(resolve(dirname(resultFile),`bridge-result-${core.session?.session_id}.json`),finalResult);
receipts.close();process.exitCode=failed?2:0;
