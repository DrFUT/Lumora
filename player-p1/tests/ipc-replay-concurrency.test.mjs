import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { EventReceiptStore } from '../integration/event-receipt-store.mjs';

test('IPC replay checks its event while another process receives live progress', async () => {
  // Keep evidence inside the isolated workspace; retain it for review.
  const folder=fileURLToPath(new URL('../evidence/local/ipc-concurrency-'+randomUUID()+'/',import.meta.url));
  mkdirSync(folder,{recursive:true});
  const db=folder+'events.db',opened=folder+'open.json',session_id=randomUUID();
  const store=new EventReceiptStore(db);let sequence=0;
  const event=(type,payload)=>({schemaVersion:1,event_id:randomUUID(),session_id,sequence:++sequence,occurred_at:new Date().toISOString(),context:{work_id:8,work_kind:'movie',media_file_id:13,episode_id:null},type,payload});
  store.accept(event('started',{played_at:Math.floor(Date.now()/1000)}));
  writeFileSync(opened,JSON.stringify({session_id,request_id:randomUUID()}));
  let timer;
  try {
    const child=spawn(process.execPath,[fileURLToPath(new URL('../host/tauri-window/ipc-query.mjs',import.meta.url))],{env:{...process.env,LUMORA_P1_BRIDGE_DB:db,LUMORA_P1_OPEN_RESULT:opened,LUMORA_P1_IPC_REQUEST_ID:randomUUID()},stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='';child.stdout.on('data',v=>stdout+=v);child.stderr.on('data',v=>stderr+=v);
    timer=setInterval(()=>store.accept(event('progress',{position_sec:sequence,duration_sec:10000})),2);
    const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
    clearInterval(timer);
    assert.equal(code,0,stderr);const response=JSON.parse(stdout);
    assert.equal(response.session_id,session_id);
    assert.equal(response.replay.status,'duplicate');
    assert.equal(response.replay_event_count_before,1);
    assert.equal(response.replay_event_count_after,1);
    assert.ok(sequence>2,'Concurrent producer actually wrote progress');
    assert.equal(store.count(),sequence,'Replay added no receipt');
    assert.equal(store.history().length,1);
    writeFileSync(folder+'result.json',JSON.stringify({status:'PASS',response,final_receipts:store.count()},null,2));
  } finally {clearInterval(timer);store.close();}
});
