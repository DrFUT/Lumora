// Real RC executable/packaged service, seeded isolated database; no frontend/IPC mocks.
import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';import {resolve,join,dirname} from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
import {openDb} from '../../repository/db.ts';import {insertWork} from '../../repository/work.ts';import {seedSystemChannels} from '../../repository/channel.ts';
const exe=resolve(process.env.LUMORA_TEST_EXE),out=resolve(process.env.JARVIS_EVIDENCE_DIR),dir=mkdtempSync(resolve('.integration-runtime/rc1-desktop-')),appData=join(dir,'appdata');mkdirSync(out,{recursive:true});mkdirSync(join(appData,'Lumora/database'),{recursive:true});
const db=openDb({path:join(appData,'Lumora/database/lumora.db')});seedSystemChannels(db);const id=insertWork(db,{kind:'movie',title:'RC1 Desktop 验收影片',year:2026});db.close();
const results=[];const check=(name,ok)=>{results.push({name,status:ok?'PASS':'FAIL'});console.log((ok?'PASS ':'FAIL ')+name);assert.ok(ok,name);};
const delay=ms=>new Promise(r=>setTimeout(r,ms));async function until(fn,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(80)}throw Error(label);}
const {chromium}=await import(pathToFileURL('D:/MyCinema/node_modules/playwright/index.mjs').href);let app,browser,main;
const env={...process.env};for(const k of ['LUMORA_DB_PATH','JARVIS_TEST_DATA_DIR','LUMORA_NODE_BIN','LUMORA_IPC_HOST','LUMORA_MIGRATIONS_DIR','LUMORA_LIBMPV_DLL'])delete env[k];
async function launch(){const srv=createServer();await new Promise(r=>srv.listen(0,'127.0.0.1',r));const port=srv.address().port;await new Promise(r=>srv.close(r));
 app=spawn(exe,[],{cwd:dirname(exe),windowsHide:true,env:{...env,LUMORA_APP_DATA_DIR:appData,WEBVIEW2_USER_DATA_FOLDER:join(dir,'webview'),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port}});
 for(const [stream,name]of [[app.stdout,'stdout.log'],[app.stderr,'stderr.log']])stream.on('data',b=>writeFileSync(join(out,name),b,{flag:'a'}));
 await until(async()=>{try{return(await fetch('http://127.0.0.1:'+port+'/json/list')).ok}catch{return false}},'CDP',60000);browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
 await until(()=>{main=browser.contexts()[0].pages().find(p=>p.url().endsWith('tauri.localhost/'));return !!main},'main');await main.waitForFunction(()=>document.body.classList.contains('booted'));}
async function wake(){await main.mouse.move(1,1);await main.mouse.move(500,60);}
async function menu(action){await wake();await main.locator('#avatarBtn').click();await main.locator('[data-user-action="'+action+'"]').click();}
async function quit(){await main.evaluate(()=>window.__TAURI__.core.invoke('jarvis_action',{op:'quit',args:{}})).catch(()=>{});await until(()=>app.exitCode!==null,'normal quit');check('normal process exit',app.exitCode===0);await browser.close().catch(()=>{});browser=null;}
try{await launch();check('real release starts and embeds Companion',await main.locator('#jarvisEmbedded').count()===1);check('Desktop core navigation present',await main.locator('#navLinks a').count()>=4);
 for(const kind of ['movie','series','documentary','variety']){const nav=main.locator('#navLinks [data-view="'+kind+'"]');if(await nav.count()){await wake();await nav.click();check('Desktop '+kind+' navigation',true);}else results.push({name:'Desktop '+kind+' navigation',status:'NOT TESTED',reason:'no matching existing navigation selector'});}
 await wake();await main.locator('.brand').click();check('home returns',await main.locator('#heroUi').isVisible());
 await main.evaluate(()=>openPalette());await main.locator('#paletteInput').fill('RC1 Desktop');await until(async()=>(await main.locator('#paletteList').textContent()).includes('RC1 Desktop 验收影片'),'database search');check('search displays actual SQLite work',true);await main.keyboard.press('Escape');
 await main.evaluate(id=>openDetail('movie:'+id),id);await until(async()=>(await main.locator('.detail-title').textContent()).includes('RC1 Desktop'),'detail');check('real service detail and playback entry',await main.locator('.detail-actions [data-play]').count()>0);await main.keyboard.press('Escape');
 await menu('history');await until(async()=>(await main.locator('#personalPage').textContent()).includes('还没有播放记录'),'history');check('recent history empty state from real service',true);await main.keyboard.press('Escape');
 await menu('settings');await main.locator('#ambSeg [data-amb="3"]').click();check('settings apply',await main.locator('body').evaluate(e=>e.classList.contains('amb-3')));await main.keyboard.press('Escape');await main.screenshot({path:join(out,'desktop-real.png')});await quit();
 await launch();check('settings persist across real restart',await main.locator('body').evaluate(e=>e.classList.contains('amb-3')));await quit();
}catch(e){results.push({name:'acceptance interrupted',status:'FAIL',error:e.stack});console.error(e);process.exitCode=1;}
finally{if(app?.exitCode===null)app.kill();await browser?.close().catch(()=>{});writeFileSync(join(out,'results.json'),JSON.stringify({exe,sha256:createHash('sha256').update(readFileSync(exe)).digest('hex'),dataDir:dir,results},null,2));}
