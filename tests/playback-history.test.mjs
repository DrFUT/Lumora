import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {openDb,applyMigrations,schemaVersion,tx} from '../repository/db.ts';
import {recordStartedEvent} from '../repository/playback_event.ts';
import {resolveForPlayback,handle} from '../service/ipc_host.ts';
import {seed} from './playback-history-fixture.mjs';

const root=resolve('.rc-runtime/playback-history-closure');mkdirSync(root,{recursive:true});
const folder=()=>mkdtempSync(join(root,'case-'));
const fixture=()=>seed(folder());
const event=(f,extra={})=>({schemaVersion:1,event_id:randomUUID(),session_id:randomUUID(),
  work_id:f.work,work_kind:'movie',media_file_id:f.selected,episode_id:null,
  played_at:1700000123,time_source:'player_launch',...extra});
const request=e=>({cmd:'playback_update',args:{event:e}});
const submit=(f,e)=>handle(request(e),{dbPath:f.dbPath});
function inspect(f) {
  const db=new DatabaseSync(f.dbPath,{readOnly:true});
  try{return {history:db.prepare('SELECT * FROM play_history ORDER BY id').all(),state:db.prepare('SELECT * FROM playback_state').all(),receipts:db.prepare('SELECT * FROM playback_event_receipt').all()};}finally{db.close();}
}
function cli(f,e) {
  const r=spawnSync(process.execPath,['--experimental-strip-types','service/ipc_host.ts',JSON.stringify(request(e))],{encoding:'utf8',env:{...process.env,LUMORA_DB_PATH:f.dbPath,LUMORA_MIGRATIONS_DIR:resolve('src-tauri/migrations')},windowsHide:true});
  const result=JSON.parse(r.stdout);assert.equal(r.status,result.ok?0:1,r.stderr);return result;
}
function concurrent(f,e) {
  return new Promise((res,rej)=>{
    const child=spawn(process.execPath,['--experimental-strip-types','service/ipc_host.ts',JSON.stringify(request(e))],{env:{...process.env,LUMORA_DB_PATH:f.dbPath,LUMORA_MIGRATIONS_DIR:resolve('src-tauri/migrations')},windowsHide:true});
    let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);child.on('error',rej);
    child.on('exit',code=>{try{assert.equal(code,0,err);res(JSON.parse(out));}catch(e){rej(e);}});
  });
}

test('production resolve preserves explicit non-primary identity and original played_at',async()=>{
  const f=fixture();
  const r=await resolveForPlayback({cmd:'play_resolve',args:{workId:`movie:${f.work}`,mediaFileId:f.selected}},{dbPath:f.dbPath});
  assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.data.context.media_file_id,f.selected);
  assert.ok(r.data.location.uri.endsWith('/selected.mp4'));
  const e=event(f,{event_id:r.data.eventId,session_id:r.data.sessionId,...r.data.context});
  assert.equal(cli(f,e).data.status,'accepted');
  const s=inspect(f);assert.equal(s.history[0].media_file_id,f.selected);assert.equal(s.history[0].started_at,e.played_at);
  assert.equal(s.state[0].last_played_at,e.played_at);assert.equal(s.state[0].play_count,1);
  assert.equal(s.receipts.length,1);
});

