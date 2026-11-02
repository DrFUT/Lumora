import { trackSelectModel } from './track-select-model.mjs';
const invoke=window.__TAURI_INTERNALS__.invoke;
const $=id=>document.getElementById(id);
const labels={idle:'就绪',opening:'正在打开',playing:'播放中',paused:'已暂停',buffering:'正在缓冲',seeking:'正在跳转',ended:'播放结束',stopped:'已停止',error:'播放失败'};
let session=null,state='idle',engine={},lastError=null,epoch=0,fullscreen=false,polling=false,busy=false;
const interactions=[];
const editingRanges=new Set();
window.p1Evidence={schemaVersion:1,mode:'initializing',interactions};
const time=value=>{if(!Number.isFinite(value))return '--:--';const n=Math.floor(value);return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`;};
const terminal=()=>['ended','stopped','error'].includes(state);
function render(){
 $('status').textContent=labels[state]??state;
 if(state==='error')$('error').textContent=`播放失败${lastError?.code?'：'+lastError.code:''}。可显式重新打开或关闭窗口。`;
  $('open').textContent=terminal()?'重新打开':'打开媒体';
 $('open').disabled=busy||!!session&&!terminal();
 const active=!!session&&!terminal()&&state!=='opening';
 for(const id of ['play','pause','stop','seek','volume'])$(id).disabled=!active||busy;
 $('play').disabled=$('play').disabled||state==='playing';$('pause').disabled=$('pause').disabled||state==='paused';
 $('seek').max=String(engine.duration_sec||1);
 if(!editingRanges.has('seek'))$('seek').value=String(engine.position_sec||0);
 if(!editingRanges.has('volume'))$('volume').value=String(engine.volume??100);
 $('volumeValue').textContent=`${Math.round(engine.volume??100)}%`;
 $('time').textContent=`${time(engine.position_sec??0)} / ${time(engine.duration_sec)}`;
  renderTrackSelect('audioTrack','audio','无音轨');
  renderTrackSelect('subtitleTrack','sub','关闭字幕');
 $('fullscreen').textContent=fullscreen?'退出全屏':'全屏';
 window.p1Evidence={schemaVersion:1,mode:'interactive',session_id:session?.session_id,state,engine,error:lastError,fullscreen,interactions};
}
function renderTrackSelect(id,type,emptyLabel){
 const select=$(id),model=trackSelectModel(engine.tracks,type),active=!!session&&!terminal()&&state!=='opening';
 const signature=JSON.stringify(model.options);
 if(select.dataset.options!==signature){
  select.replaceChildren(new Option(emptyLabel,''));
  for(const option of model.options)select.append(new Option(option.label,option.value));
  select.dataset.options=signature;
 }
 select.value=model.value;
 select.disabled=!active||busy||model.options.length===0;
}
async function record(item){if(await invoke('p1_integrated'))return;interactions.push({...item,at_utc:new Date().toISOString()});if(interactions.length>128)interactions.splice(0,interactions.length-128);await invoke('p1_frontend_result',{result:JSON.stringify(window.p1Evidence)});}
async function control(action,args={}){
 if(!session)throw new Error('session_missing');
 const current=epoch;
 const result=await invoke('p1_control',{command:{schemaVersion:1,request_id:crypto.randomUUID(),session_id:session.session_id,action,args}});
 if(current===epoch&&result.session_id===session.session_id){state=result.state;engine=result.engine;lastError=result.error;render();}
 return result;
}
async function open(){
 const current=++epoch,requestId=crypto.randomUUID();busy=true;state='opening';session=null;engine={};lastError=null;$('error').textContent='';render();
 try{
  await invoke('p1_open_playback',{schemaVersion:1,requestId});
  for(let i=0;i<40;i++){
   try{const value=await invoke('p1_session');if(value.request_id===requestId){session=value;break;}}catch{}
   await new Promise(resolve=>setTimeout(resolve,150));
  }
  if(!session||current!==epoch)throw new Error('session_not_ready');
  await control('queryState');
 }catch(error){state='error';throw error;}finally{busy=false;render();}
}
function bind(id,action){$(id).addEventListener('click',async event=>{
 try{await action(event);render();await record({control:id,trusted:event.isTrusted,ok:true,session_id:session?.session_id,state});}
 catch(error){$('error').textContent=`操作失败：${String(error)}`;render();await record({control:id,trusted:event.isTrusted,ok:false});}
});}
const interactive=await invoke('p1_mode');
if(!interactive){
 window.p1Evidence.mode='legacy-check';
 const {runLegacyCheck}=await import('./legacy-check.mjs');await runLegacyCheck();
}else{
 render();
 if(await invoke('p1_integrated')){document.title='Lumora Player';document.querySelector('header>span:not(#status)').hidden=true;$('ipc').textContent='';try{await open();}catch(error){$('error').textContent=String(error);}}
 bind('open',open);bind('play',()=>control('play'));bind('pause',()=>control('pause'));bind('stop',()=>control('stop'));
 bind('fullscreen',async()=>{fullscreen=await invoke('p1_fullscreen',{enabled:!fullscreen});});
 bind('close',async event=>{await record({control:'close',trusted:event.isTrusted,source:'click-handler-entered'});await invoke('p1_close');});
 for(const [id,action,key] of [['seek','seek','position_sec'],['volume','setVolume','volume']]){
  $(id).addEventListener('pointerdown',()=>editingRanges.add(id));
  $(id).addEventListener('pointercancel',()=>{editingRanges.delete(id);render();});
  $(id).addEventListener('change',async event=>{
   const value=Number(event.target.value);
   try{await control(action,{[key]:value});await record({control:id,trusted:event.isTrusted,ok:true,value,session_id:session.session_id});}
   catch(error){$('error').textContent=`操作失败：${String(error)}`;await record({control:id,trusted:event.isTrusted,ok:false});}
   finally{editingRanges.delete(id);render();}
  });
  $(id).addEventListener('pointerup',()=>setTimeout(()=>{editingRanges.delete(id);render();},0));
 }
  for(const [id,type] of [['audioTrack','audio'],['subtitleTrack','sub']])$(id).addEventListener('change',async event=>{
   const trackId=Number(event.target.value);
   const selectedId=event.target.value===''&&type==='sub'?null:trackId;
   if(selectedId!==null&&(!Number.isSafeInteger(selectedId)||selectedId<=0))return;
   try{await control('selectTrack',{track_type:type,track_id:selectedId});await record({control:id,track_type:type,trusted:event.isTrusted,ok:true,track_id:selectedId,session_id:session.session_id});}
   catch(error){$('error').textContent=`操作失败：${String(error)}`;await record({control:id,track_type:type,trusted:event.isTrusted,ok:false,track_id:selectedId});}
   finally{render();}
  });
 document.addEventListener('keydown',async event=>{if(event.key==='Escape'&&fullscreen){fullscreen=await invoke('p1_fullscreen',{enabled:false});render();}});
 const timer=setInterval(async()=>{
  if(!session||polling||busy)return;polling=true;
  try{await control('queryState');}catch{$('error').textContent='状态连接中断，可关闭窗口后显式重开。';}finally{polling=false;}
 },500);
 window.addEventListener('beforeunload',()=>clearInterval(timer));
}
