// Actual interactive UI, not the legacy bridge harness. No account mutation.
import {openRemoteSession} from './remote-session.mjs';
import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const folder=resolve(root,'evidence/local','interactive-remote-observation-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(folder);
const pointer=resolve(folder,'interactive.pointer');
let remote;
const result={status:'NOT VERIFIED',started_at:new Date().toISOString(),runner:'run-interactive.py --case remote-observation',human_observation:'PENDING; to be recorded separately from automation',credential_revocation:'NOT VERIFIED; admin credentials not modified'};
try{
 remote=await openRemoteSession(resolve(root,'evidence/local/webdav-acceptance-config.json'));
 result.configuration={endpoint:remote.config.endpoint,source_id:remote.config.source_id,library_id:remote.config.library_id,context:remote.config.context,auth:'Basic; DPAPI memory only'};
 result.http=await remote.sample();if(result.http.http_status!==206)throw new Error('REAL_UPSTREAM_RANGE_FAILED');
 writeFileSync(resolve(folder,'result.json'),JSON.stringify(result,null,2));
 const child=spawn('python',[resolve(root,'probes/run-interactive.py'),'--case','remote-observation'],{cwd:root,env:{...process.env,LUMORA_P1_PLAYBACK_URI:remote.uri,LUMORA_P1_CONTEXT_JSON:JSON.stringify(remote.config.context),LUMORA_P1_RUN_POINTER:pointer},windowsHide:true,stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',()=>{});child.stderr.on('data',()=>{});
 const code=await new Promise((accept,reject)=>{child.once('error',reject);child.once('close',accept)});
 result.runner_exit=code;
 if(existsSync(pointer)){
  result.interactive_evidence_directory=readFileSync(pointer,'utf8');
  const hostPath=resolve(result.interactive_evidence_directory,'host-result.json');
  if(existsSync(hostPath))result.interactive_result=JSON.parse(readFileSync(hostPath,'utf8'));
 }
 result.audit=remote.audit;
 result.status=result.interactive_result?.status==='PASS'?'PASS':'FAIL';
}catch{result.status='BLOCKED';result.error='REMOTE_INTERACTIVE_OBSERVATION_UNAVAILABLE; details withheld to avoid credential exposure';}
finally{
 if(remote)await remote.close();
 result.finished_at=new Date().toISOString();writeFileSync(resolve(folder,'result.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({status:result.status,evidence_directory:folder,interactive_directory:result.interactive_evidence_directory}));
}
