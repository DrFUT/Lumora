import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL('D:/MyCinema/node_modules/playwright/index.mjs').href);
const root=process.cwd();
const exe=resolve(process.env.LUMORA_TEST_EXE||'output/integration/Lumora-Jarvis-1.1.2-dev-stage12-0d153c944b4b/app.exe');
const out=resolve(process.env.LUMORA_STARTUP_EVIDENCE||'output/playwright/stage14-native-startup');mkdirSync(out,{recursive:true});
const records=[];const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms){const end=Date.now()+ms;while(Date.now()<end){try{const v=await fn();if(v)return v;}catch{}await wait(100);}return null;}
for(let i=0;i<Number(process.env.LUMORA_STARTUP_RUNS||6);i++){
 const dir=resolve('.integration-runtime',`stage14-start-${i}-${randomUUID()}`);mkdirSync(dir,{recursive:true});
 const cdp=21500+i;const started=Date.now();let app,browser,main,errors=[];const nativeLog=[];let result={run:i+1,cdp,startedAt:new Date(started).toISOString(),status:'FAIL'};
 try{
  app=spawn(exe,[],{cwd:resolve(exe,'..'),windowsHide:true,env:{...process.env,LUMORA_APP_DATA_DIR:join(dir,'appdata'),LUMORA_DB_PATH:join(dir,'library.db'),JARVIS_TEST_DATA_DIR:join(dir,'jarvis'),WEBVIEW2_USER_DATA_FOLDER:join(dir,'webview'),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${cdp}`}});
  app.stdout.on('data',b=>nativeLog.push({ms:Date.now()-started,stream:'stdout',text:String(b)}));app.stderr.on('data',b=>{const s=String(b);nativeLog.push({ms:Date.now()-started,stream:'stderr',text:s});if(/error|panic|fail/i.test(s))errors.push(s.slice(0,1000));});
  const cdpReady=await until(async()=>{const r=await fetch(`http://127.0.0.1:${cdp}/json/list`);return r.ok;},60000);assert(cdpReady,'CDP timeout');
  browser=await chromium.connectOverCDP(`http://127.0.0.1:${cdp}`);
  main=await until(()=>browser.contexts()[0].pages().find(p=>p.url().endsWith('tauri.localhost/')),30000);assert(main,'main page timeout');
  main.on('pageerror',e=>errors.push('pageerror: '+e.message));main.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text())});
  await main.waitForFunction(()=>document.readyState==='complete',null,{timeout:30000});
  const body=await until(async()=>{const c=await main.locator('body').getAttribute('class');return c&&!c.includes('booting')?c:null;},30000);assert(body,'booting timeout');
  result.status='PASS';result.bodyClass=body;result.durationMs=Date.now()-started;result.pageUrl=main.url();result.frontend=await main.evaluate(()=>({navigation:performance.getEntriesByType('navigation').map(e=>e.toJSON()),resources:performance.getEntriesByType('resource').map(e=>({name:e.name,duration:e.duration})),jarvis:!!document.querySelector('#jarvisEmbedded')}));
 }catch(e){result.status='FAIL';result.error=String(e);result.durationMs=Date.now()-started;}
 result.errors=errors;result.nativeLog=nativeLog;records.push(result);console.log(`${result.status} run=${result.run} duration=${result.durationMs}ms`);
 try{if(main)await main.evaluate(()=>window.__TAURI__?.core?.invoke('jarvis_action',{op:'quit',args:{}}));}catch{}
 await wait(1200);if(app&&app.exitCode===null)app.kill();await browser?.close().catch(()=>{});
 writeFileSync(join(out,'startup-runs-live.json'),JSON.stringify({exe,exeSha256:createHash('sha256').update(readFileSync(exe)).digest('hex'),runs:records},null,2));
}
const pass=records.filter(r=>r.status==='PASS').length;const summary={exe,exeSha256:createHash('sha256').update(readFileSync(exe)).digest('hex'),runs:records.length,pass,fail:records.length-pass,records};writeFileSync(join(out,'startup-runs.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({runs:records.length,pass,fail:records.length-pass}));process.exitCode=pass===records.length?0:1;


