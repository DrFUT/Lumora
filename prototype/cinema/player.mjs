// Cinema consumes the main Lumora playback business port.
import {cinemaTitle} from './cinema-title.mjs';
export function createPlaybackBridge({invoke,onSnapshot=()=>{},uuid=()=>crypto.randomUUID()}) {
 let current={schemaVersion:1,session_id:null,state:'idle',context:null,engine:{}},revision=0;
 function accept(value){if(!value||value.schemaVersion!==1||typeof value.state!=='string')return false;current={...value,engine:value.engine||{}};revision++;onSnapshot(current);return true;}
 async function control(action,args={}){
  const session=current.session_id;if(!session)throw Error('session_missing');const before=revision;
  const result=await invoke('playback_control',{command:{schemaVersion:1,request_id:uuid(),session_id:session,action,args}});
  if(current.session_id!==session||result.session_id!==session)throw Error('stale_session');
  if(revision===before)accept(result);return result;
 }
 async function refresh(){const before=revision;const result=await invoke('playback_status');if(revision===before)accept(result);return current;}
 async function open(){
  const context=current.context;
  if(!context||![context.work_id,context.episode_id,context.media_file_id].some(id=>id!==null&&id!==undefined))throw Error('media_context_missing');
  const before=revision;
  if(typeof context.work_id==='number'&&!['movie','series','documentary','anime','variety','homevideo','other'].includes(context.work_kind))throw Error('media_context_kind_missing');
  const workId=context.work_id===null||context.work_id===undefined?null:(typeof context.work_id==='number'?`${context.work_kind}:${context.work_id}`:context.work_id);
  const result=await invoke('play_launch',{workId,episodeId:context.episode_id??null,mediaFileId:context.media_file_id??null});
  if(revision===before&&result.playback)accept(result.playback);return result;
 }
 return {accept,control,open,refresh,snapshot:()=>current};
}
if(typeof window!=='undefined'){
 const invoke=(name,args)=>window.__TAURI_INTERNALS__.invoke(name,args);
 let lastSession;
 const bridge=createPlaybackBridge({invoke,onSnapshot:value=>{
  window.p1Evidence={...value,mode:'interactive'};
  window.dispatchEvent(new CustomEvent('cinema-playback',{detail:window.p1Evidence}));
  if(lastSession!==value.session_id){lastSession=value.session_id;invoke('cinema_media').then(title=>{const node=document.getElementById('mediaTitle');if(node){const raw=String(title||'当前影片');node.textContent=cinemaTitle(raw);node.title=raw;}}).catch(()=>{});}
 }});
 window.CinemaPlayback=bridge;
 let disposed=false,polling=false,unlisten=null;
 const report=error=>{const node=document.getElementById('cinemaError');if(node)node.textContent=String(error?.message||error);};
 try{unlisten=await window.__TAURI__.event.listen('lumora-playback-state',event=>{if(!disposed)bridge.accept(event.payload);});}catch(error){report(error);}
 try{await bridge.refresh();}catch(error){report(error);}
 const timer=setInterval(async()=>{if(disposed||polling)return;polling=true;try{await bridge.refresh();}catch(error){report(error);}finally{polling=false;}},500);
 window.addEventListener('pagehide',()=>{disposed=true;clearInterval(timer);unlisten?.();},{once:true});
}
