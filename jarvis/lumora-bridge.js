export async function navigationStillActive(active,deadline){ if(Date.now()>deadline)return false; try{return !!(await active()) && Date.now()<=deadline;}catch{return false;} }
// Main-window bridge to the formal navigation facade. No access to private UI state.
import {action,native} from './client.js';
if(native){
 let dispose=()=>{},timer,offNavigation,stopped=false;
 const publish=()=>action('context_publish',{state:window.LumoraNavigation.getState()}).catch(()=>{});
 async function start(){
  for(let i=0;i<100&&!window.LumoraNavigation;i++)await new Promise(r=>setTimeout(r,100));
  if(stopped||!window.LumoraNavigation)return;
  dispose=window.LumoraNavigation.subscribe(publish);
  offNavigation=await window.__TAURI__.event.listen('jarvis:navigate',async e=>{
   const {id,target,args,deadline}=e.payload;
   const guard=()=>navigationStillActive(()=>action("navigation_check",{id}),deadline);
   if(!await guard())return;
   try{await window.LumoraNavigation.navigate(target,{...(args||{}),__navigationGuard:guard});await publish();await action('navigation_ack',{id,ok:true});}
   catch{await action('navigation_ack',{id,ok:false});}
  });
  await publish();timer=setInterval(publish,15000);
 }
 addEventListener('beforeunload',()=>{stopped=true;dispose();clearInterval(timer);offNavigation?.();action('context_offline').catch(()=>{});},{once:true});
 void start();
}
