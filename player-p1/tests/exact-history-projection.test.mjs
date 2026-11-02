import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {EventReceiptStore} from '../integration/event-receipt-store.mjs';

test('exact history projection is atomic, session-idempotent and maps selected non-primary media',()=>{
 const folder=fileURLToPath(new URL('../evidence/local/exact-history-contract-'+randomUUID()+'/',import.meta.url));mkdirSync(folder,{recursive:true});
 const media='file:///p1-isolated/selected.mp4',context={work_id:101,work_kind:'movie',media_file_id:202,episode_id:null};
 writeFileSync(folder+'request.json',JSON.stringify({context,location:{uri:media}}));
 const seeded=spawnSync(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('../probes/seed-exact-history.mjs',import.meta.url)),folder],{encoding:'utf8'});
 assert.equal(seeded.status,0,seeded.stderr);
 const db=folder+'events.db',session_id=randomUUID(),played_at=1700000123;
 const event=(sequence,event_id=randomUUID(),time=played_at)=>({schemaVersion:1,event_id,session_id,sequence,occurred_at:'2026-10-27T00:00:00Z',context,type:'started',payload:{played_at:time}});
 let store=new EventReceiptStore(db,{exactHistory:true});
 try{
  const first=event(1);assert.equal(store.accept(first).status,'accepted');
  store.close();
  store=new EventReceiptStore(db,{exactHistory:true});
  assert.equal(store.accept(first).status,'duplicate');
  assert.equal(store.accept(event(2,randomUUID(),played_at)).status,'accepted');
  assert.throws(()=>store.accept(event(3,randomUUID(),played_at+1)),/HISTORY_SESSION_CONFLICT/);
  const invalid={...event(3),context:{...context,work_id:101+10000}};
  assert.throws(()=>store.accept(invalid),/session_context_conflict/);
  const check=new DatabaseSync(db,{readOnly:true});
  const rows=check.prepare('SELECT h.work_id,h.media_file_id,h.started_at AS played_at,h.position_from,h.position_to,h.duration_sec,m.is_primary FROM play_history h JOIN media_file m ON m.id=h.media_file_id ORDER BY h.id').all().map(row=>JSON.parse(JSON.stringify(row)));
  const receipts=check.prepare('SELECT COUNT(*) count FROM p1_event_receipt').get().count;
  const integrity=check.prepare('PRAGMA integrity_check').get().integrity_check;check.close();
  assert.deepEqual(rows,[{work_id:101,media_file_id:202,played_at,position_from:0,position_to:null,duration_sec:null,is_primary:0}]);
  assert.equal(receipts,2);assert.equal(integrity,'ok');
  writeFileSync(folder+'result.json',JSON.stringify({status:'PASS',seed:JSON.parse(seeded.stdout),sameEventReplay:'duplicate',sameSessionSameMapping:'single-history-row',conflictingPlayedAt:'transaction-rolled-back',invalidContext:'transaction-rolled-back',rows,receipts,integrity},null,2));
 }finally{try{store.close()}catch{}}
});
