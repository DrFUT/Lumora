// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — existing Player session and poll loop.
import {createControlsState} from './controls-state.mjs';
import {createHoldKeys} from './hold-keys.mjs';
import {icon} from './cinema-icons.mjs';
import {buildVideoInfo,metricText} from './video-info.mjs';
import {volumeFromWheel,volumeFromKey} from './volume-step.mjs';
import {cinemaTitle} from './cinema-title.mjs';
const $=id=>document.getElementById(id),root=$('cinema');
const invoke=(name,args)=>window.__TAURI_INTERNALS__.invoke(name,args);
const abort=new AbortController(),signal=abort.signal;
let current=null,menu=null,dragging=false,disposed=false,previousVolume=100,infoTimer=null,infoLoaded=false,infoPending=false,infoEpoch=0,mediaFilename='当前影片';
let overlayTail=Promise.resolve(),overlayEpoch=0,overlayTimer=null,nativeUnlisten=null;
const errors=[],transitions=[];
const fail=error=>{const message=String(error?.message||error);$('cinemaError').textContent=message;errors.push(message);if(errors.length>30)errors.shift();};
const on=(target,type,handler,options={})=>target.addEventListener(type,handler,{...options,signal});
const run=action=>Promise.resolve().then(action).catch(fail);
const labels={idle:'就绪',opening:'正在打开',playing:'播放中',paused:'已暂停',buffering:'缓冲中',seeking:'正在跳转',ended:'播放结束',stopped:'已停止',error:'播放失败'};
const setText=(element,value)=>{if(element.textContent!==value)element.textContent=value;};
const setIcon=(id,name)=>{if($(id).dataset.icon!==name){$(id).dataset.icon=name;$(id).innerHTML=icon(name);}};
for(const [id,name]of [['cinemaMinimize','minimize'],['cinemaWindowMaximize','maximize'],['cinemaClose','close'],['cinemaPrevious','previous'],['cinemaNext','next'],['cinemaMute','volume'],['cinemaInfo','info'],['cinemaSettings','settings'],['cinemaFullscreen','fullscreen'],['cinemaAudio','audio'],['cinemaSubtitle','subtitle']])setIcon(id,name);
function syncOverlay(visible){
 const epoch=++overlayEpoch;clearTimeout(overlayTimer);
 const apply=()=>{overlayTail=overlayTail.then(async()=>{if(disposed||epoch!==overlayEpoch)return;await invoke('cinema_overlay',{visible});}).catch(fail);};
 if(visible)apply();else overlayTimer=setTimeout(apply,190);
}
const controls=createControlsState({playback:'opening',onChange:({state,visible})=>{
 root.classList.toggle('cinema-hidden',!visible);root.dataset.controlState=state;
 transitions.push({state,at:performance.now()});if(transitions.length>80)transitions.shift();syncOverlay(visible);
}});
async function command(action,args={},expected=current?.session_id){
 if(disposed||!expected||current?.session_id!==expected)throw Error('stale_session');
 const api=window.CinemaPlayback;if(!api)throw Error('player_bridge_not_ready');
 if(action==='seekBy'){const snapshot=await api.control('queryState');if(snapshot.session_id!==expected)throw Error('stale_session');return api.control('seek',{position_sec:Math.max(0,Math.min(snapshot.engine?.duration_sec||Infinity,(snapshot.engine?.position_sec||0)+args.delta))});}
 return api.control(action,args);
}
const boosts=createHoldKeys({session:()=>current?.session_id,state:()=>current?.state||'idle',query:id=>command('queryState',{},id),command:(action,args,id)=>command(action,args,id),onError:fail,onBoost:active=>{root.classList.toggle('boosting',active);$('cinemaBoost').hidden=!active;}});
function time(value){if(!Number.isFinite(value))return'--:--';const total=Math.max(0,Math.floor(value)),hours=Math.floor(total/3600);return(hours?`${hours}:`:'')+`${String(Math.floor(total/60)%60).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`;}
function closeMenus(restoreFocus=false){const wasInfo=menu==='info';++infoEpoch;for(const id of ['cinemaAudioPopup','cinemaSubtitlePopup','cinemaSettingsPopup'])$(id).hidden=true;$('cinemaInfoPanelV2').setAttribute('aria-hidden','true');$('cinemaInfoPanelV2').inert=true;$('cinemaInfo').setAttribute('aria-expanded','false');if(wasInfo&&restoreFocus)$('cinemaInfo').focus({preventScroll:true});if(infoTimer!==null){clearInterval(infoTimer);infoTimer=null;}for(const id of ['cinemaAudio','cinemaSubtitle','cinemaSettings'])$(id).setAttribute('aria-expanded','false');menu=null;controls.update({menu:false});}
function renderVideoInfo(){const info=buildVideoInfo(current,mediaFilename),metric=value=>metricText(value,infoLoaded),display=value=>value??'不可用',setValue=(id,value,fallback=display)=>{const element=$(id);setText(element,fallback(value));element.dataset.state=value===null?'unavailable':'available';};for(const [id,value]of Object.entries({cinemaInfoFilenameV2:info.filename,cinemaInfoTimelineV2:info.timeline,cinemaInfoResolutionV2:info.resolution,cinemaInfoAspectV2:info.aspect,cinemaInfoVideoCodecV2:info.videoCodec,cinemaInfoFpsMediaV2:info.fps,cinemaInfoAudioCodecV2:info.audioCodec,cinemaInfoAudioOutputV2:info.audioOutput,cinemaInfoAudioTracksV2:info.audioTracks===null?null:`${info.audioTracks}`,cinemaInfoSubtitleTracksV2:info.subtitleTracks===null?null:`${info.subtitleTracks}`,cinemaInfoDecoderV2:info.advancedDecoder,cinemaInfoVideoOutputV2:info.advancedVideoOutput,cinemaInfoPixelFormatV2:info.advancedPixelFormat,cinemaInfoAudioOutputAdvancedV2:info.audioDevice,cinemaInfoSpeedV2:info.speed,cinemaInfoDecoderPerformanceV2:info.advancedDecoder,cinemaInfoAudioDetailsV2:info.audioDetails,cinemaInfoSubtitleDetailsV2:info.subtitleDetails}))setValue(id,value);for(const [id,value]of Object.entries({cinemaInfoCpuV2:info.cpu,cinemaInfoGpuV2:info.gpu,cinemaInfoVramV2:info.vram,cinemaInfoFpsV2:info.fps,cinemaInfoBitrateV2:info.bitrate,cinemaInfoNetworkV2:info.network,cinemaInfoFramesV2:info.frames}))setValue(id,value,metric);const filename=$('cinemaInfoFilenameV2');filename.title=info.filename;}
async function refreshInfoStats(){if(menu!=='info'||disposed||!current?.session_id||infoPending)return;const epoch=infoEpoch;infoPending=true;try{await command('queryState',{include_runtime_stats:true});}catch(error){fail(error);}finally{infoPending=false;if(epoch===infoEpoch&&menu==='info'&&!disposed){infoLoaded=true;renderVideoInfo();}}}
async function toggleVideoInfo(){if(menu==='info'){closeMenus(true);return;}await boosts.cancel('menu');closeMenus();menu='info';infoLoaded=false;$('cinemaInfoAdvanced').open=false;$('cinemaInfoPanelV2').inert=false;$('cinemaInfoPanelV2').setAttribute('aria-hidden','false');$('cinemaInfo').setAttribute('aria-expanded','true');controls.update({menu:true});renderVideoInfo();refreshInfoStats();infoTimer=setInterval(refreshInfoStats,1000);$('cinemaInfoAdvanced').querySelector('summary').focus({preventScroll:true});}
async function openMenu(button,popup){if(menu===popup){closeMenus();return;}await boosts.cancel('menu');closeMenus();menu=popup;$(popup).hidden=false;$(button).setAttribute('aria-expanded','true');controls.update({menu:true});$(popup).querySelector('button:not(:disabled)')?.focus();}
function renderTracks(kind,tracks,selected){
 const popup=$(kind==='audio'?'cinemaAudioPopup':'cinemaSubtitlePopup');
 const signature=JSON.stringify([tracks,selected]);if(popup.dataset.signature===signature)return;popup.dataset.signature=signature;popup.replaceChildren();
 const add=(label,id,checked,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(checked));b.dataset.trackId=id===null?'off':String(id);on(b,'click',()=>run(async()=>{await command('selectTrack',{track_type:kind,track_id:id});closeMenus();}));popup.append(b);};
 if(kind==='sub')add('关闭字幕',null,selected==='no'||selected===null);
 for(const t of tracks)add(t.title||t.lang||`${kind==='audio'?'音轨':'字幕'} ${t.id}`,Number(t.id),!!t.selected);
 if(!tracks.length)add(kind==='audio'?'无可用音轨':'无内嵌字幕',null,false,true);
}
function render(snapshot){
 if(disposed||!snapshot||snapshot.mode==='initializing')return;
 const old=current;current=snapshot;
 if(old&&(old.session_id!==snapshot.session_id||old.state==='playing'&&snapshot.state!=='playing'))boosts.cancel('playback-change');
 controls.update({playback:snapshot.state});
 const e=snapshot.engine||{},active=!!snapshot.session_id&&!['idle','opening','ended','stopped','error'].includes(snapshot.state);
 renderVideoInfo();
 setText($('cinemaStatus'),labels[snapshot.state]||snapshot.state||'就绪');setText($('cinemaTime'),`${time(e.position_sec)} / ${time(e.duration_sec)}`);
 setIcon('cinemaPlay',snapshot.state==='playing'?'pause':'play');$('cinemaPlay').setAttribute('aria-label',snapshot.state==='playing'?'暂停':'播放');$('cinemaPlay').title=snapshot.state==='playing'?'暂停':'播放';
 $('cinemaSeek').disabled=!active;$('cinemaMute').disabled=!active;$('cinemaVolume').disabled=!active;
 $('cinemaSeek').max=String(e.duration_sec||1);if(!dragging)$('cinemaSeek').value=String(e.position_sec||0);
 if(document.activeElement!==$('cinemaVolume'))$('cinemaVolume').value=String(e.volume??100);
 setIcon('cinemaMute',e.volume===0?'mute':'volume');$('cinemaMute').setAttribute('aria-label',e.volume===0?'恢复音量':'静音');
 renderTracks('audio',(e.tracks||[]).filter(t=>t.type==='audio'),e.aid);renderTracks('sub',(e.tracks||[]).filter(t=>t.type==='sub'),e.sid);
}
async function togglePlay(){await boosts.cancel('pause');if(['ended','stopped','error'].includes(current?.state))return window.CinemaPlayback.open();return command(current?.state==='playing'?'pause':'play');}
async function setFullscreen(enabled){await invoke('p1_fullscreen',{enabled});$('cinemaFullscreen').setAttribute('aria-label',enabled?'退出全屏':'全屏');controls.activity('keyboard');}
async function toggleFullscreen(){const value=await invoke('cinema_window',{action:'query'});await setFullscreen(!value.fullscreen);}
async function mute(){const s=await command('queryState');const volume=s.engine?.volume??100;if(volume>0){previousVolume=volume;await command('setVolume',{volume:0});}else await command('setVolume',{volume:previousVolume});}
async function keyDown(e){
 if(e.key==='Escape'){e.preventDefault();if(menu){closeMenus(true);return;}const value=await invoke('cinema_window',{action:'query'});if(value.fullscreen)await setFullscreen(false);return;}
 if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
 if(e.key==='Tab'){controls.update({keyboard:true});controls.activity('keyboard');return;}
 if(menu)return;
 if(e.target?.closest?.('input,select,textarea,[contenteditable="true"],[role="menu"]')||e.key===' '&&e.target?.closest?.('button'))return;
 const key=e.key.toLowerCase();if(![' ','arrowleft','arrowright','arrowup','arrowdown','f','m'].includes(key))return;
 e.preventDefault();controls.activity('keyboard');
 if(key==='arrowleft'||key==='arrowright'){boosts.down(e.key,e.repeat);return;}if(e.repeat)return;
 if(key===' ')await togglePlay();else if(key==='f')await toggleFullscreen();else if(key==='m')await mute();else{const s=await command('queryState');await command('setVolume',{volume:volumeFromKey(s.engine?.volume??100,key==='arrowup'?'ArrowUp':'ArrowDown')});}
}
// Prevent defaults synchronously; async operations then use the same event.
on(document,'keydown',e=>{if([' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape','f','F','m','M'].includes(e.key)&&!e.target?.closest?.('input,select,textarea,button,[contenteditable="true"]'))e.preventDefault();run(()=>keyDown(e));});
on(window,'keyup',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))boosts.up(e.key);});
on(document,'pointermove',()=>controls.activity('pointer'),{passive:true});
on(document,'wheel',e=>{if(e.target.closest?.('#cinemaInfoPanelV2'))return;e.preventDefault();controls.activity('pointer');run(async()=>{const s=await command('queryState');await command('setVolume',{volume:volumeFromWheel(s.engine?.volume??100,-e.deltaY)});});},{passive:false});
for(const area of [document.querySelector('.cinema-top'),$('cinemaControls')]){on(area,'pointerenter',()=>controls.update({hover:true}));on(area,'pointerleave',()=>controls.update({hover:false}));}
on(document.querySelector('.cinema-top'),'pointerdown',e=>{if(e.button===0&&!e.target.closest('button'))run(()=>invoke('cinema_window',{action:'drag'}));});
on(window,'cinema-playback',e=>render(e.detail));
on($('cinemaPlay'),'click',()=>run(togglePlay));
on($('cinemaMinimize'),'click',()=>run(()=>invoke('cinema_window',{action:'minimize'})));
on($('cinemaWindowMaximize'),'click',()=>run(async()=>{const value=await invoke('cinema_window',{action:'query'});await invoke('cinema_window',{action:value.maximized?'restore':'maximize'});}));
on($('cinemaClose'),'click',()=>run(async()=>{await boosts.cancel('close');await invoke('p1_close');}));on($('cinemaFullscreen'),'click',()=>run(toggleFullscreen));on($('cinemaMute'),'click',()=>run(mute));
on($('cinemaInfo'),'click',()=>run(toggleVideoInfo));
for(const [button,popup]of [['cinemaAudio','cinemaAudioPopup'],['cinemaSubtitle','cinemaSubtitlePopup'],['cinemaSettings','cinemaSettingsPopup']])on($(button),'click',()=>run(()=>openMenu(button,popup)));
setText($('cinemaSettingsPopup'),'Space 播放/暂停 · ←/→ ±5 秒\n长按方向键 临时 2× · ↑/↓ 音量\nF 全屏 · M 静音 · Esc 返回');
on(document,'pointerdown',e=>{if(menu&&!e.target.closest('.cinema-menu')&&!e.target.closest('#cinemaInfoPanelV2')&&!e.target.closest('#cinemaInfo'))closeMenus();});
on($('cinemaSeek'),'pointerdown',e=>{dragging=true;controls.update({seeking:true});e.target.setPointerCapture(e.pointerId);});
const finishSeek=()=>{dragging=false;controls.update({seeking:false});};
on($('cinemaSeek'),'change',e=>run(async()=>{try{await command('seek',{position_sec:Number(e.target.value)});}finally{finishSeek();}}));
on($('cinemaSeek'),'pointerup',finishSeek);on($('cinemaSeek'),'pointercancel',finishSeek);on($('cinemaVolume'),'change',e=>run(()=>command('setVolume',{volume:Number(e.target.value)})));
async function dispose(){if(disposed)return;await boosts.dispose();disposed=true;clearTimeout(overlayTimer);if(infoTimer!==null)clearInterval(infoTimer);++overlayEpoch;controls.dispose();abort.abort();nativeUnlisten?.();}
window.cinemaEvidence={state:()=>controls.state,snapshot:()=>({state:controls.state,session:current?.session_id,playback:current?.state,boosting:root.classList.contains('boosting'),disposed,errors:[...errors],transitions:[...transitions]}),dispose};
on(window,'pagehide',()=>{dispose();});
try{nativeUnlisten=await window.__TAURI__.event.listen('cinema-native',event=>{const data=event.payload;if(disposed)return;if(data.kind==='activity'){controls.update({focused:true});controls.activity('pointer');}else if(data.kind==='focus'){controls.update({focused:!!data.focused});if(!data.focused){finishSeek();boosts.cancel('blur');}}else if(data.kind==='key'){if(data.down)document.dispatchEvent(new KeyboardEvent('keydown',{key:data.key,repeat:!!data.repeat,bubbles:true,cancelable:true}));else window.dispatchEvent(new KeyboardEvent('keyup',{key:data.key}));}else if(data.kind==='wheel'){controls.activity('pointer');run(async()=>{const s=await command('queryState');await command('setVolume',{volume:volumeFromWheel(s.engine?.volume??100,data.delta)});});}});}catch(error){fail(error);}
invoke('cinema_media').then(title=>{let label=String(title||'当前影片');for(let i=0;i<3;i++){try{const decoded=decodeURIComponent(label);if(decoded===label)break;label=decoded;}catch{break;}}mediaFilename=label;setText($('mediaTitle'),cinemaTitle(label));$('mediaTitle').title=label;renderVideoInfo();}).catch(fail);render(window.CinemaPlayback?.snapshot());
