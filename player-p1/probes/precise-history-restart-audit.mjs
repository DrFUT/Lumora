// Read unchanged production resolution/repositories; all writes use new P1 DBs.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {upsertScanFile} from '../../repository/scan.ts';
import {getPlaybackFile} from '../../repository/media_file.ts';
import {insertSeason,insertEpisode} from '../../repository/episode.ts';
import {resolveForPlayback,handle} from '../../service/ipc_host.ts';
import {EventReceiptStore} from '../integration/event-receipt-store.mjs';
import {validateExactRequest} from '../integration/exact-history-projection.mjs';
const root=resolve(import.meta.dirname,'..'),local=resolve(root,'evidence/local'),script=fileURLToPath(import.meta.url);
const json=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2));
const guard=p=>{p=resolve(p);const r=relative(local,p);if(!r||r.startsWith('..')||r.includes(':'))throw new Error('P1_ISOLATION_REQUIRED');return p;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(process.argv[2]==='--worker'){
 const folder=guard(process.argv[3]),input=process.argv[4];if(!/^[a-z0-9-]+\.json$/.test(input))throw new Error('FIXED_INPUT_REQUIRED');
 const mode=process.argv[5]??'normal',event=JSON.parse(readFileSync(join(folder,input),'utf8'));
 const store=new EventReceiptStore(join(folder,'exact.db'),{exactHistory:true});
 try{const accepted=store.accept(event);if(mode==='commit-wait'){
   json(join(folder,'committed-before-lost-reply.json'),{pid:process.pid,event_id:event.event_id,committed:true});
   // Parent force-terminates this worker after COMMIT and before response/close.
   setInterval(()=>{},1000);
  }else{store.close();process.stdout.write(JSON.stringify({ok:true,pid:process.pid,result:accepted}));}
 }catch(error){store.close();process.stdout.write(JSON.stringify({ok:false,pid:process.pid,error:error.message}));process.exitCode=2;}
}else{
 const folder=join(local,'precise-history-restart-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(folder);
 try{
 json(join(folder,'request.json'),{context:{work_id:101,work_kind:'movie',media_file_id:202,episode_id:null},location:{uri:'file:///p1-isolated/seed.mp4'}});
 const seed=spawnSync(process.execPath,['--experimental-strip-types',join(root,'probes/seed-exact-history.mjs'),folder],{encoding:'utf8'});if(seed.status)throw new Error('SEED_FAILED');
 const checks={},workers=[];let db=new DatabaseSync(join(folder,'events.db'));
 db.exec('PRAGMA foreign_keys=ON');db.prepare('UPDATE library SET root_path=? WHERE id=901').run(folder);
 for(const name of ['selected-from-scan.mp4','other-primary.mp4','new-primary.mp4'])writeFileSync(join(folder,name),'P1 resolver existence fixture; not playable media');
 const scanInput={source_id:901,library_id:901,rel_path:'selected-from-scan.mp4',file_name:'selected-from-scan.mp4',work_id:101,is_primary:false,size_bytes:100,mtime:1700000000};
 const selected=upsertScanFile(db,scanInput),rescan=upsertScanFile(db,scanInput);
 const context={work_id:101,work_kind:'movie',media_file_id:selected.id,episode_id:null};
 const request={context,location:{uri:pathToFileURL(join(folder,scanInput.rel_path)).href}};
 db.prepare('INSERT INTO p1_media_binding VALUES(?,?)').run(selected.id,createHash('sha256').update(request.location.uri).digest('hex'));
 const beforeId=getPlaybackFile(db,101)?.id;
 db.close();
 const beforeResolve=await resolveForPlayback({cmd:'play_resolve',args:{workId:'movie:101'}},{dbPath:join(folder,'events.db')});
 db=new DatabaseSync(join(folder,'events.db'));db.exec('PRAGMA foreign_keys=ON');
 const replacement=upsertScanFile(db,{...scanInput,rel_path:'new-primary.mp4',file_name:'new-primary.mp4',is_primary:false});
 db.prepare('UPDATE media_file SET is_primary=CASE WHEN id=? THEN 1 ELSE 0 END WHERE work_id=101').run(replacement.id);
 const afterId=getPlaybackFile(db,101)?.id;
 db.close();
 const afterResolve=await resolveForPlayback({cmd:'play_resolve',args:{workId:'movie:101'}},{dbPath:join(folder,'events.db')});
 db=new DatabaseSync(join(folder,'events.db'));db.exec('PRAGMA foreign_keys=ON');
 checks.scan_identity=selected.change==='new'&&rescan.id===selected.id&&rescan.change==='unchanged';
 checks.resolver_follows_current_primary=beforeId===10202&&afterId===replacement.id&&beforeResolve.ok&&afterResolve.ok&&beforeResolve.data.location.uri!==afterResolve.data.location.uri;
 checks.resolver_does_not_expose_media_id=beforeResolve.ok&&!('media_file_id' in beforeResolve.data)&&!('mediaFileId' in beforeResolve.data);
 // Real Repository episode rules, fixture series and unrelated series.
 const ts=Math.floor(Date.now()/1000);
 for(const id of [201,301])db.prepare('INSERT INTO work(id,kind,title,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,'series','P1 isolated series',ts,ts);
 const season=insertSeason(db,{work_id:201,season_number:1});
 const episode=insertEpisode(db,{work_id:201,season_id:season,episode_number:1});
 const episodeOther=insertEpisode(db,{work_id:201,season_id:season,episode_number:2});
 const epFile=upsertScanFile(db,{...scanInput,work_id:201,episode_id:episode,rel_path:'episode-selected.mp4',file_name:'episode-selected.mp4',is_primary:true});
 const otherFile=upsertScanFile(db,{...scanInput,work_id:201,episode_id:episodeOther,rel_path:'episode-other.mp4',file_name:'episode-other.mp4',is_primary:true});
 const episodeBefore=getPlaybackFile(db,201,episode)?.id;
 const wrongWork=getPlaybackFile(db,301,episode);
 db.prepare('UPDATE media_file SET missing_since=? WHERE id=?').run(ts,epFile.id);
 const missingEpisode=getPlaybackFile(db,201,episode);db.prepare('UPDATE media_file SET missing_since=NULL WHERE id=?').run(epFile.id);
 checks.episode_rules=episodeBefore===epFile.id&&wrongWork===null&&missingEpisode===null;
 db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close();
 copyFileSync(join(folder,'events.db'),join(folder,'exact.db'));
 validateExactRequest(join(folder,'exact.db'),request);json(join(folder,'selected-request.json'),request);
 const base={schemaVersion:1,event_id:randomUUID(),session_id:randomUUID(),sequence:1,occurred_at:'2023-11-14T22:15:23.900Z',context,type:'started',payload:{played_at:1700000123}};
 function save(name,event){json(join(folder,name+'.json'),event);return name+'.json';}
 function worker(name,event,mode){const input=save(name,event);const run=spawnSync(process.execPath,['--experimental-strip-types',script,'--worker',folder,input,mode??'normal'],{encoding:'utf8',timeout:15000});let value;try{value=JSON.parse(run.stdout)}catch{throw new Error('WORKER_NO_JSON '+name)};workers.push({name,exit_code:run.status,...value});return value;}
 const first=worker('first',base),restarted=worker('restart-replay',base),sameSession=worker('same-session-new-event',{...base,event_id:randomUUID(),sequence:2});
 const eventConflict=worker('event-conflict',{...base,payload:{played_at:base.payload.played_at+1}});
 const sessionConflict=worker('session-conflict',{...base,event_id:randomUUID(),sequence:3,payload:{played_at:base.payload.played_at+1}});
 const contextConflict=worker('context-conflict',{...base,event_id:randomUUID(),sequence:3,context:{...context,media_file_id:replacement.id}});
 const nextSession=worker('different-session',{...base,event_id:randomUUID(),session_id:randomUUID()});
 const episodeStarted={...base,event_id:randomUUID(),session_id:randomUUID(),context:{work_id:201,work_kind:'series',media_file_id:epFile.id,episode_id:episode}};
 const exactEpisode=worker('exact-episode',episodeStarted);
 const invalidEpisode=worker('wrong-episode-context',{...episodeStarted,event_id:randomUUID(),session_id:randomUUID(),context:{...episodeStarted.context,episode_id:episodeOther}});
 const failureEvent={...base,event_id:randomUUID(),session_id:randomUUID()};
 db=new DatabaseSync(join(folder,'exact.db'));const countBeforeFailure=db.prepare('SELECT COUNT(*) n FROM p1_event_receipt').get().n;
 db.exec("CREATE TRIGGER p1_deny_exact BEFORE INSERT ON play_history BEGIN SELECT RAISE(ABORT,'P1_EXACT_DENIED'); END");db.close();
 const failed=worker('write-failure',failureEvent);
 db=new DatabaseSync(join(folder,'exact.db'));const countAfterFailure=db.prepare('SELECT COUNT(*) n FROM p1_event_receipt').get().n;db.exec('DROP TRIGGER p1_deny_exact');db.close();
 const retry=worker('retry-after-rollback',failureEvent);
 // Abrupt exit AFTER the real accept() transaction COMMIT, before reply.
 const lost={...base,event_id:randomUUID(),session_id:randomUUID()},lostInput=save('lost-reply',lost);
 const child=spawn(process.execPath,['--experimental-strip-types',script,'--worker',folder,lostInput,'commit-wait'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 const exit=new Promise(r=>child.once('exit',(code,signal)=>r({code,signal})));const deadline=Date.now()+15000;
 while(!existsSync(join(folder,'committed-before-lost-reply.json'))){if(Date.now()>deadline){child.kill();throw new Error('COMMIT_MARKER_TIMEOUT')}await sleep(50)}
 child.kill('SIGKILL');const killed=await exit;
 const afterKill=worker('replay-after-forced-worker-exit',lost);
 // Concurrent independent workers race for the same persistent receipt.
 const concurrent={...base,event_id:randomUUID(),session_id:randomUUID()},concurrentInput=save('concurrent',concurrent);
 const concurrentResults=await Promise.all(Array.from({length:4},()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--experimental-strip-types',script,'--worker',folder,concurrentInput],{windowsHide:true});let output='';p.stdout.on('data',b=>output+=b);p.on('error',reject);p.on('exit',code=>{try{resolve({exit_code:code,...JSON.parse(output)})}catch{reject(new Error('CONCURRENT_NO_JSON'))}})})));
 db=new DatabaseSync(join(folder,'exact.db'),{readOnly:true});
 const rows=db.prepare('SELECT work_id,media_file_id,episode_id,started_at AS played_at,created_at,position_from,position_to,duration_sec FROM play_history ORDER BY id').all();
 const receipts=db.prepare('SELECT event_id,session_id,sequence FROM p1_event_receipt ORDER BY rowid').all();
 const stateCount=db.prepare('SELECT COUNT(*) n FROM playback_state').get().n;
 const integrity=db.prepare('PRAGMA integrity_check').get().integrity_check;db.close();
 checks.exact_first=first.ok&&first.result.status==='accepted';
 checks.new_process_replay=restarted.ok&&restarted.result.status==='duplicate'&&first.pid!==restarted.pid;
 checks.same_session_single_history=sameSession.ok&&sameSession.result.status==='accepted'&&rows.length===6;
 checks.event_conflict=eventConflict.error==='event_id_conflict';checks.session_conflict=sessionConflict.error==='HISTORY_SESSION_CONFLICT';
 checks.context_conflict=contextConflict.error==='session_context_conflict';
 checks.new_session=nextSession.ok&&nextSession.result.status==='accepted';
 checks.episode_exact=exactEpisode.ok&&invalidEpisode.error==='HISTORY_CONTEXT_MISMATCH'&&rows.filter(r=>r.media_file_id===epFile.id).length===1;
 checks.transaction_rollback=!failed.ok&&countBeforeFailure===countAfterFailure&&retry.ok&&retry.result.status==='accepted';
 checks.forced_exit_after_commit=afterKill.ok&&afterKill.result.status==='duplicate';
 checks.concurrent_exactly_one_accept=concurrentResults.filter(r=>r.ok&&r.result.status==='accepted').length===1&&concurrentResults.filter(r=>r.ok&&r.result.status==='duplicate').length===3;
 checks.original_played_at_preserved=rows.every(r=>r.played_at===1700000123&&r.created_at>r.played_at);
 checks.selected_media_preserved=rows.filter(r=>r.work_id===101).every(r=>r.media_file_id===selected.id);
 checks.no_resume_state=stateCount===0&&rows.every(r=>r.position_from===0&&r.position_to===null&&r.duration_sec===null);
 checks.integrity=integrity==='ok';
 // Compare legacy Service independently; never route exact writes through it.
 const legacy=await handle({cmd:'playback_update',args:{workId:'movie:101',posSec:0,durSec:null}},{dbPath:join(folder,'events.db')});
 db=new DatabaseSync(join(folder,'events.db'),{readOnly:true});const legacyRows=db.prepare('SELECT work_id,media_file_id,started_at FROM play_history').all();db.close();
 checks.legacy_gap_preserved=legacy.ok&&legacyRows.length===1&&legacyRows[0].media_file_id===replacement.id&&legacyRows[0].started_at!==1700000123;
 const sourcePaths=['../repository/scan.ts','../repository/media_file.ts','../repository/episode.ts','../service/playback_location.ts','../service/ipc_host.ts','../src-tauri/src/lib.rs','core/player-core.mjs','integration/event-receipt-store.mjs','integration/exact-history-projection.mjs'];
 const result={schemaVersion:1,status:Object.values(checks).every(Boolean)?'PASS':'FAIL',production_ipc:'BLOCKED; unchanged legacy Service still reselects primary and replaces time; Rust IPC not executed',scope:'production repositories/resolver in new isolated fixtures; existing P1 exact adapter in distinct independent processes; no production DB or IPC changes',at_utc:new Date().toISOString(),selected,scan_replay:rescan,beforeId,afterId,beforeResolve,afterResolve,episode:{episode,episodeOther,selected:epFile.id,other:otherFile.id,episodeBefore,wrongWork,missingEpisode},request,original_event:base,workers,killed_worker:{pid:child.pid,...killed,scope:'forced after real COMMIT before response; not a cut inside transaction'},concurrentResults,rows,receipts,legacyRows,checks,limitations:['Production Rust/Tauri exact port not implemented/invoked','Catalog selection fixture does not prove actual user library ID binding','URI binding validated only by existing P1 fixture adapter','Full application restart differs from worker process restart','played_at integer validated but wall-clock skew/future-time policy not implemented','One extra started receipt in same session is tested at storage layer, not as a valid second Core start','No cross-system exactly-once guarantee for external journal/notifications'],sourceFiles:sourcePaths.map(p=>({path:resolve(root,p),sha256:createHash('sha256').update(readFileSync(resolve(root,p))).digest('hex')}))};
 json(join(folder,'result.json'),result);console.log(JSON.stringify({status:result.status,evidence_directory:folder,checks}));process.exitCode=result.status==='PASS'?0:2;
 }catch(error){json(join(folder,'probe-error.json'),{status:'FAIL',error:error.message,stack:error.stack,scope:'isolated test probe; no production writes'});throw error;}
}