test('default resolution freezes the selected primary before an actual primary switch',async()=>{
  const f=fixture();
  const r=await resolveForPlayback({cmd:'play_resolve',args:{workId:`movie:${f.work}`}},{dbPath:f.dbPath});
  assert.equal(r.ok,true,JSON.stringify(r));
  assert.equal(r.data.context.media_file_id,f.primary);
  assert.ok(r.data.location.uri.endsWith('/primary.mp4'));
  const e=event(f,{event_id:r.data.eventId,session_id:r.data.sessionId,...r.data.context});
  const db=openDb({path:f.dbPath});
  db.prepare('UPDATE media_file SET is_primary=CASE WHEN id=? THEN 1 ELSE 0 END WHERE work_id=?').run(f.selected,f.work);
  assert.equal(db.prepare('SELECT id FROM media_file WHERE work_id=? AND is_primary=1').get(f.work).id,f.selected);
  db.close();
  assert.equal(cli(f,e).data.status,'accepted');
  const s=inspect(f);
  assert.equal(s.history[0].media_file_id,f.primary);
  assert.equal(s.history[0].started_at,e.played_at);
  assert.equal(s.state[0].media_file_id,f.primary);
  assert.equal(s.state[0].play_count,1);
});
test('same event duplicates across independent IPC processes without recounting; content and session reuse conflict',()=>{
  const f=fixture(),e=event(f);assert.equal(cli(f,e).data.status,'accepted');
  assert.equal(cli(f,e).data.status,'duplicate');
  assert.equal(cli(f,{...e,played_at:e.played_at+1}).error.code,'conflict');
  assert.equal(cli(f,{...e,media_file_id:f.primary}).error.code,'conflict');
  assert.equal(cli(f,{...e,event_id:randomUUID()}).error.code,'conflict');
  assert.equal(inspect(f).history.length,1);assert.equal(inspect(f).state[0].play_count,1);
});
test('four concurrent production IPC processes commit exactly once',async()=>{
  const f=fixture(),e=event(f),r=await Promise.all(Array.from({length:4},()=>concurrent(f,e)));
  for(const x of r)assert.equal(x.ok,true,JSON.stringify(x));
  assert.equal(r.filter(x=>x.data.status==='accepted').length,1);assert.equal(r.filter(x=>x.data.status==='duplicate').length,3);
  assert.equal(inspect(f).history.length,1);assert.equal(inspect(f).state[0].play_count,1);
});
test('different media in the same work and different sessions remain separate playbacks',()=>{
  const f=fixture();assert.equal(submit(f,event(f)).ok,true);
  assert.equal(submit(f,event(f,{media_file_id:f.primary})).ok,true);
  assert.equal(submit(f,event(f)).ok,true);
  const s=inspect(f);assert.equal(s.history.length,3);assert.equal(s.state.find(x=>x.media_file_id===f.selected).play_count,2);
});
test('invalid or conflicting work/media/episode identities never fall back',async()=>{
  const f=fixture();
  for(const extra of [{media_file_id:f.foreign},{episode_id:f.episode},{work_kind:'series'},
    {media_file_id:f.malformed,episode_id:f.wrongEpisode},{work_id:f.other}]) {
    assert.equal(submit(f,event(f,extra)).error.code,'conflict');
  }
  const e=event(f,{work_id:f.series,work_kind:'series',media_file_id:f.episodeFile,episode_id:f.episode});
  assert.equal(submit(f,e).ok,true);
  for(const args of [{mediaFileId:f.foreign},{mediaFileId:f.malformed},{mediaFileId:999999},
    {mediaFileId:f.selected,episodeId:f.episode},{mediaFileId:1.5}]) {
    const r=await resolveForPlayback({cmd:'play_resolve',args:{workId:`movie:${f.work}`,...args}},{dbPath:f.dbPath});
    assert.equal(r.ok,false,JSON.stringify(r));
  }
  assert.equal(inspect(f).history.length,1);
});
test('invalid exact events cannot fall through to the legacy writer',()=>{
  const f=fixture();
  for(const e of [null,{},event(f,{played_at:NaN}),event(f,{played_at:0}),event(f,{event_id:'x'}),event(f,{extra:true})])
    assert.equal(submit(f,e).ok,false);
  assert.equal(handle({cmd:'playback_update',args:{event:event(f),workId:`movie:${f.work}`,posSec:1}},{dbPath:f.dbPath}).ok,false);
  assert.equal(inspect(f).history.length,0);
});
test('history, count and receipt failures roll everything back and allow original event retry',()=>{
  for(const table of ['play_history','playback_state','playback_event_receipt']) {
    const f=fixture(),e=event(f),db=openDb({path:f.dbPath});
    db.exec(`CREATE TRIGGER deny BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'forced_write_failure'); END`);db.close();
    assert.equal(submit(f,e).ok,false);
    const s=inspect(f);assert.equal(s.history.length,0);assert.equal(s.state.length,0);assert.equal(s.receipts.length,0);
    const repair=openDb({path:f.dbPath});repair.exec('DROP TRIGGER deny');repair.close();
    assert.equal(submit(f,e).data.status,'accepted');assert.equal(inspect(f).state[0].play_count,1);
  }
});
test('count update failure rolls back a new history and receipt on an existing state',()=>{
  const f=fixture();submit(f,event(f));const db=openDb({path:f.dbPath});
  db.exec("CREATE TRIGGER deny_count BEFORE UPDATE OF play_count ON playback_state BEGIN SELECT RAISE(ABORT,'forced_count_failure'); END");db.close();
  const e=event(f);assert.equal(submit(f,e).ok,false);assert.equal(inspect(f).history.length,1);assert.equal(inspect(f).receipts.length,1);
  const repair=openDb({path:f.dbPath});repair.exec('DROP TRIGGER deny_count');repair.close();
  assert.equal(submit(f,e).ok,true);assert.equal(inspect(f).state[0].play_count,2);
});

