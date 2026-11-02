// Reopen the final application databases read-only, independently of the UI.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const folder=resolve(process.argv[2]);const results=[];
for(const kind of ['alist','openlist']){
 const path=join(folder,kind,'library.db'),db=new DatabaseSync(path,{readOnly:true,timeout:5000});
 try{
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  const sessions=db.prepare('SELECT * FROM lumora_player_session').all(),history=db.prepare('SELECT * FROM play_history').all(),events=db.prepare('SELECT * FROM lumora_player_event ORDER BY session_id,sequence').all(),states=db.prepare('SELECT * FROM playback_state').all();
  const histories=new Map(history.map(h=>[h.id,h]));let starts=0;
  for(const session of sessions){
   const rows=events.filter(e=>e.session_id===session.session_id);assert.equal(rows.length,session.sequence);
   const started=[];
   for(let i=0;i<rows.length;i++){
    const row=rows[i],e=JSON.parse(row.canonical_json);
    assert.equal(row.sequence,i+1);assert.equal(e[3],i+1);assert.equal(e[1],row.event_id);assert.equal(e[2],session.session_id);assert.equal(e[5],session.context_json);
    if(e[6]==='started')started.push(e);
   }
   assert.equal(started.length,session.history_id===null?0:1);
   if(started.length){const c=JSON.parse(session.context_json),h=histories.get(session.history_id),payload=Object.fromEntries(started[0][7]);assert.ok(h);assert.equal(h.work_id,c[0]);assert.equal(h.media_file_id,c[2]);assert.equal(h.episode_id,c[3]);assert.equal(h.started_at,payload.played_at);assert.equal(session.started_at,payload.played_at);assert.equal(h.player,'lumora-player');assert.ok(Math.abs(Date.parse(started[0][4])/1000-payload.played_at)<1);starts++;}
  }
  assert.equal(starts,history.length);assert.equal(new Set(events.map(e=>e.event_id)).size,events.length);
  for(const s of states){const hs=history.filter(h=>h.media_file_id===s.media_file_id);assert.equal(s.play_count,hs.length);assert.ok(Number.isFinite(s.position_sec)&&s.position_sec>=0);assert.ok(hs.every(h=>h.work_id===s.work_id&&h.episode_id===s.episode_id));}
  results.push({kind,status:'PASS',integrity:'ok',foreignKeys:'ok',history:history.length,sessions:sessions.length,events:events.length,exactStarts:starts,contiguousSequences:true,exactContextAndStartTimes:true,countsMatch:true,databaseSha256:createHash('sha256').update(readFileSync(path)).digest('hex')});
 }finally{db.close();}
}
writeFileSync(join(folder,'independent-database-audit.json'),JSON.stringify({status:'PASS',results},null,2));console.log(JSON.stringify({folder,status:'PASS',results}));
