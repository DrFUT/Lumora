// Execute unchanged production Service code against a new P1-only database.
// This is an audit of current limitations, not a new production adapter.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {handle} from '../../service/ipc_host.ts';
import {LumoraHistoryPort} from '../integration/lumora-history-port.mjs';

const root=fileURLToPath(new URL('..',import.meta.url)),local=resolve(root,'evidence/local');
const childFolder=process.argv[2]==='--worker'?resolve(process.argv[3]):null;
if(childFolder){
 const rel=relative(local,childFolder);if(!rel||rel.startsWith('..')||resolve(local,rel)!==childFolder)throw new Error('P1_ISOLATION_REQUIRED');
 const event=JSON.parse(readFileSync(join(childFolder,'event.json'),'utf8'));
 const port=new LumoraHistoryPort((cmd,args)=>handle({cmd,args},{dbPath:join(childFolder,'events.db')}));
 const result=await port.recordStarted(event);process.stdout.write(JSON.stringify(result));
}else{
 const folder=resolve(local,'production-history-audit-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(folder);
 const context={work_id:101,work_kind:'movie',media_file_id:202,episode_id:null};
 writeFileSync(join(folder,'request.json'),JSON.stringify({context,location:{uri:'file:///p1-isolated/selected.mp4'}}));
 const seed=spawnSync(process.execPath,['--experimental-strip-types',join(root,'probes/seed-exact-history.mjs'),folder],{encoding:'utf8'});
 if(seed.status!==0)throw new Error('ISOLATED_SEED_FAILED');
 const dbPath=join(folder,'events.db'),event={schemaVersion:1,event_id:randomUUID(),session_id:randomUUID(),sequence:1,occurred_at:'2023-11-14T22:15:23Z',context,type:'started',payload:{played_at:1700000123}};
 writeFileSync(join(folder,'event.json'),JSON.stringify(event));
 const calls=[];const port=new LumoraHistoryPort(async(cmd,args)=>{calls.push({cmd,args});return handle({cmd,args},{dbPath})});
 const first=await port.recordStarted(event),samePort=await port.recordStarted(event);
 const worker=spawnSync(process.execPath,['--experimental-strip-types',fileURLToPath(import.meta.url),'--worker',folder],{encoding:'utf8'});
 if(worker.status!==0)throw new Error('ISOLATED_WORKER_FAILED');
 const reopenedProcess=JSON.parse(worker.stdout);
 let db=new DatabaseSync(dbPath);const rows=db.prepare('SELECT work_id,media_file_id,started_at,position_from,duration_sec FROM play_history ORDER BY id').all();
 const states=db.prepare('SELECT media_file_id,work_id,position_sec,play_count FROM playback_state').all();
 // A supplied precise media/time/event/session does not extend the existing
 // Service contract. Verify its actual behavior with a separate call.
 db.close();
 const extra=await handle({cmd:'playback_update',args:{workId:'movie:101',posSec:0,durSec:null,media_file_id:202,played_at:event.payload.played_at,event_id:event.event_id,session_id:event.session_id}},{dbPath});
 db=new DatabaseSync(dbPath);const afterExtra=db.prepare('SELECT work_id,media_file_id,started_at FROM play_history ORDER BY id').all();
 const beforeCounts={history:afterExtra.length,state:db.prepare('SELECT COUNT(*) n FROM playback_state').get().n,play_count:db.prepare('SELECT SUM(play_count) n FROM playback_state').get().n};
 db.exec("CREATE TRIGGER p1_audit_deny_history BEFORE INSERT ON play_history BEGIN SELECT RAISE(ABORT,'P1_AUDIT_HISTORY_DENIED'); END");db.close();
 const failure=await handle({cmd:'playback_update',args:{workId:'movie:101',posSec:99,durSec:null}},{dbPath});
 db=new DatabaseSync(dbPath,{readOnly:true});
 const afterCounts={history:db.prepare('SELECT COUNT(*) n FROM play_history').get().n,state:db.prepare('SELECT COUNT(*) n FROM playback_state').get().n,play_count:db.prepare('SELECT SUM(play_count) n FROM playback_state').get().n};
 const positionAfterFailure=db.prepare('SELECT position_sec FROM playback_state').get().position_sec;
 const integrity=db.prepare('PRAGMA integrity_check').get().integrity_check;db.close();
 const checks={service_invoked:first.ok===true,local_duplicate_suppressed:samePort.data.duplicate===true&&calls.length===1,media_reselected:rows.length===2&&rows.every(r=>r.media_file_id===10202),event_time_not_transmitted:rows.every(r=>r.started_at!==event.payload.played_at),cross_process_duplicate_not_suppressed:reopenedProcess.data.duplicate===false&&rows.length===2,extra_fields_not_honored:extra.ok&&afterExtra.length===3&&afterExtra.at(-1).media_file_id===10202&&afterExtra.at(-1).started_at!==event.payload.played_at,history_failure_atomic:!failure.ok&&JSON.stringify(beforeCounts)===JSON.stringify(afterCounts)&&positionAfterFailure===0,integrity:integrity==='ok'};
 const sourceFiles=['../service/ipc_host.ts','../repository/playback.ts','../repository/media_file.ts','../src-tauri/src/lib.rs','integration/lumora-history-port.mjs'].map(p=>({path:resolve(root,p),sha256:createHash('sha256').update(readFileSync(resolve(root,p))).digest('hex')}));
 const result={status:Object.values(checks).every(Boolean)?'PASS':'FAIL',meaning:'PASS means current limitations reproduced; precise production mapping remains BLOCKED',at_utc:new Date().toISOString(),scope:'unchanged Service path; isolated events.db only; no production Tauri invocation',event,calls,first,samePort,reopenedProcess,rows,states,afterExtra,failure:{ok:failure.ok,code:failure.error?.code},beforeCounts,afterCounts,positionAfterFailure,integrity,checks,sourceFiles};
 writeFileSync(join(folder,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,evidence_directory:folder,checks}));
}
