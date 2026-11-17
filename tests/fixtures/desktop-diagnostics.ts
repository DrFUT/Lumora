import {test as base,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
export {expect};export type {Page} from '@playwright/test';
export const test=base.extend<{startupDiagnostics:void}>({
 context:async({context,playwright,baseURL},use,info)=>{
  if(process.env.LUMORA_DESKTOP_PERSISTENT_PROFILE==='1'){
   const isolated=await playwright.chromium.launchPersistentContext(info.outputPath('isolated-profile'),{headless:true,baseURL,viewport:{width:1280,height:720}});
   try{await use(isolated)}finally{await isolated.close()}
  }else await use(context);
 },
 startupDiagnostics:[async({page,context},use,info)=>{
  const events:any[]=[];const started=Date.now();
  const record=(type:string,detail:any)=>events.push({ms:Date.now()-started,type,detail});
  page.on('pageerror',e=>record('pageerror',e.stack));
  page.on('console',m=>{if(m.type()==='error')record('console',m.text());});
  page.on('requestfailed',r=>record('requestfailed',{url:r.url().split('?')[0],error:r.failure()}));
  page.on('response',r=>{if(/\.(js|css)(?:$|\?)/.test(r.url()))record('response',{url:r.url(),status:r.status()});});
  await context.addInitScript(()=>{
   const g=window as any;g.__startupTrace=[];
   const record=(type:string,detail:any)=>g.__startupTrace.push({ms:performance.now(),type,detail});
   addEventListener('DOMContentLoaded',()=>record('domcontentloaded',document.readyState));
   addEventListener('load',()=>record('load',document.readyState));
   addEventListener('error',e=>record('error',e.message));
   addEventListener('unhandledrejection',e=>record('rejection',String(e.reason)));
   document.addEventListener('visibilitychange',()=>record('visibility',document.visibilityState));
   new MutationObserver(()=>{if(document.body){const c=document.body.className;if(c!==g.__lastBody){g.__lastBody=c;record('body',c)}}}).observe(document,{subtree:true,attributes:true,attributeFilter:['class'],childList:true});
  });
  const poll=setInterval(()=>{void page.evaluate(()=>({ms:performance.now(),body:document.body?.className,ready:document.readyState,visibility:document.visibilityState,nav:document.querySelector('#navLinks')?.childElementCount,init:typeof (window as any).init,mock:typeof (window as any).MOCK})).then(s=>record('sample',s)).catch(()=>{});},3000);
  await use();clearInterval(poll);
  const state=await page.evaluate(()=>{
   const variable=(name:string)=>{try{return (0,eval)(name)}catch(e){return String(e)}};
   return {trace:(window as any).__startupTrace,body:document.body?.className,ready:document.readyState,visibility:document.visibilityState,initType:typeof (window as any).init,mock:variable('typeof MOCK'),hero:variable('typeof heroList'),resources:performance.getEntriesByType('resource').map((e:any)=>({name:e.name,duration:e.duration,size:e.transferSize})),scripts:Array.from(document.scripts).map(s=>s.src)};
  }).catch(e=>({error:String(e)}));
  writeFileSync(info.outputPath('startup-diagnostic.json'),JSON.stringify({test:info.title,status:info.status,worker:info.workerIndex,events,state},null,2));
 },{auto:true}]
});
