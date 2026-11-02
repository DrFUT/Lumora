// Read-only authenticated discovery against existing real AList/OpenList installs.
// Secrets stay in parent/child pipes and memory. No account/config changes.
import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const base=resolve('.rc-runtime/p3-g');mkdirSync(base,{recursive:true});
const folder=mkdtempSync(join(base,'probe-'));
const config=JSON.parse(readFileSync('player-p1/evidence/local/webdav-acceptance-config.json','utf8'));
const secret=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('player-p1/probes/read-remote-secret.ps1')],{encoding:'utf8',windowsHide:true,env:{...process.env,LUMORA_P1_SECRET_FILE:resolve('player-p1/evidence/local/webdav-secrets.dpapi.json')}}));
const auth='Basic '+Buffer.from(`${secret.username}:${secret.password}`).toString('base64');
const origin='http://127.0.0.1:5244';
const results=[];
for(const [kind,exe,cwd] of [['alist','D:/alist/alist.exe','D:/alist'],['openlist','D:/openlist/openlist-windows-amd64/openlist.exe','D:/openlist/openlist-windows-amd64']]){
 let service;const result={kind,checks:[]};results.push(result);
 try{
  let running=false;try{const r=await fetch(origin+'/api/public/settings',{signal:AbortSignal.timeout(1000)});const d=await r.json();running=r.ok;result.version=d.data?.version;}catch{}
  if(running&&kind!=='alist')throw Error('PORT_ALREADY_IN_USE');
  if(!running){service=spawn(exe,['server'],{cwd,stdio:'ignore',windowsHide:true});result.pid=service.pid;}
  result.existingService=running;
  for(let i=0;i<50;i++){try{const r=await fetch(origin+'/api/public/settings',{signal:AbortSignal.timeout(1000)});const d=await r.json();if(r.ok){result.version=d.data?.version;break;}}catch{}if(service&&service.exitCode!==null)throw Error('SERVICE_EARLY_EXIT');await delay(200);}
  if(!result.version)throw Error('SERVICE_NOT_READY');
  for(const [name,path,method,headers] of [
   ['unauth-root','/dav/','PROPFIND',{Depth:'1'}],
   ['auth-root','/dav/','PROPFIND',{Depth:'1',Authorization:auth}],
   ['auth-parent','/dav/'+config.media_path.slice(0,config.media_path.lastIndexOf('/')+1),'PROPFIND',{Depth:'1',Authorization:auth}],
   ['real-media','/dav/'+config.media_path,'GET',{Range:'bytes=0-65535',Authorization:auth}]
  ]){
   const start=Date.now();try{const r=await fetch(origin+path,{method,headers,redirect:'manual',signal:AbortSignal.timeout(30000)});const row={name,status:r.status,range:r.headers.get('content-range'),elapsedMs:Date.now()-start};
    if(method==='PROPFIND'&&r.status===207){const text=await r.text();row.entries=[...text.matchAll(/<(?:\w+:)?href[^>]*>([^<]+)</g)].map(m=>m[1].replaceAll('&amp;','&'));}
    else{const reader=r.body?.getReader();const first=await reader?.read();row.bytes=first?.value?.length||0;await reader?.cancel();}
    result.checks.push(row);
   }catch(e){result.checks.push({name,error:e.name,elapsedMs:Date.now()-start});}
  }
 }catch(e){result.error=e.message;}
 finally{if(service?.exitCode===null){const stopped=new Promise(r=>service.once('exit',r));service.kill();await stopped;}result.stoppedOwnProcess=Boolean(service);result.existingServicePreserved=Boolean(result.existingService);writeFileSync(join(folder,'result.json'),JSON.stringify(results,null,2));}
}
console.log(JSON.stringify({folder,results:results.map(r=>({...r,checks:r.checks.map(({entries,...c})=>({...c,...(entries?{entryCount:entries.length}: {})}))}))}));
