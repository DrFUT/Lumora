import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {seed} from './playback-history-fixture.mjs';
import {openDb} from '../repository/db.ts';
import {recordPlayerEvent} from '../repository/player_integration.ts';
const root=resolve('.rc-runtime/p3-integration/tests');mkdirSync(root,{recursive:true});
function fixture(){const f=seed(mkdtempSync(join(root,'case-')));return {...f,db:openDb({path:f.dbPath}),context:{work_id:f.work,work_kind:'movie',media_file_id:f.selected,episode_id:null}};}
function stream(f){let seq=0;const session_id=randomUUID();return (type,payload)=>({schemaVersion:1,event_id:randomUUID(),session_id,sequence:++seq,occurred_at:'2026-11-01T00:00:00.000Z',context:f.context,type,payload});}
test('real event transaction preserves non-primary file, original start time and precise progress',()=>{
 const f=fixture(),e=stream(f);try{
 recordPlayerEvent(f.db,e('stateChanged',{state:'opening'}));recordPlayerEvent(f.db,e('stateChanged',{state:'playing'}));
 const start=e('started',{played_at:1700000123});recordPlayerEvent(f.db,start);recordPlayerEvent(f.db,e('progress',{position_sec:123.75,duration_sec:900}));
 assert.equal(recordPlayerEvent(f.db,start).status,'duplicate');
 const h=f.db.prepare('SELECT * FROM play_history').all(),s=f.db.prepare('SELECT * FROM playback_state').get();
 assert.equal(h.length,1);assert.equal(h[0].media_file_id,f.selected);assert.equal(h[0].work_id,f.work);assert.equal(h[0].started_at,1700000123);
 assert.equal(s.position_sec,123.75);assert.equal(s.duration_sec,900);assert.equal(s.play_count,1);assert.equal(s.player,'lumora-player');
 }finally{f.db.close();}
});
test('switch rejects old session, sequence gaps, changed identity and conflicting replay without changing progress',()=>{
 const f=fixture(),a=stream(f),b=stream(f);try{
 recordPlayerEvent(f.db,a('stateChanged',{state:'opening'}));recordPlayerEvent(f.db,a('started',{played_at:1700000000}));
 const late=a('progress',{position_sec:999,duration_sec:1000});recordPlayerEvent(f.db,b('stateChanged',{state:'opening'}));
 assert.throws(()=>recordPlayerEvent(f.db,late),/stale/);
 const start=b('started',{played_at:1700000010});recordPlayerEvent(f.db,start);
 assert.throws(()=>recordPlayerEvent(f.db,{...start,payload:{played_at:1700000011}}),/conflict/);
 const p=b('progress',{position_sec:42,duration_sec:1000});
 assert.throws(()=>recordPlayerEvent(f.db,{...p,sequence:9}),/sequence/);
 assert.throws(()=>recordPlayerEvent(f.db,{...p,context:{...f.context,media_file_id:f.primary}}),/identity/);
 recordPlayerEvent(f.db,p);recordPlayerEvent(f.db,b('stopped',{reason:'user'}));
 assert.throws(()=>recordPlayerEvent(f.db,b('progress',{position_sec:888,duration_sec:1000})),/terminal/);
 assert.equal(f.db.prepare('SELECT position_sec FROM playback_state').get().position_sec,42);
 }finally{f.db.close();}
});
test('failed history insert rolls back receipt, sequence and state, allowing unchanged retry',()=>{
 const f=fixture(),e=stream(f);try{
 recordPlayerEvent(f.db,e('stateChanged',{state:'opening'}));const start=e('started',{played_at:1700000123});
 f.db.exec("CREATE TRIGGER deny_p3_history BEFORE INSERT ON play_history BEGIN SELECT RAISE(ABORT,'blocked_history'); END");
 assert.throws(()=>recordPlayerEvent(f.db,start),/blocked_history/);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM playback_state').get().n,0);
 f.db.exec('DROP TRIGGER deny_p3_history');assert.equal(recordPlayerEvent(f.db,start).status,'accepted');
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM play_history').get().n,1);
 }finally{f.db.close();}
});
test('failed open creates no playback history and terminal blocks further events',()=>{
 const f=fixture(),e=stream(f);try{recordPlayerEvent(f.db,e('stateChanged',{state:'opening'}));recordPlayerEvent(f.db,e('error',{code:'ENGINE_OPEN_FAILED',retryable:false}));assert.equal(f.db.prepare('SELECT COUNT(*) n FROM play_history').get().n,0);assert.throws(()=>recordPlayerEvent(f.db,e('started',{played_at:1700000123})),/terminal/);}finally{f.db.close();}
});

test('progress receipt failure rolls back precise state and cursor, then permits identical retry',()=>{
 const f=fixture(),e=stream(f);try{
  recordPlayerEvent(f.db,e('stateChanged',{state:'opening'}));
  recordPlayerEvent(f.db,e('started',{played_at:1700000123}));
  recordPlayerEvent(f.db,e('progress',{position_sec:12.75,duration_sec:900}));
  const next=e('progress',{position_sec:321.875,duration_sec:900});
  const before=f.db.prepare('SELECT * FROM playback_state').get();
  const cursor=f.db.prepare('SELECT sequence FROM lumora_player_session').get().sequence;
  f.db.exec("CREATE TRIGGER deny_p3_progress BEFORE INSERT ON lumora_player_event BEGIN SELECT RAISE(ABORT,'blocked_progress_receipt'); END");
  assert.throws(()=>recordPlayerEvent(f.db,next),/blocked_progress_receipt/);
  assert.deepEqual(f.db.prepare('SELECT * FROM playback_state').get(),before);
  assert.equal(f.db.prepare('SELECT sequence FROM lumora_player_session').get().sequence,cursor);
  assert.equal(f.db.prepare('SELECT count(*) n FROM lumora_player_event WHERE event_id=?').get(next.event_id).n,0);
  assert.equal(f.db.prepare('SELECT count(*) n FROM play_history').get().n,1);
  f.db.exec('DROP TRIGGER deny_p3_progress');
  assert.equal(recordPlayerEvent(f.db,next).status,'accepted');
  assert.equal(f.db.prepare('SELECT position_sec FROM playback_state').get().position_sec,321.875);
  assert.equal(recordPlayerEvent(f.db,next).status,'duplicate');
  assert.equal(f.db.prepare('SELECT play_count FROM playback_state').get().play_count,1);
 }finally{f.db.close();}
});
