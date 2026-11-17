// RC1 release acceptance, uses packaged runtime and production data layout.
// Native acceptance. Only creates/kills its own isolated development process.
// Local protocol fixtures are not evidence of external model quality/availability.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
const root=process.cwd();
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_PATH||'D:/MyCinema/node_modules/playwright/index.mjs').href);
mkdirSync(path.join(root,'.integration-runtime'),{recursive:true});
const dir=mkdtempSync(path.join(root,'.integration-runtime','rc1-assistant-'));
const appData=path.join(dir,'appdata'),jarvisDir=path.join(appData,'Lumora/jarvis');
const runtimeEnv={...process.env};for(const key of ['LUMORA_NODE_BIN','LUMORA_NODE_FLAGS','LUMORA_IPC_HOST','LUMORA_MIGRATIONS_DIR','LUMORA_LIBMPV_DLL','LUMORA_DB_PATH','JARVIS_TEST_DATA_DIR'])delete runtimeEnv[key];
const evidenceDir=process.env.JARVIS_EVIDENCE_DIR||path.join(root,'output');mkdirSync(evidenceDir,{recursive:true});
const results=[],requests=[],samples=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const record=(name,detail='')=>{results.push({name,status:'PASS',detail});console.log('PASS '+name+(detail?' '+detail:''));};
let app,browser,assistant,main,companion,cdpPort;
const frame=content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\r\n\r\n';
const server=http.createServer(async(req,res)=>{
 if(req.url==='/v1/models'){res.setHeader('content-type','application/json');res.end(JSON.stringify({data:[{id:'fixture-v1'}]}));return;}
 let body='';for await(const part of req)body+=part;
 const data=JSON.parse(body);requests.push(data);
 const content=data.messages.at(-1).content;
 if(content==='http-error'){res.writeHead(401);res.end('fixture private error');return;}
 res.writeHead(200,{'content-type':'text/event-stream'});res.flushHeaders();
 if(content==='timeout'){const t=setTimeout(()=>res.end(),10000);res.on('close',()=>clearTimeout(t));return;}
 if(content==='malformed'){res.end('data: invalid\n\n');return;}
 if(content==='empty'){res.end('data: [DONE]\n\n');return;}
 if(content==='model-error'){res.end('data: {"error":{"message":"fixture private detail"}}\n\n');return;}
 if(content==='truncated'){res.end(frame('部分'));return;}
 const chunks=(content.startsWith('slow')?['你','好','，','连','续','性','验','证']:['你好','，这是本地协议验收响应。']);
 let i=0,timer;
 const send=()=>{if(res.destroyed)return;if(i<chunks.length){res.write(frame(chunks[i++]));timer=setTimeout(send,content.startsWith('slow')?450:40);}else res.end('data: [DONE]\r\n\r\n');};
 res.on('close',()=>clearTimeout(timer));send();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const baseUrl='http://127.0.0.1:'+server.address().port+'/v1';
const call=(op,args={},page=assistant)=>page.evaluate(([op,args])=>window.__TAURI__.core.invoke('jarvis_action',{op,args}),[op,args]);
const snap=()=>call('snapshot');
async function until(fn,label,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(60);}throw new Error('timeout: '+label);}
const current=s=>s.conversations.find(c=>c.id===s.activeConversationId);
async function checkLayout(label){await assistant.locator('#messageInput').focus();const box=await assistant.evaluate(()=>({height:innerHeight,width:innerWidth,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,header:document.querySelector('.topbar').getBoundingClientRect().top,composer:document.querySelector('#composer').getBoundingClientRect().bottom}));assert.ok(box.scrollHeight<=box.height+2,JSON.stringify(box));assert.ok(box.scrollWidth<=box.width+2,JSON.stringify(box));assert.ok(box.header>=0);assert.ok(box.composer<=box.height);record(label,JSON.stringify(box));}
async function waitDone(){await until(async()=>!(await snap()).busy,'request done');return current(await snap()).messages.at(-1);}
async function send(content){await assistant.locator('#messageInput').fill(content);await assistant.locator('#messageInput').press('Enter');await until(async()=>current(await snap())?.messages.some(m=>m.content===content),'user message');}
async function launch(){
 const portServer=http.createServer();await new Promise(r=>portServer.listen(0,'127.0.0.1',r));cdpPort=portServer.address().port;await new Promise(r=>portServer.close(r));
 app=spawn(process.env.LUMORA_TEST_EXE,[],{cwd:path.dirname(process.env.LUMORA_TEST_EXE),windowsHide:true,env:{...runtimeEnv,LUMORA_APP_DATA_DIR:appData,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+cdpPort,WEBVIEW2_USER_DATA_FOLDER:path.join(dir,'webview2')}});
 const logs=[];app.stdout.on('data',x=>logs.push(x));app.stderr.on('data',x=>logs.push(x));app.on('exit',()=>writeFileSync(path.join(dir,'native.log'),Buffer.concat(logs)));
 await until(async()=>{try{const r=await fetch('http://127.0.0.1:'+cdpPort+'/json/list');const targets=await r.json();return targets.some(t=>t.url.includes('/jarvis/index.html'))&&targets.some(t=>t.url.includes('/jarvis/companion.html'))&&targets.some(t=>t.url.endsWith('tauri.localhost/'));}catch{return false;}},'WebView2 startup',60000);
 browser=await chromium.connectOverCDP('http://127.0.0.1:'+cdpPort);
 const pages=browser.contexts()[0].pages();
 assistant=pages.find(p=>p.url().includes('/jarvis/index.html'));main=pages.find(p=>p.url().endsWith('tauri.localhost/'));companion=pages.find(p=>p.url().includes('/jarvis/companion.html'));
 assert.ok(assistant&&main&&companion);await assistant.waitForFunction(()=>window.__TAURI__?.core);await call('open',{},main);await until(async()=>await main.locator('#jarvisEmbedded').count(),'embedded injection');
 await until(async()=>await assistant.locator('#displayMode').inputValue()===(await snap()).companion.displayMode,'initial snapshot');
}
async function terminate(force=false){
 if(browser){await browser.close().catch(()=>{});browser=null;}
 if(app&&app.exitCode===null){const exited=once(app,'exit');app.kill(force?'SIGKILL':'SIGTERM');await exited;}app=null;
}
async function newConversation(){const old=(await snap()).activeConversationId;await assistant.locator('#newConversation').click();await until(async()=>(await snap()).activeConversationId!==old&&await assistant.locator('.conversation-item.active').getAttribute('data-conversation')===(await snap()).activeConversationId,'new conversation selected');}
async function saveProvider(model='fixture-v1',key='fixture-only-密钥'){
 await assistant.locator('#settingsButton').click();
 await assistant.locator('#baseUrlInput').fill(baseUrl);await assistant.locator('#modelIdInput').fill(model);await assistant.locator('#apiKeyInput').fill(key);await assistant.locator('#timeoutInput').fill('5');await assistant.locator('#saveProvider').click();
 await until(async()=>(await snap()).provider.modelId===model&&await assistant.locator('#apiKeyInput').inputValue()==='','provider save');
 await assistant.keyboard.press('Escape');
}
try{
 await launch();record('three same-process real Tauri WebViews');
 const legacyStorage=await assistant.evaluate(()=>localStorage.getItem('lumora.jarvis.state.v1'));assert.equal((await snap()).conversations.length,0);record('isolated SQLite is authoritative; old localStorage preserved');
 await saveProvider();await saveProvider('fixture-v2','fixture-only-更新密钥');await call('provider_test');assert.equal((await snap()).provider.connected,true);record('UI provider save/overwrite and live HTTP connection');
 const secretFiles=readdirSync(path.join(jarvisDir,'credentials'));assert.equal(secretFiles.length,1);
 const blob=readFileSync(path.join(jarvisDir,'credentials',secretFiles[0]));assert.equal(blob.subarray(0,4).toString(),'JDP2');assert.equal(blob.includes(Buffer.from('fixture-only')),false);assert.equal(JSON.stringify(await snap()).includes('更新密钥'),false);record('native DPAPI secret envelope and redacted snapshot');
 await send('first-isolated-turn');assert.equal((await waitDone()).status,'completed');const first=(await snap()).activeConversationId;assert.equal(requests.at(-1).messages.filter(m=>m.role!=="system").length,1);record('initial empty-session send and streaming completion');
 await assistant.locator('#messageInput').fill('line one');await assistant.locator('#messageInput').press('Shift+Enter');await assistant.locator('#messageInput').pressSequentially('line two');assert.equal(await assistant.locator('#messageInput').inputValue(),'line one\nline two');await assistant.locator('#messageInput').press('Enter');await waitDone();assert.equal(requests.at(-1).messages.filter(m=>m.role!=="system").length,3);record('Enter/Shift+Enter and ordered multi-turn context');
 await assistant.locator('#renameConversation').click();await assistant.locator('#titleInput').fill('持久化验收');await assistant.locator('#conversationForm button[type=submit]').click();await until(async()=>current(await snap()).title==='持久化验收','rename');record('rename dialog');
 await newConversation();await send('other-session');await waitDone();assert.equal(requests.at(-1).messages.filter(m=>m.role!=="system").length,1);
 await assistant.locator('[data-conversation="'+first+'"]').click();assert.equal((await snap()).activeConversationId,first);record('history switching and context isolation');
 await newConversation();await assistant.locator('#deleteConversation').click();await assistant.locator('#conversationForm button[type=submit]').click();await until(async()=>(await snap()).conversations.length===2,'delete');
 const db=new DatabaseSync(path.join(jarvisDir,'jarvis.db'));assert.equal(db.prepare('SELECT count(*) n FROM message WHERE conversation_id NOT IN (SELECT id FROM conversation)').get().n,0);record('delete dialog and no orphan messages');
 const oldProvider=(await snap()).provider;db.exec("CREATE TRIGGER fail_provider BEFORE INSERT ON jarvis_meta BEGIN SELECT RAISE(FAIL,'fixture provider failure');END;");
 await assert.rejects(()=>call('provider_save',{baseUrl:baseUrl.replace('127.0.0.1','localhost'),modelId:'must-not-save',apiKey:'fixture-rejected-key',timeoutSeconds:5}));db.exec('DROP TRIGGER fail_provider;');
 assert.deepEqual((await snap()).provider,oldProvider);await call('provider_test');record('provider persistence failure preserves prior endpoint and credential');

 await call('mode',{mode:'embedded'});await main.locator('#jarvisEmbedded [data-float]').click();await until(async()=>(await snap()).companion.displayMode==='floating','embedded IPC switch');
 for(const state of ['idle','listening','thinking','speaking','working','sleeping']){await call('character',{state});await until(async()=>await companion.locator('.companion').getAttribute('class')==='companion '+state,'six states');}
 await call('mode',{mode:'hidden'});await call('mode',{mode:'restore'});assert.equal((await snap()).companion.displayMode,'floating');assert.equal((await snap()).companion.currentState,'sleeping');
 await call('mode',{mode:'embedded'});await until(async()=>await main.locator('#jarvisEmbedded').isVisible(),'embedded visible');assert.equal(await assistant.locator('#companionCard').isHidden(),true);record('six shared states and floating/embedded/hidden/restore');
 await call('settings',{...(await snap()).settings,backgroundCompanion:true});
 await send('slow-continuity');await until(async()=>current(await snap()).messages.at(-1).content.length>0,'first delta');
 const before=requests.length;await call('mode',{mode:'floating'});await call('mode',{mode:'hidden'});await call('mode',{mode:'restore'});
 await call('close',{},main);await until(async()=>(await snap()).companion.displayMode==='floating','main close policy');
 await call('close');await companion.locator('.companion').click();await assistant.reload();await assistant.waitForFunction(()=>window.__TAURI__?.core);await waitDone();
 assert.equal(requests.length,before);assert.equal(current(await snap()).messages.at(-1).content,'你好，连续性验证');assert.equal(current(await snap()).messages.at(-1).status,'completed');record('stream continuity across carrier switches/main close/assistant close/reload');
 await send('slow-cancel');await until(async()=>current(await snap()).messages.at(-1).content.length>0,'cancel delta');await assistant.locator('#stopButton').click();const cancelled=await waitDone();assert.equal(cancelled.status,'cancelled');assert.ok(cancelled.content);const cancelText=cancelled.content;await delay(650);assert.equal(current(await snap()).messages.at(-1).content,cancelText);record('real request cancellation retains partial output');
 for(const [input,code] of [['http-error','provider_http_401'],['malformed','provider_invalid_response'],['empty','provider_empty_response'],['model-error','provider_model_error'],['truncated','provider_truncated_response'],['timeout','provider_stream_failed']]){
  await send(input);const message=await waitDone();assert.equal(message.status,'failed');assert.equal(message.errorCode,code);await assistant.locator('.message.assistant .message-status').last().filter({hasText:code}).waitFor();assert.equal(message.content.includes('private'),false);record('normalized '+input);
 }
 assert.equal(await assistant.evaluate(()=>localStorage.getItem('lumora.jarvis.state.v1')),legacyStorage);record('native interaction does not write legacy localStorage');
 await assistant.locator('#settingsButton').click();await assistant.locator('#themeInput').selectOption('dusk');await until(async()=>(await snap()).settings.theme==='dusk','theme preference');await assistant.locator('#reduceMotionInput').check();await until(async()=>(await snap()).settings.reduceMotion,'motion preference');await assistant.locator('#showStatusInput').uncheck();await until(async()=>!(await snap()).settings.showStatus,'status preference');await assistant.locator('#displayMode').selectOption('embedded');await until(async()=>(await snap()).companion.displayMode==='embedded','mode UI');await assistant.locator('#displayMode').selectOption('floating');await until(async()=>(await snap()).companion.displayMode==='floating','floating UI');await assistant.keyboard.press('Escape');record('UI theme/motion/status/mode settings');
 await assistant.keyboard.press('Control+k');await assistant.locator('#quickInput').fill('quick-panel-question');await assistant.locator('#quickForm').evaluate(f=>f.requestSubmit());await until(async()=>current(await snap()).messages.some(m=>m.content==='quick-panel-question'),'quick submit');await waitDone();record('Quick Panel keyboard and submit');
 await send('error-recovery');assert.equal((await waitDone()).status,'completed');record('request after error recovers');await checkLayout('long conversation keeps navigation and composer in viewport');
 await send('slow-disk-failure');await until(async()=>current(await snap()).messages.at(-1).content.length>0,'disk failure delta');
 db.exec("CREATE TRIGGER fail_message BEFORE INSERT ON message BEGIN SELECT RAISE(FAIL,'fixture disk failure');END;");
 await until(async()=>!(await snap()).busy,'disk failure request cleanup');db.exec('DROP TRIGGER fail_message;');await call('character',{state:'idle'});record('checkpoint failure releases active request');
 db.exec("CREATE TRIGGER fail_companion BEFORE UPDATE ON companion_state BEGIN SELECT RAISE(FAIL,'fixture write failure');END;");
 const oldMode=(await snap()).companion.displayMode;await assert.rejects(()=>call('mode',{mode:'embedded'}));assert.equal((await snap()).companion.displayMode,oldMode);db.exec('DROP TRIGGER fail_companion;');record('carrier persistence failure rolls back state');
 await call('mode',{mode:'floating'});await call('pin',{pinned:false});await call('pin',{pinned:true});
 // Real Win32 dimensions, topmost/visibility, memory and desktop crop (no unrelated screen capture).
 const probe=(capture=true)=>{const r=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid),...(capture?['-OutputPath',path.join(evidenceDir,'integration-assistant-desktop-companion.png')]:[])],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout.trim());};
 const win=probe();assert.equal(win.windows.filter(w=>w.title==='Jarvis Companion').length,1);const floating=win.windows.find(w=>w.title==='Jarvis Companion');assert.equal(floating.visible,true);assert.equal(floating.topmost,true);assert.equal(floating.width,floating.clientWidth);assert.equal(floating.height,floating.clientHeight);assert.equal(win.transparentCorner,true);assert.equal(win.spriteVisible,true);assert.equal(await companion.evaluate(()=>window.__TAURI__.window.getCurrentWindow().isDecorated()),false);record('Win32 floating visibility/topmost/no non-client frame and desktop transparency',JSON.stringify(floating));
 const beforeDrag=(await snap()).companion.position;const dragged=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid),'-DragCompanion'],{encoding:'utf8',windowsHide:true});assert.equal(dragged.status,0,dragged.stderr);const dragWindow=JSON.parse(dragged.stdout.trim()).windows.find(w=>w.title==='Jarvis Companion');await until(async()=>(await snap()).companion.position?.x===dragWindow.x,'position stored');assert.notEqual(dragWindow.x,beforeDrag.x);record('real native pointer drag and durable position');
 await call('pin',{pinned:false});const unpinned=probe(false).windows.find(w=>w.title==='Jarvis Companion');assert.equal(unpinned.topmost,false);await call('pin',{pinned:true});record('native topmost off/on');

 const soakSeconds=Number(process.env.JARVIS_SOAK_SECONDS||60),start=Date.now(),requestCount=requests.length;
 while(Date.now()-start<soakSeconds*1000){
  for(const mode of ['embedded','floating','hidden','restore'])await call('mode',{mode});
  assert.equal((await snap()).busy,false);assert.equal(browser.contexts()[0].pages().length,3);
  if(samples.length===0||Date.now()-samples.at(-1).at>29000){const sample=probe(false);samples.push({at:Date.now(),...sample});console.log('SOAK '+Math.round((Date.now()-start)/1000)+'s workingSet='+sample.workingSet+' treeWorkingSet='+sample.treeWorkingSet+' treeProcesses='+sample.processTreeCount);}
  await delay(1500);
 }
 assert.equal(requests.length,requestCount);record('bounded soak '+soakSeconds+'s','3 stable WebViews, no unsolicited model request; memory samples recorded');
 await call('mode',{mode:'embedded'});await call('main');await assistant.bringToFront();const expanded=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid),'-ExpandAssistant'],{encoding:'utf8',windowsHide:true});assert.equal(expanded.status,0,expanded.stderr);const compacted=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid),'-CompactAssistant'],{encoding:'utf8',windowsHide:true});assert.equal(compacted.status,0,compacted.stderr);await delay(200);await checkLayout('native compact window retains bounded layout');spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid),'-ExpandAssistant'],{encoding:'utf8',windowsHide:true});await assistant.locator('[data-conversation="'+first+'"]').click();await until(async()=>(await snap()).activeConversationId===first,'screenshot selected history');await delay(200);await assistant.screenshot({path:path.join(evidenceDir,'integration-assistant-assistant.png')});await companion.screenshot({path:path.join(evidenceDir,'integration-assistant-companion.png')});
 const positionBeforeExit=(await snap()).companion.position;const conversationCount=(await snap()).conversations.length,previousMessages=(await snap()).conversations.reduce((n,c)=>n+c.messages.length,0);
 await call('quit').catch(()=>{});await until(()=>app.exitCode!==null,'explicit app exit');await browser.close().catch(()=>{});browser=null;app=null;db.close();
 const requestBefore=requests.length;await launch();const restored=await snap();assert.equal(restored.conversations.length,conversationCount);assert.equal(restored.conversations.reduce((n,c)=>n+c.messages.length,0),previousMessages);assert.equal(restored.settings.backgroundCompanion,true);assert.equal(restored.settings.theme,'dusk');assert.equal(restored.settings.reduceMotion,true);assert.equal(restored.settings.showStatus,false);assert.equal(restored.provider.modelId,'fixture-v2');assert.deepEqual(restored.companion.position,positionBeforeExit);assert.equal(requests.length,requestBefore);record('normal exit/restart restores conversations/settings/provider without resending');
 await send('slow-orderly-exit');await until(async()=>current(await snap()).messages.at(-1).content.length>0,'orderly partial');await call('quit').catch(()=>{});await until(()=>app.exitCode!==null,'orderly exit');await browser.close().catch(()=>{});browser=null;app=null;
 const orderlyRequests=requests.length;await launch();assert.equal(current(await snap()).messages.at(-1).status,'failed');assert.equal(current(await snap()).messages.at(-1).errorCode,'interrupted');assert.equal(requests.length,orderlyRequests);record('explicit exit cancels in-flight request and restores interrupted state');
 await send('slow-crash');await until(async()=>current(await snap()).messages.at(-1).content.length>0,'crash partial');await terminate(true);
 const crashRequests=requests.length;await launch();const recovered=current(await snap()).messages.at(-1);assert.equal(recovered.status,'failed');assert.equal(recovered.errorCode,'interrupted');assert.ok(recovered.content);await delay(750);assert.equal(requests.length,crashRequests);record('forced-exit recovery preserves partial and never auto resubmits');
 // All-hidden recovery: main close keeps floating; hiding the last carrier must reopen an entry.
 await call('settings',{...(await snap()).settings,backgroundCompanion:true});await call('close',{},main);await until(async()=>(await snap()).companion.displayMode==='floating','recovery main hidden');await call('close');await call('mode',{mode:'hidden'},companion);
 const recoveryProbe=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid)],{encoding:'utf8',windowsHide:true});assert.equal(recoveryProbe.status,0,recoveryProbe.stderr);assert.ok(JSON.parse(recoveryProbe.stdout.trim()).windows.some(w=>(w.title==='Lumora'||w.title.startsWith('Lumora · Jarvis'))&&w.visible));record('hiding last carrier preserves a visible recovery entry');
 await call('open');await call('close');const closedProbe=spawnSync('powershell.exe',['-NoProfile','-File',path.join(root,'tools/jarvis-window-probe.ps1'),'-TargetProcessId',String(app.pid)],{encoding:'utf8',windowsHide:true});assert.ok(JSON.parse(closedProbe.stdout.trim()).windows.some(w=>w.title==='Lumora'&&w.visible));record('assistant close when Companion hidden restores main entry');await call('open');
 await assistant.locator('#settingsButton').click();await assistant.locator('#clearProvider').click();await until(async()=>!(await snap()).provider.keyConfigured,'clear credentials');assert.equal(readdirSync(path.join(jarvisDir,'credentials')).length,0);record('UI clear provider removes encrypted credential');
 await assistant.keyboard.press('Escape');await call('settings',{...(await snap()).settings,backgroundCompanion:false});await call('close',{},main).catch(()=>{});await until(()=>app.exitCode!==null,'background-disabled main close');record('background-disabled main close exits all windows');app=null;
}catch(error){results.push({name:'acceptance interrupted',status:'FAIL',detail:String(error.stack)});console.error(error);process.exitCode=1;}
finally{
 await terminate(true);server.closeAllConnections();await new Promise(r=>server.close(r));
 const report={fixture:'local HTTP; NOT external model acceptance',dataDir:dir,results,samples,requests:requests.length};writeFileSync(path.join(evidenceDir,'integration-assistant-native-results.json'),JSON.stringify(report,null,2));writeFileSync(path.join(dir,'acceptance-results.json'),JSON.stringify(report,null,2));
}
