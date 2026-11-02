import assert from 'node:assert/strict';
import test from 'node:test';
import { EventCursor, historyProjection, validateCommand, validateEvent, validateOpen } from './protocol.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const ctx = { work_id: 7, work_kind: 'movie', media_file_id: 9, episode_id: null };
const open = () => ({ schemaVersion:1, request_id:id, context:ctx, location:{uri:'file:///C:/media/a.mp4',type:'local_file'}, startPolicy:'from-start' });
const event = (sequence,type,payload) => ({schemaVersion:1,event_id:`${sequence}${'3333333'}-3333-4333-8333-333333333333`,session_id:id2,sequence,occurred_at:'2026-10-24T00:00:00Z',context:ctx,type,payload});

test('open contract accepts Lumora context and rejects credentials/resume', () => {
  assert.equal(validateOpen(open()).context.media_file_id, 9);
  assert.throws(() => validateOpen({...open(), startPolicy:'resume'}), /resume/);
  assert.throws(() => validateOpen({...open(), location:{uri:'https://u:p@example/a',type:'webdav'}}), /URI/);
});
test('commands are session-scoped and bounded', () => {
  assert.equal(validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'seek',args:{position_sec:2}},{activeSession:id2,duration:3}).action,'seek');
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id,action:'stop',args:{}},{activeSession:id2}), /stale/);
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'setVolume',args:{volume:101}},{activeSession:id2}), /100/);
});
test('track selection is a bounded session command', () => {
  assert.equal(validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_type:'audio',track_id:2}},{activeSession:id2}).action,'selectTrack');
  assert.equal(validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_type:'sub',track_id:null}},{activeSession:id2}).args.track_id,null);
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_type:'sub',track_id:0}},{activeSession:id2}), /positive/);
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_type:'audio',track_id:null}},{activeSession:id2}), /positive/);
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_type:'video',track_id:2}},{activeSession:id2}), /track type/);
  assert.throws(() => validateCommand({schemaVersion:1,request_id:id,session_id:id2,action:'selectTrack',args:{track_id:2,property:'aid'}},{activeSession:id2}), /unexpected/);
});
test('events are contiguous, deduplicated and terminal', () => {
  const cursor = new EventCursor(id2,ctx);
  const started = event(1,'started',{played_at:1792800000});
  assert.equal(cursor.accept(started),'accepted');
  assert.deepEqual(historyProjection(started),{work_id:7,media_file_id:9,played_at:1792800000});
  assert.equal(cursor.accept(started),'duplicate');
  assert.throws(() => cursor.accept(event(3,'progress',{position_sec:2,duration_sec:10})), /gap/);
  assert.equal(cursor.accept(event(2,'progress',{position_sec:2,duration_sec:10})),'accepted');
  assert.equal(cursor.accept(event(3,'ended',{reason:'eof'})),'accepted');
  assert.throws(() => cursor.accept(event(4,'stopped',{reason:'user'})), /terminal/);
});
test('event validator rejects unsafe error and invalid ordering data', () => {
  assert.throws(() => validateEvent(event(1,'error',{code:'arbitrary command',retryable:false})), /error code/);
  assert.throws(() => validateEvent({...event(1,'progress',{position_sec:0,duration_sec:null}),occurred_at:'not-a-date'}), /timestamp/);
});
