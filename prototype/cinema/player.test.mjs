import test from 'node:test';
import assert from 'node:assert/strict';

test('playback adapter loads without starting a standalone engine', async () => {
  let module;
  await assert.doesNotReject(async () => { module = await import('./player.mjs'); });
  assert.equal(typeof module.createPlaybackBridge, 'function');
});

test('commands stay scoped to current session and stale replies cannot replace a new session', async () => {
  const {createPlaybackBridge} = await import('./player.mjs');
  const calls=[]; let finish;
  const bridge=createPlaybackBridge({uuid:()=> '01234567-0123-4123-8123-0123456789ab',invoke:(name,args)=> {
    calls.push([name,args]);
    if(name==='playback_control')return new Promise(resolve=>{finish=resolve;});
  }});
  bridge.accept({schemaVersion:1,session_id:'first',state:'playing',engine:{volume:65}});
  const result=bridge.control('pause');
  bridge.accept({schemaVersion:1,session_id:'second',state:'playing',engine:{volume:90}});
  finish({schemaVersion:1,session_id:'first',state:'paused',engine:{volume:65}});
  await assert.rejects(result,/stale_session/);
  assert.equal(bridge.snapshot().session_id,'second');
  assert.deepEqual(calls[0],['playback_control',{command:{schemaVersion:1,request_id:'01234567-0123-4123-8123-0123456789ab',session_id:'first',action:'pause',args:{}}}]);
});

test('replay uses library media IDs and rejects absent context', async () => {
  const {createPlaybackBridge}=await import('./player.mjs'); const calls=[];
  const bridge=createPlaybackBridge({invoke:async(name,args)=>{calls.push([name,args]);return {playback:{schemaVersion:1,session_id:'replay',state:'playing',engine:{}}};}});
  await assert.rejects(bridge.open(),/media_context_missing/);
  bridge.accept({schemaVersion:1,session_id:'ended',state:'ended',context:{work_id:3,work_kind:"series",episode_id:4,media_file_id:5},engine:{}});
  await bridge.open();
  assert.deepEqual(calls,[['play_launch',{workId:"series:3",episodeId:4,mediaFileId:5}]]);
  assert.equal(bridge.snapshot().session_id,'replay');
});

test('an in-flight status read cannot overwrite a later pushed state', async () => {
  const {createPlaybackBridge}=await import('./player.mjs');let finish;
  const bridge=createPlaybackBridge({invoke:()=>new Promise(resolve=>{finish=resolve;})});
  const refresh=bridge.refresh();
  bridge.accept({schemaVersion:1,session_id:'new',state:'playing',context:{media_file_id:7},engine:{position_sec:40}});
  finish({schemaVersion:1,session_id:'old',state:'paused',engine:{position_sec:1}});
  await refresh;
  assert.equal(bridge.snapshot().session_id,'new');
  assert.equal(bridge.snapshot().engine.position_sec,40);
});

test('replay never guesses a media kind for numeric database IDs',async()=>{
 const{createPlaybackBridge}=await import('./player.mjs');let calls=0;
 const bridge=createPlaybackBridge({invoke:()=>{calls++;}});
 bridge.accept({schemaVersion:1,session_id:'terminal',state:'ended',context:{work_id:3,media_file_id:5,episode_id:null},engine:{}});
 await assert.rejects(bridge.open(),/media_context_kind_missing/);assert.equal(calls,0);
});
