import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const folder=process.argv[2],launch=JSON.parse(readFileSync(join(folder,'launch.json'),'utf8'));
const db=new DatabaseSync(join(folder,'events.db'),{readOnly:true});
try{
 const integrity=db.prepare('PRAGMA integrity_check').all();
 const events=db.prepare('SELECT canonical_json FROM p1_event_receipt ORDER BY rowid').all().map(v=>JSON.parse(v.canonical_json));
 const histories=db.prepare('SELECT session_id,work_id,media_file_id,played_at FROM p1_watch_history ORDER BY rowid').all();
 const checks=[{name:'sqlite-integrity',ok:integrity.length===1&&integrity[0].integrity_check==='ok'}];
 const sessions=[...new Set(events.map(e=>e.session_id))].map(session_id=>{
  const list=events.filter(e=>e.session_id===session_id),started=list.filter(e=>e.type==='started'),terminal=list.filter(e=>['ended','stopped','error'].includes(e.type));
  checks.push({name:'sequence-'+session_id,ok:list.every((e,i)=>e.sequence===i+1)});
  checks.push({name:'context-'+session_id,ok:list.every(e=>e.context.work_id===launch.context.work_id&&e.context.media_file_id===launch.context.media_file_id)});
  checks.push({name:'one-started-'+session_id,ok:started.length<2});
  checks.push({name:'terminal-last-'+session_id,ok:terminal.length<=1&&(!terminal.length||list.at(-1).event_id===terminal[0].event_id)});
  const rows=histories.filter(h=>h.session_id===session_id);
  checks.push({name:'history-matches-started-'+session_id,ok:rows.length===started.length&&rows.every(h=>h.work_id===launch.context.work_id&&h.media_file_id===launch.context.media_file_id&&h.played_at===started[0].payload.played_at)});
  return {session_id,event_count:list.length,event_types:list.map(e=>e.type),started_count:started.length,terminal:terminal.map(e=>({type:e.type,payload:e.payload}))};
 });
 const expected=launch.case==='missing'?'error':launch.case==='eof'?'ended':launch.case==='helper-crash'?'error':['host-kill','bridge-crash','history-failure','journal-failure'].includes(launch.case)?null:'stopped';
 checks.push({name:'expected-session-count',ok:sessions.length===(['controls','repeat','lifecycle'].includes(launch.case)?2:launch.case==='cycles'?20:1)});
 if(expected)checks.push({name:'expected-terminal',ok:sessions.every(s=>s.terminal.length===1&&s.terminal[0].type===expected)});
 checks.push({name:'expected-history-count',ok:histories.length===(['missing','history-failure'].includes(launch.case)?0:sessions.length)});
 let exact=[];
 if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='p1_history_projection'").get()){
  exact=db.prepare('SELECT p.session_id,h.media_file_id,h.work_id,h.started_at AS played_at,h.position_from,h.position_to,h.duration_sec,m.is_primary FROM p1_history_projection p JOIN play_history h ON h.id=p.history_id JOIN media_file m ON m.id=h.media_file_id ORDER BY h.id').all();
  checks.push({name:'exact-projection-count',ok:exact.length===histories.length});
  checks.push({name:'exact-selected-nonprimary-and-original-time',ok:exact.every(row=>histories.some(h=>h.session_id===row.session_id&&h.media_file_id===row.media_file_id&&h.work_id===row.work_id&&h.played_at===row.played_at)&&row.is_primary===0)});
  checks.push({name:'no-progress-persistence',ok:exact.every(row=>row.position_from===0&&row.position_to===null&&row.duration_sec===null)});
 }
 checks.push({name:'foreign-keys-valid',ok:db.prepare('PRAGMA foreign_key_check').all().length===0});
 console.log(JSON.stringify({status:checks.every(c=>c.ok)?'PASS':'FAIL',case:launch.case,integrity,sessions,histories,exact,checks,force_exit_note:['host-kill','bridge-crash','history-failure','journal-failure'].includes(launch.case)?'Terminal persistence is not promised when the host/bridge/storage pipeline dies; inspect UI error and committed records separately.':null}));
}finally{db.close();}
