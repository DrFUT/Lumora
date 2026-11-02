// Real AList acceptance: secrets stay in the parent transport's memory.
import { openRemoteSession } from './remote-session.mjs';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const dir=resolve(root,'evidence/local','remote-acceptance-'+new Date().toISOString().replace(/[:.]/g,'-'));
mkdirSync(dir,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const result={schemaVersion:1,started_at:new Date().toISOString(),transport:'Authenticated forwarding of real AList bytes; no synthesized ranges/media',credential_expiry:'NOT VERIFIED: no server-side revocation performed',http:{},runs:[]};
let session;
async function run(scenario,{reuseDb,fault}={}) {
  const pointer=resolve(dir,scenario+'-'+randomUUID()+'.pointer');
  const auditStart=session.audit.length;
  const env={...process.env,LUMORA_P1_PLAYBACK_URI:session.uri,LUMORA_P1_CONTEXT_JSON:JSON.stringify(session.config.context),LUMORA_P1_RUN_POINTER:pointer};
  const args=[resolve(root,'probes/run-tauri-bridge.py'),'--scenario',scenario];if(reuseDb)args.push('--reuse-db',reuseDb);
  const child=spawn('python',args,{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  // Child text is withheld; only structured, credential-free result is reported.
  let output=''; child.stdout.on('data',v=>{output+=v.toString();});child.stderr.on('data',()=>{});
  let finished=false;const done=new Promise(resolve=>{child.once('error',()=>{finished=true;resolve(-1);});child.once('exit',code=>{finished=true;resolve(code);});});
  let injected=null;
  if(fault){
    const until=Date.now()+25000;
    while(!finished && Date.now()<until){
      if(existsSync(pointer)){
        const events=resolve(readFileSync(pointer,'utf8'),'events.ndjson');
        if(existsSync(events) && readFileSync(events,'utf8').includes('"type":"started"')){
          await delay(1800);session.setMode(fault);injected={at:new Date().toISOString(),mode:fault,after_real_started:true};break;
        }
      }
      await delay(150);
    }
  }
  const exit=await done;
  let runResult=null;
  if(existsSync(pointer)){
    const p=resolve(readFileSync(pointer,'utf8'),'run-result.json');
    if(existsSync(p)) runResult=JSON.parse(readFileSync(p,'utf8'));
  }
  const record={scenario,runner_exit:exit,injection:injected,status:runResult?.status??'FAIL',evidence_directory:runResult?.evidence_directory,checks:runResult?.checks,database_path:runResult?.database_path,audit:session.audit.slice(auditStart)};
  result.runs.push(record);writeFileSync(resolve(dir,'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({scenario,status:record.status,checks:record.checks}));
  return record;
}
try{
  session=await openRemoteSession(process.env.LUMORA_P1_REMOTE_CONFIG??resolve(root,'evidence/local/webdav-acceptance-config.json'));
  for(const [name,offset] of [['start',0],['middle',1296102471],['tail',2592139406]]) result.http[name]=await session.sample(undefined,{range:`bytes=${offset}-${offset+65535}`});
  result.http.invalid_credentials=await session.sample(undefined,{invalid:true});
  const missing=new URL(session.target);missing.pathname+='.lumora-p1-missing-'+randomUUID();
  result.http.missing=await session.sample(missing);
  result.http_checks={ranges:['start','middle','tail'].every(k=>{const v=result.http[k];return v.http_status===206 && v.sampled_bytes===65536 && v.content_range===v.range.replace('=',' ')+'/2592204942';}),invalid_auth:result.http.invalid_credentials.http_status===401,missing:result.http.missing.http_status===404};
  console.log(JSON.stringify({http:Object.fromEntries(Object.entries(result.http).map(([k,v])=>[k,v.http_status]))}));
  const positive=await run('remote');
  await run('remote-disconnect',{fault:'disconnect'});
  session.setMode('normal');await run('remote',{reuseDb:positive.database_path});
  session.setMode('normal');await run('remote-permission',{fault:'invalid_credentials'});
  session.setMode('missing');await run('remote-missing');
  result.status=result.runs.every(r=>r.status==='PASS') && Object.values(result.http_checks).every(Boolean)?'PARTIAL: listed scenarios passed; server-side expiry and human media acceptance pending':'PARTIAL: failures require review';
}catch{result.status='FAIL';result.error='REMOTE_ACCEPTANCE_FAILED_WITHHELD_DETAILS';}
finally{
  if(session)await session.close();
  result.finished_at=new Date().toISOString();writeFileSync(resolve(dir,'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({evidence_directory:dir,status:result.status}));
}
