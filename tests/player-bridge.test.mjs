import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {seed} from './playback-history-fixture.mjs';
import {openDb} from '../repository/db.ts';
const root=resolve('.rc-runtime/p3-integration/bridge-tests');mkdirSync(root,{recursive:true});
for(const uri of ['file:///D:/selected.mp4','http://127.0.0.1:18700/opaque-openlist-ticket'])test('service bridge real subprocess persists exact Core events: '+new URL(uri).protocol,async()=>{
 const f=seed(mkdtempSync(join(root,'case-'))),request=join(f.folder,'request.json');
 const context={work_id:f.work,work_kind:'movie',media_file_id:f.selected,episode_id:null};
 writeFileSync(request,JSON.stringify({schemaVersion:1,request_id:randomUUID(),context,location:{uri,type:uri.startsWith('file:')?'local':'webdav'},startPolicy:'from-start'}));
 const child=spawn(process.execPath,['--experimental-strip-types','service/lumora_player_bridge.mjs'],{windowsHide:true,env:{...process.env,LUMORA_DB_PATH:f.dbPath,LUMORA_P1_BRIDGE_REQUEST:request,LUMORA_P1_OPEN_RESULT:join(f.folder,'session.json')},stdio:['pipe','pipe','pipe']});
 const messages=[];let err='',enginePosition=12.5;child.stderr.on('data',b=>err+=b);const send=m=>child.stdin.write(JSON.stringify(m)+'\n');
 createInterface({input:child.stdout}).on('line',line=>{const m=JSON.parse(line);messages.push(m);if(m.kind==='engine_command'){
  if(m.action==='seek')enginePosition=m.args.position_sec;
  if(m.action==='queryState')enginePosition=444.5;
  if(m.action==='stop')send({type:'stopped'});
  send({type:'commandResult',request_id:m.request_id,ok:true,snapshot:{position_sec:enginePosition,duration_sec:600}});
  if(m.action==='open'){send({type:'playing'});send({type:'progress',position_sec:12.5,duration_sec:600});}
  if(m.action==='pause')send({type:'paused'});
 }});
 async function until(fn){for(let i=0;i<100;i++){const value=fn();if(value)return value;if(child.exitCode!==null)throw Error(err);await delay(30);}throw Error('bridge timeout '+err);}
 try{
  const progress=await until(()=>messages.find(m=>m.event?.type==='progress'));
  assert.equal(progress.result.history_saved,true);assert.equal(progress.result.context.media_file_id,f.selected);
  const seekId=randomUUID();send({kind:'control',command:{schemaVersion:1,request_id:seekId,session_id:progress.session_id,action:'seek',args:{position_sec:321.875}}});
  assert.equal((await until(()=>messages.find(m=>m.kind==='response'&&m.request_id===seekId))).ok,true);
  const request_id=randomUUID();send({kind:'control',command:{schemaVersion:1,request_id,session_id:progress.session_id,action:'pause',args:{}}});
  assert.equal((await until(()=>messages.find(m=>m.kind==='response'&&m.request_id===request_id))).ok,true);
  await until(()=>messages.find(m=>m.result?.state==='paused'));
  const db=openDb({path:f.dbPath});try{const h=db.prepare('SELECT * FROM play_history').all(),s=db.prepare('SELECT * FROM playback_state').get();assert.equal(h.length,1);assert.equal(h[0].media_file_id,f.selected);assert.equal(s.position_sec,321.875,'seek then immediate pause must flush control snapshot without a periodic progress tick');assert.equal(s.play_count,1);
   const stopId=randomUUID();send({kind:'control',command:{schemaVersion:1,request_id:stopId,session_id:progress.session_id,action:'stop',args:{}}});
   assert.equal((await until(()=>messages.find(m=>m.kind==='response'&&m.request_id===stopId))).ok,true);
   assert.equal(db.prepare('SELECT position_sec FROM playback_state').get().position_sec,444.5,'stop flushes the current engine position before the terminal event');
   assert.equal(db.prepare('SELECT count(*) n FROM play_history').get().n,1);
  }finally{db.close();}
  child.stdin.end();await once(child,'exit');assert.equal(child.exitCode,0,err);
 }finally{if(child.exitCode===null)child.kill();}
});

test('stop shares one engine deadline across snapshot and terminal requests',async()=>{
 const f=seed(mkdtempSync(join(root,'stop-deadline-'))),request=join(f.folder,'request.json');
 const context={work_id:f.work,work_kind:'movie',media_file_id:f.selected,episode_id:null};
 writeFileSync(request,JSON.stringify({schemaVersion:1,request_id:randomUUID(),context,location:{uri:'file:///D:/selected.mp4',type:'local'},startPolicy:'from-start'}));
 const child=spawn(process.execPath,['--experimental-strip-types','service/lumora_player_bridge.mjs'],{windowsHide:true,env:{...process.env,LUMORA_DB_PATH:f.dbPath,LUMORA_P1_BRIDGE_REQUEST:request,LUMORA_P1_OPEN_RESULT:join(f.folder,'session.json')},stdio:['pipe','pipe','pipe']});
 const messages=[],timers=[];let err='';child.stderr.on('data',b=>err+=b);
 const send=m=>{if(!child.stdin.destroyed)child.stdin.write(JSON.stringify(m)+'\n');};
 createInterface({input:child.stdout}).on('line',line=>{const m=JSON.parse(line);messages.push(m);if(m.kind!=='engine_command')return;
  const reply=()=>{send({type:'commandResult',request_id:m.request_id,ok:true,snapshot:{position_sec:75.125,duration_sec:600}});if(m.action==='open')send({type:'playing'});};
  if(m.action==='open')reply();else timers.push(setTimeout(reply,4500));
 });
 async function waitFor(fn,limit){const end=Date.now()+limit;while(Date.now()<end){const v=fn();if(v)return v;if(child.exitCode!==null)throw Error(err);await delay(20);}throw Error('bridge deadline test timed out');}
 try{
  const ready=await waitFor(()=>messages.find(m=>m.result?.history_saved),5000),id=randomUUID(),begin=Date.now();
  send({kind:'control',command:{schemaVersion:1,request_id:id,session_id:ready.result.session_id,action:'stop',args:{}}});
  const response=await waitFor(()=>messages.find(m=>m.kind==='response'&&m.request_id===id),11000);
  assert.equal(response.ok,false,'two delayed replies must not outlive the outer P1 control timeout');
  assert.ok(Date.now()-begin<7500,'bridge returns its own failure before P1 expires at 8 seconds');
 }finally{for(const timer of timers)clearTimeout(timer);child.stdin.end();if(child.exitCode===null)child.kill();}
});
