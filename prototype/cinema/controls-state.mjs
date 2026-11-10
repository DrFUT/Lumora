// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — one disposable idle timer, no polling.
export function createControlsState({clock=globalThis,idleMs=3000,playback='opening',onChange=()=>{}}={}){
 const flags={playback,focused:true,menu:false,seeking:false,hover:false,keyboard:false};let wanted=false,timer=null,disposed=false,state;
 const clear=()=>{if(timer!==null){clock.clearTimeout(timer);timer=null;}};
 const held=()=>flags.menu||flags.seeking||flags.hover||flags.keyboard||flags.playback!=='playing';
 function derive(){if(flags.menu)return 'MenuOpen';if(flags.playback==='paused')return 'Paused';if(!flags.focused&&flags.playback==='playing')return 'Hidden';if(flags.seeking)return 'Seeking';return held()||wanted?'Visible':'Hidden';}
 function emit(){const next=derive();if(next!==state){state=next;onChange({state,visible:state!=='Hidden'});}}
 function schedule(){clear();emit();if(!disposed&&flags.focused&&!held()&&wanted)timer=clock.setTimeout(()=>{timer=null;wanted=false;emit();},idleMs);}
 const api={get state(){return state;},get visible(){return state!=='Hidden';},get timerActive(){return timer!==null;},
  activity(source='pointer'){if(disposed||!flags.focused)return;if(source==='pointer')flags.keyboard=false;wanted=true;schedule();},
  update(patch){if(disposed||Object.entries(patch).every(([key,value])=>flags[key]===value))return;const before={...flags};Object.assign(flags,patch);if(patch.focused===false){flags.seeking=false;flags.hover=false;flags.keyboard=false;wanted=false;}else if(patch.focused===true&&before.focused===false)wanted=true;
   if(before.playback==='paused'&&flags.playback==='playing')wanted=true;
   if(['menu','seeking','hover','keyboard'].some(k=>before[k]&&!flags[k]))wanted=true;
   schedule();},
  dispose(){if(disposed)return;disposed=true;clear();}
 };emit();return api;
}