test('deferred constraint failure at COMMIT reports failure, rolls back and permits the same event retry',()=>{
  const f=fixture(),e=event(f),db=openDb({path:f.dbPath});
  db.exec(`CREATE TABLE commit_guard(work_id INTEGER REFERENCES work(id) DEFERRABLE INITIALLY DEFERRED);
    CREATE TRIGGER deny_commit AFTER INSERT ON playback_event_receipt
    BEGIN INSERT INTO commit_guard(work_id) VALUES(-1); END`);
  db.close();
  const result=submit(f,e);
  assert.equal(result.ok,false,JSON.stringify(result));
  const s=inspect(f);
  assert.equal(s.history.length,0);assert.equal(s.state.length,0);assert.equal(s.receipts.length,0);
  const repair=openDb({path:f.dbPath});
  assert.equal(repair.prepare('SELECT count(*) n FROM commit_guard').get().n,0);
  repair.exec('DROP TRIGGER deny_commit');repair.close();
  assert.equal(cli(f,e).data.status,'accepted');
  assert.equal(inspect(f).state[0].play_count,1);
});
test('response lost after COMMIT: terminated receiver can replay the original event without recounting',async()=>{
  const f=fixture(),e=event(f),input=join(f.folder,'request.json'),marker=join(f.folder,'committed.json');
  writeFileSync(input,JSON.stringify(request(e)));
  const child=spawn(process.execPath,['--experimental-strip-types','tests/playback-history-worker.mjs','commit-wait',f.dbPath,input],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let err='';child.stderr.on('data',v=>err+=v);const exited=new Promise(r=>child.once('exit',r));
  try {
    const deadline=Date.now()+15000;while(!existsSync(marker)){assert.equal(child.exitCode,null,err);if(Date.now()>deadline)throw new Error('commit marker timeout '+err);await delay(30);}
    assert.equal(JSON.parse(readFileSync(marker)).ok,true);child.kill();await exited;
    assert.equal(cli(f,e).data.status,'duplicate');assert.equal(inspect(f).history.length,1);assert.equal(inspect(f).state[0].play_count,1);
  }finally{if(child.exitCode===null)child.kill();}
});
test('BEGIN lock failure does not poison transaction depth on a reused connection',()=>{
  const f=fixture(),lock=openDb({path:f.dbPath}),db=openDb({path:f.dbPath});lock.exec('BEGIN IMMEDIATE');
  assert.throws(()=>recordStartedEvent(db,event(f)),/locked|busy/i);lock.exec('ROLLBACK');lock.close();
  assert.throws(()=>tx(db,()=>{db.prepare("INSERT INTO work(kind,title,created_at,updated_at) VALUES('movie','must rollback',1,1)").run();throw new Error('rollback sentinel');}),/rollback sentinel/);
  assert.equal(db.prepare("SELECT count(*) n FROM work WHERE title='must rollback'").get().n,0);
  assert.equal(recordStartedEvent(db,event(f)).status,'accepted');db.close();
});
test('late event preserves newer progress; existing conflicting state rejects without repair',()=>{
  const f=fixture();submit(f,event(f,{played_at:1800000000}));submit(f,event(f,{played_at:1700000000}));
  assert.equal(inspect(f).state[0].last_played_at,1800000000);assert.equal(inspect(f).state[0].play_count,2);
  const db=openDb({path:f.dbPath});db.prepare('UPDATE playback_state SET work_id=?').run(f.other);db.close();
  assert.equal(submit(f,event(f)).error.code,'conflict');assert.equal(inspect(f).history.length,2);
});
test('receipt survives history/catalog deletion, preventing resurrection on retry',()=>{
  const f=fixture(),e=event(f);submit(f,e);const db=openDb({path:f.dbPath});db.prepare('DELETE FROM work WHERE id=?').run(f.work);db.close();
  assert.equal(cli(f,e).data.status,'duplicate');assert.equal(inspect(f).history.length,0);assert.equal(inspect(f).receipts.length,1);
});
test('v8 upgrade preserves old duplicate/nullable history; repeated migration skips; failure retains v8',()=>{
  function v8(path) {
    const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
    const files=['0001_init.sql','0002_scan.sql','0003_match.sql','0004_webdav.sql','0005_webdav_range.sql','0006_cache_hit.sql','0007_section.sql','0008_work_presentation.sql'];
    for(const file of files)db.exec(readFileSync(resolve('src-tauri/migrations',file),'utf8'));
    db.exec("PRAGMA user_version=8; INSERT INTO work(id,kind,title,created_at,updated_at) VALUES(1,'movie','old',1,1); INSERT INTO play_history(work_id,started_at,created_at) VALUES(1,1,1),(1,1,1)");return db;
  }
  const path=join(folder(),'v8.db'),old=v8(path);old.close();const db=openDb({path});
  assert.equal(schemaVersion(db),10);assert.equal(db.prepare('SELECT count(*) n FROM play_history').get().n,2);
  assert.equal(db.prepare('SELECT count(*) n FROM playback_event_receipt').get().n,0);assert.equal(applyMigrations(db),0);db.close();
  const bad=v8(join(folder(),'failure.db'));bad.exec('CREATE TABLE playback_event_receipt(unexpected TEXT)');
  assert.throws(()=>applyMigrations(bad),/0009/);assert.equal(schemaVersion(bad),8);assert.equal(bad.prepare('SELECT count(*) n FROM play_history').get().n,2);
  bad.exec('DROP TABLE playback_event_receipt');assert.equal(applyMigrations(bad),2);bad.close();
});
test('legacy work-only IPC cannot bypass exact identity and persistent receipts',()=>{
  const f=fixture();assert.equal(handle({cmd:'playback_update',args:{workId:`movie:${f.work}`,posSec:10,durSec:100}},{dbPath:f.dbPath}).error.code,'validation_failed');
  const s=inspect(f);assert.equal(s.history.length,0);assert.equal(s.state.length,0);
  assert.equal(s.receipts.length,0);
});
test('read-only database failure leaves no receipt and original event can retry on writable connection',()=>{
  const f=fixture(),e=event(f),db=new DatabaseSync(f.dbPath,{readOnly:true});
  assert.throws(()=>recordStartedEvent(db,e),/readonly|read.only/i);db.close();
  assert.equal(inspect(f).receipts.length,0);assert.equal(submit(f,e).data.status,'accepted');
});
test('canonical event hashing ignores object key order and normalizes UUID casing',()=>{
  const f=fixture(),e=event(f);assert.equal(submit(f,e).data.status,'accepted');
  const reordered=Object.fromEntries(Object.entries({...e,event_id:e.event_id.toUpperCase(),session_id:e.session_id.toUpperCase()}).reverse());
  assert.equal(submit(f,reordered).data.status,'duplicate');assert.equal(inspect(f).history.length,1);
});
test('concurrent production IPC can upgrade an isolated v8 database before accepting one event',async()=>{
  const f=fixture(),e=event(f),db=openDb({path:f.dbPath});db.exec('DROP TABLE lumora_player_event; DROP TABLE lumora_player_session; DROP TABLE playback_event_receipt; PRAGMA user_version=8');db.close();
  const results=await Promise.all(Array.from({length:4},()=>concurrent(f,e)));
  for(const result of results)assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(results.filter(r=>r.data.status==='accepted').length,1);assert.equal(inspect(f).state[0].play_count,1);
});
