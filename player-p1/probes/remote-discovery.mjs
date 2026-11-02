// Real AList endpoint discovery. Never logs Authorization, passwords or URLs
// with userinfo/query tokens. Auth is loaded exclusively from local config.
import { writeFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
const origin = 'http://127.0.0.1:5244';
const davPath = process.env.LUMORA_P1_DAV_PATH || '/dav/';
if (!davPath.startsWith('/dav/') || /[?#\r\n]/.test(davPath)) throw new Error('DAV_PATH_REJECTED');
const defaultSecret = fileURLToPath(new URL('../evidence/local/webdav-secrets.dpapi.json',import.meta.url));
const secretFile = process.env.LUMORA_P1_SECRET_FILE || (existsSync(defaultSecret) ? defaultSecret : null);
const output = { schemaVersion: 1, checked_at: new Date().toISOString(), origin, service: null, checks: [], credentials_used: false, status: 'BLOCKED_AUTH_CONFIG_REQUIRED' };
async function boundedText(response) {
  const reader = response.body?.getReader(); const chunks=[]; let size=0;
  try { while (reader && size<65536) { const {value,done}=await reader.read(); if(done) break; const chunk=value.subarray(0,65536-size);chunks.push(chunk);size+=chunk.length; } }
  finally { await reader?.cancel(); }
  return Buffer.concat(chunks).toString('utf8');
}
const settings = await fetch(origin+'/api/public/settings',{redirect:'manual',signal:AbortSignal.timeout(5000)});
const doc=JSON.parse(await boundedText(settings));
output.service={api_status:settings.status,api_code:doc.code,version:doc.data?.version,site_title:doc.data?.site_title};
const options=await fetch(origin+'/dav/',{method:'OPTIONS',redirect:'manual',signal:AbortSignal.timeout(5000)});
output.checks.push({name:'dav_options',http_status:options.status,dav:options.headers.get('dav'),allow:options.headers.get('allow')}); await options.body?.cancel();
const unauth=await fetch(origin+'/dav/',{method:'PROPFIND',headers:{Depth:'0'},redirect:'manual',signal:AbortSignal.timeout(5000)});
output.checks.push({name:'unauthenticated_propfind',http_status:unauth.status}); await unauth.body?.cancel();
if (secretFile) {
  try {
    const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('./read-remote-secret.ps1',import.meta.url))],{windowsHide:true,timeout:10000,maxBuffer:65536,env:{...process.env,LUMORA_P1_SECRET_FILE:secretFile}});
    const secret=JSON.parse(stdout);
    const auth='Basic '+Buffer.from(`${secret.username}:${secret.password}`).toString('base64');
    const response=await fetch(origin+davPath,{method:'PROPFIND',headers:{Depth:'1',Authorization:auth},redirect:'manual',signal:AbortSignal.timeout(30000)});
    const xml=await boundedText(response); output.credentials_used=true;
    const hrefs=[...xml.matchAll(/<(?:[A-Za-z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?href>/g)].map(m=>m[1].replace(/&amp;/g,'&'));
    const safe=hrefs.map(h=>{try{const u=new URL(h,origin);return u.origin===origin && !u.search && !u.username && !u.password?u.pathname:null;}catch{return null;}}).filter(Boolean);
    output.checks.push({name:'authenticated_propfind',http_status:response.status,resource_count:safe.length});
    output.resources=safe; output.status=response.status===207?'PARTIAL_AUTH_DISCOVERY_ONLY':'FAIL_AUTH';
    output.entries=[...xml.matchAll(/<(?:[A-Za-z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?response>/g)].map(m=>{
      const href=/<(?:[A-Za-z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?href>/.exec(m[1])?.[1]?.replace(/&amp;/g,'&');
      const length=/<(?:[A-Za-z0-9_-]+:)?getcontentlength\b[^>]*>(\d+)<\/(?:[A-Za-z0-9_-]+:)?getcontentlength>/.exec(m[1])?.[1];
      try { const u=new URL(href,origin); return safe.includes(u.pathname)?{path:u.pathname,bytes:length?Number(length):null,directory:u.pathname.endsWith('/')}:null; } catch {return null;}
    }).filter(Boolean);
  } catch (error) { const stage=/LOCAL_SECRET_UNAVAILABLE_OR_UNSAFE:([A-Z_]+)/.exec(error.stderr??'')?.[1]; const exceptionClass=/CLASS=([A-Za-z]+)/.exec(error.stderr??'')?.[1]; output.status='BLOCKED_LOCAL_CREDENTIAL_READ_OR_EXECUTION_CONTEXT'; output.checks.push({name:'authenticated_propfind',status:'BLOCKED',reason:'LOCAL_SECRET_UNAVAILABLE_OR_REQUEST_FAILED',...(stage?{local_config_stage:stage}:{}),...(exceptionClass?{exception_class:exceptionClass}:{}),...(Number.isInteger(error.code)||['EPERM','EACCES','ENOENT','ETIMEDOUT'].includes(error.code)?{execution_error:error.code}:{}),script_policy_error:/PSSecurityException|UnauthorizedAccess/.test(error.stderr??'')}); }
}
const target=fileURLToPath(new URL('../evidence/local/webdav-discovery-20261025.json',import.meta.url));
writeFileSync(target,JSON.stringify(output,null,2));
const stamp=output.checked_at.replace(/[:.]/g,'-');
writeFileSync(fileURLToPath(new URL(`../evidence/local/webdav-discovery-${stamp}.json`,import.meta.url)),JSON.stringify(output,null,2));
console.log(JSON.stringify({...output,resources:output.resources?`<${output.resources.length} resource paths saved locally>`:undefined,entries:output.entries?`<${output.entries.length} entries saved locally>`:undefined},null,2));
