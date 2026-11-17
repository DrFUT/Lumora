// Native desktop input only. CDP observes DOM/engine; it does not dispatch inputs.
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
export async function cinemaNative({app,controls,rawState,invoke,check,until,out,action}){
 const events=[];const save=()=>writeFileSync(join(out,'native-input.json'),JSON.stringify(events,null,2));
 let target;
 function native(args){
  const r=spawnSync('powershell.exe',['-NoProfile','-File',resolve('tools/integration-stage15-window.ps1'),'-TargetProcessId',String(app.pid),'-WindowHandle',String(target),...args],{windowsHide:true,encoding:'utf8'});
  const event={at:new Date().toISOString(),args,exitCode:r.status,result:r.status===0?JSON.parse(r.stdout):null,error:r.stderr};events.push(event);save();
  if(r.status!==0)throw Error('Native input refused: '+r.stderr);return event.result;
 }
 const initial=spawnSync('powershell.exe',['-NoProfile','-File',resolve('tools/integration-stage15-window.ps1'),'-TargetProcessId',String(app.pid),'-WindowHandle',String((await rawState()).host_hwnd)],{windowsHide:true,encoding:'utf8'});
 const topology=JSON.parse(initial.stdout);writeFileSync(join(out,'window-topology.json'),JSON.stringify(topology,null,2));
 const overlay=topology.owned.find(w=>w.pid===app.pid&&w.title==='Lumora Cinema Controls'&&w.owner===topology.target.hwnd);
 check('Cinema controls are an owned same-PID top-level window',!!overlay);target=overlay.hwnd;
 let focus=native(['-Activate']);if(focus.after.pid!==app.pid||![target,topology.target.hwnd].includes(focus.after.hwnd))throw Error('Foreground remains outside owned host/controls; native inputs stopped');check('actual foreground belongs to host/controls pair',true,{foreground:focus.after,target,host:topology.target.hwnd});
 const move=async(x=.51,y=.49)=>{native(['-Action','move','-X',String(x-.015),'-Y',String(y)]);return native(['-Action','move','-X',String(x),'-Y',String(y)]);};
 async function point(selector){const b=await controls.locator(selector).boundingBox();if(!b)throw Error('No visible native target '+selector);const vp=await controls.evaluate(()=>({w:innerWidth,h:innerHeight}));return {x:(b.x+b.width/2)/vp.w,y:(b.y+b.height/2)/vp.h,b,vp};}
 async function click(selector){await move();await until(async()=>!(await controls.locator('#cinema').getAttribute('class')).includes('cinema-hidden'),'native reveal');let p=await point(selector);native(['-Action','move','-X',String(p.x),'-Y',String(p.y)]);await new Promise(r=>setTimeout(r,250));p=await point(selector);native(['-Action','click','-X',String(p.x),'-Y',String(p.y)]);}
 const key=async code=>native(['-Action','key','-Key',String(code)]);
 await key(32);await until(async()=>(await rawState()).engine.pause===true,'initial native keyboard pause');check('native hidden-player keyboard pauses actual video',true);await click('#cinemaPlay');await until(async()=>(await rawState()).engine.pause===false,'initial native click resume');check('native mouse resumes actual video',true);
 await move();await click('#cinemaPlay');await until(async()=>(await rawState()).engine.pause===true,'native pause');check('native Cinema pause',true);
 await click('#cinemaPlay');await until(async()=>(await rawState()).engine.pause===false,'native resume');check('native Cinema resume',true);
 await click('#cinemaInfo');await until(async()=>await controls.locator('#cinemaInfo').getAttribute('aria-expanded')==='true','native info');check('native information panel actual resolution',(await controls.locator('#cinemaInfoResolutionV2').textContent()).includes('960'));await controls.screenshot({path:join(out,'native-cinema-info.png')});await key(27);await until(async()=>await controls.locator('#cinemaInfo').getAttribute('aria-expanded')==='false','info Escape');check('native Escape closes info',true);
 await click('#cinemaMute');await until(async()=>(await rawState()).engine.volume===0,'native mute');check('native mute',true);await click('#cinemaMute');await until(async()=>(await rawState()).engine.volume>0,'native unmute');check('native unmute',true);const volumeSlider=await point('#cinemaVolume');native(['-Action','drag','-X',String((volumeSlider.b.x+volumeSlider.b.width*.85)/volumeSlider.vp.w),'-Y',String(volumeSlider.y),'-EndX',String((volumeSlider.b.x+volumeSlider.b.width*.4)/volumeSlider.vp.w)]);await until(async()=>Math.abs((await rawState()).engine.volume-40)<=3,'native volume slider');check('native volume slider changes actual engine',true);
 await move();const seek=await point('#cinemaSeek');const start=(seek.b.x+seek.b.width*.12)/seek.vp.w,end=(seek.b.x+seek.b.width*.38)/seek.vp.w;native(['-Action','drag','-X',String(start),'-Y',String(seek.y),'-EndX',String(end)]);await until(async()=>Math.abs((await rawState()).engine.position_sec-34.2)<4,'native drag seek');check('native progress dragging seeks real video',true);
 await click('#cinemaFullscreen');await until(async()=>(await invoke('cinema_window',{action:'query'},controls)).fullscreen,'native fullscreen');check('native fullscreen button',true);await key(27);await until(async()=>!(await invoke('cinema_window',{action:'query'},controls)).fullscreen,'native exit fullscreen');check('native Escape exits fullscreen',true);
 // Click empty video surface to leave slider/button DOM focus before shortcuts.
 await move();native(['-Action','click','-X','.5','-Y','.45']);await key(32);await until(async()=>(await rawState()).engine.pause===true,'native Space pause');await key(32);await until(async()=>(await rawState()).engine.pause===false,'native Space resume');check('native keyboard Space pause/resume',true);
 const volume=(await rawState()).engine.volume;await key(40);await until(async()=>(await rawState()).engine.volume===Math.max(0,volume-5),'native volume key');check('native keyboard volume changes engine',true);
 await move(.5,.4);await until(async()=>(await controls.locator('#cinema').getAttribute('class')).includes('cinema-hidden'),'actual auto hide',10000);check('Cinema automatically hides on native inactivity',true);await move(.52,.41);await until(async()=>!(await controls.locator('#cinema').getAttribute('class')).includes('cinema-hidden'),'actual native reveal');check('native mouse movement reveals Cinema',true);
 for(const mode of ['floating','hidden','embedded'])await action('mode',{mode});await action('open');await action('close');
 check('Assistant/Companion coexist with native Cinema',(await rawState()).state==='playing');
 await controls.screenshot({path:join(out,'native-cinema-final.png')});save();
}
