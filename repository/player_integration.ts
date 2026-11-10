/** Lumora-owned Integration v1 event transaction. No engine/window access. */
import type {Db} from './db.ts';
import {tx,now} from './db.ts';
import {assertPlaybackIdentity,PlaybackEventError} from './playback_event.ts';
import {appendHistory,upsertState,bumpPlayCount} from './playback.ts';
import {validateEvent} from './player_contract.mjs';

export function recordPlayerEvent(db:Db, raw:unknown) {
 let e:any;
 try {e=validateEvent(raw);} catch {throw new PlaybackEventError('validation_failed','invalid_player_event');}
 const c=e.context;
 // Canonicalize property order, including context and the validated payload.
 const context=JSON.stringify([c.work_id,c.work_kind,c.media_file_id,c.episode_id]);
 const canonical=JSON.stringify([e.schemaVersion,e.event_id,e.session_id,e.sequence,e.occurred_at,context,e.type,
   Object.keys(e.payload).sort().map(k=>[k,e.payload[k]])]);
 return tx(db,()=>{
  const prior=db.prepare('SELECT canonical_json FROM lumora_player_event WHERE event_id=?').get(e.event_id);
  if(prior){if(prior.canonical_json!==canonical)throw new PlaybackEventError('conflict','player_event_id_conflict');return {status:'duplicate',event_id:e.event_id};}
  assertPlaybackIdentity(db,c.work_id,c.media_file_id,c.episode_id,c.work_kind);
  let session=db.prepare('SELECT * FROM lumora_player_session WHERE session_id=?').get(e.session_id);
  if(!session){
   if(e.sequence!==1||e.type!=='stateChanged'||e.payload.state!=='opening')throw new PlaybackEventError('conflict','player_session_sequence_missing_open');
   db.prepare('UPDATE lumora_player_session SET active=0 WHERE active=1').run();
   db.prepare('INSERT INTO lumora_player_session(session_id,context_json,sequence) VALUES(?,?,0)').run(e.session_id,context);
   session=db.prepare('SELECT * FROM lumora_player_session WHERE session_id=?').get(e.session_id)!;
  }
  if(!session.active)throw new PlaybackEventError('conflict','stale_player_session');
  if(session.context_json!==context)throw new PlaybackEventError('conflict','player_session_identity_conflict');
  if(session.terminal)throw new PlaybackEventError('conflict','terminal_player_session');
  if(e.sequence!==Number(session.sequence)+1)throw new PlaybackEventError('conflict','player_event_sequence_conflict');
  const state=db.prepare('SELECT work_id,episode_id FROM playback_state WHERE media_file_id=?').get(c.media_file_id);
  if(state&&(state.work_id!==c.work_id||(state.episode_id??null)!==c.episode_id))throw new PlaybackEventError('conflict','playback_state_identity_conflict');
  if(e.type==='started'){
   if(session.history_id!==null)throw new PlaybackEventError('conflict','player_session_already_started');
   const at=e.payload.played_at;
   upsertState(db,{...c,position_sec:0,last_played_at:at,player:'lumora-player',confidence:'exact'});
   const id=appendHistory(db,{...c,started_at:at,position_from:0,player:'lumora-player'});
   bumpPlayCount(db,c.media_file_id);
   db.prepare('UPDATE lumora_player_session SET started_at=?,history_id=? WHERE session_id=?').run(at,id,e.session_id);
  }
  if(e.type==='progress'){
   if(session.history_id===null)throw new PlaybackEventError('conflict','player_progress_before_started');
   const p=e.payload;
   upsertState(db,{...c,position_sec:p.position_sec,duration_sec:p.duration_sec,last_played_at:Number(session.started_at),player:'lumora-player',confidence:'exact'});
  }
  if(e.type==='ended'&&session.history_id!==null){
   db.prepare('UPDATE playback_state SET completed=1,updated_at=? WHERE media_file_id=?').run(now(),c.media_file_id);
  }
  db.prepare('INSERT INTO lumora_player_event VALUES(?,?,?,?,?)').run(e.event_id,e.session_id,e.sequence,canonical,now());
  db.prepare('UPDATE lumora_player_session SET sequence=?,terminal=? WHERE session_id=?').run(e.sequence,['ended','stopped','error'].includes(e.type)?1:0,e.session_id);
  return {status:'accepted',event_id:e.event_id};
 });
}
