// Lab-only authenticated transport for one configured real WebDAV resource.
// It forwards real upstream bytes/ranges; it never synthesizes media/ranges.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function openRemoteSession(configPath) {
  const config=JSON.parse(readFileSync(configPath,'utf8'));
  const target=new URL(config.media_path,config.endpoint);
  if (target.origin!=='http://127.0.0.1:5244' || !target.pathname.startsWith('/dav/') || target.username || target.password || target.search || target.hash) throw new Error('REAL_DAV_TARGET_REJECTED');
  const secretFile=process.env.LUMORA_P1_SECRET_FILE??fileURLToPath(new URL('../evidence/local/webdav-secrets.dpapi.json',import.meta.url));
  const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('./read-remote-secret.ps1',import.meta.url))],{windowsHide:true,timeout:10000,maxBuffer:65536,env:{...process.env,LUMORA_P1_SECRET_FILE:secretFile}});
  const secret=JSON.parse(stdout);
  const validAuth='Basic '+Buffer.from(`${secret.username}:${secret.password}`).toString('base64');
  const invalidAuth='Basic '+Buffer.from(`lumora-p1-invalid:${randomUUID()}`).toString('base64');
  const audit=[]; const active=new Set(); let mode='normal';
  async function request(url, { range, invalid=false, signal, method='GET' }={}) {
    if(new URL(url).origin!==target.origin) throw new Error('UPSTREAM_ORIGIN_REJECTED');
    const headers={Authorization:invalid?invalidAuth:validAuth}; if(range) headers.Range=range;
    return fetch(url,{method,headers,redirect:'manual',signal});
  }
  async function sample(url=target, {range='bytes=0-65535',invalid=false}={}) {
    const start=Date.now(); const r=await request(url,{range,invalid,signal:AbortSignal.timeout(30000)});
    const reader=r.body?.getReader();const hash=createHash('sha256');let bytes=0;
    try {while(reader && bytes<65536){const {done,value}=await reader.read();if(done)break;const v=value.subarray(0,65536-bytes);hash.update(v);bytes+=v.length;}}
    finally{await reader?.cancel();}
    const cr=r.headers.get('content-range');
    return {http_status:r.status,range,content_range:cr&&/^bytes \d+-\d+\/\d+$/.test(cr)?cr:null,content_length:Number(r.headers.get('content-length'))||null,sampled_bytes:bytes,sha256:hash.digest('hex'),elapsed_ms:Date.now()-start,invalid_credentials:invalid};
  }
  const server=createServer(async(req,res)=>{
    if(req.url!=='/media' || !['GET','HEAD'].includes(req.method) || req.headers.origin){res.writeHead(404).end();return;}
    const controller=new AbortController();active.add(controller);
    const row={at:new Date().toISOString(),method:req.method,range:typeof req.headers.range==='string'&&/^bytes=\d*-\d*$/.test(req.headers.range)?req.headers.range:null,mode,forwarded_bytes:0};audit.push(row);
    res.once('close',()=>controller.abort());
    try {
      if(mode==='disconnect'){row.transport_fault='client_test_transport_disconnected';res.destroy();return;}
      const resource=mode==='missing'?new URL(target.pathname+'.lumora-p1-nonexistent-'+missingId,target.origin):target;
      const upstream=await request(resource,{range:row.range,invalid:mode==='invalid_credentials',method:req.method,signal:controller.signal});
      row.upstream_status=upstream.status;
      const cr=upstream.headers.get('content-range');if(cr&&/^bytes \d+-\d+\/\d+$/.test(cr))row.content_range=cr;
      if(upstream.status>=300 && upstream.status<400){await upstream.body?.cancel();res.writeHead(502).end();row.error='REDIRECT_REQUIRES_REVIEW';return;}
      for(const name of ['content-type','content-length','content-range','accept-ranges']){const v=upstream.headers.get(name);if(v)res.setHeader(name,v);}
      res.writeHead(upstream.status);
      if(!upstream.body || req.method==='HEAD'){res.end();return;}
      const stream=Readable.fromWeb(upstream.body);
      stream.on('data',chunk=>{row.forwarded_bytes+=chunk.length;});
      await pipeline(stream,res);
    } catch {if(!res.destroyed)res.destroy();row.transfer_ended='aborted_or_failed';}
    finally{active.delete(controller);row.finished_at=new Date().toISOString();}
  });
  const missingId=randomUUID();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {config,target,audit,sample,uri:`http://127.0.0.1:${server.address().port}/media`,
    setMode(next){if(!['normal','disconnect','invalid_credentials','missing'].includes(next))throw new Error('MODE_REJECTED');mode=next;for(const c of active)c.abort();},
    async close(){for(const c of active)c.abort();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  };
}
