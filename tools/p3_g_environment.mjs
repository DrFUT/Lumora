import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';

export function readDavSecret(){
 const stdout=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('player-p1/probes/read-remote-secret.ps1')],{encoding:'utf8',windowsHide:true,env:{...process.env,LUMORA_P1_SECRET_FILE:resolve('player-p1/evidence/local/webdav-secrets.dpapi.json')}});
 return JSON.parse(stdout);
}
export async function createRealService(folder,kind){
 const directory=join(folder,kind),data=join(directory,'data');mkdirSync(data,{recursive:true});
 const original=kind==='alist'?'D:/alist/data':'D:/openlist/openlist-windows-amd64/data';
 const sourceConfig=original+'/config.json',sourceDb=original+'/data.db';
 const fingerprint=createHash('sha256').update(readFileSync(sourceConfig)).digest('hex');
 const config=JSON.parse(readFileSync(sourceConfig,'utf8'));
 const reservation=createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 config.scheme={...config.scheme,address:'127.0.0.1',http_port:port,https_port:-1};
 config.database={...config.database,db_file:join(data,'data.db')};config.temp_dir=join(data,'temp');config.log={...config.log,enable:false,name:join(data,'service.log')};
 writeFileSync(join(data,'config.json'),JSON.stringify(config,null,2));
 const backup=spawnSync('python',['-c',"import sqlite3,sys,pathlib; a=sqlite3.connect(pathlib.Path(sys.argv[1]).as_uri()+'?mode=ro',uri=True); b=sqlite3.connect(sys.argv[2]); a.backup(b); b.close(); a.close()",sourceDb,join(data,'data.db')],{encoding:'utf8',windowsHide:true});
 if(backup.status!==0)throw Error('SERVICE_READONLY_BACKUP_FAILED');
 if(kind==='openlist'){
  // Dedicated account + cloud mount only in this disposable database. Existing
  // OpenList users/config/mounts remain untouched in their original location.
  const setup=spawnSync('python',['-c',`
import sqlite3,sys,pathlib
a=sqlite3.connect(pathlib.Path('D:/alist/data/data.db').as_uri()+'?mode=ro',uri=True);a.row_factory=sqlite3.Row
b=sqlite3.connect(sys.argv[1]);b.row_factory=sqlite3.Row
source=dict(a.execute('SELECT * FROM x_users WHERE username=?',(sys.argv[2],)).fetchone())
template=dict(b.execute('SELECT * FROM x_users ORDER BY role DESC LIMIT 1').fetchone())
for k in ('password','pwd_hash','pwd_ts','salt'):
 if k in source and k in template:template[k]=source[k]
template['id']=b.execute('SELECT max(id)+1000 FROM x_users').fetchone()[0];template['username']='lumora-p3-g-test';template['disabled']=0;template['base_path']='/'
cols=list(template);b.execute('INSERT INTO x_users ('+','.join('"'+k+'"' for k in cols)+') VALUES ('+','.join('?' for _ in cols)+')',list(template.values()))
b.execute('UPDATE x_storages SET disabled=1')
storage=dict(a.execute("SELECT * FROM x_storages WHERE driver='Quark' LIMIT 1").fetchone());allowed=[r[1] for r in b.execute('PRAGMA table_info(x_storages)')]
storage={k:v for k,v in storage.items() if k in allowed};storage['id']=b.execute('SELECT max(id)+1000 FROM x_storages').fetchone()[0];storage['mount_path']='/P3-Remote';storage['disabled']=0
cols=list(storage);b.execute('INSERT INTO x_storages ('+','.join('"'+k+'"' for k in cols)+') VALUES ('+','.join('?' for _ in cols)+')',list(storage.values()))
b.commit();b.close();a.close()
`,join(data,'data.db'),readDavSecret().username],{encoding:'utf8',windowsHide:true});
  if(setup.status!==0)throw Error('OPENLIST_ISOLATED_FIXTURE_FAILED');
 }
 const exe=kind==='alist'?'D:/alist/alist.exe':'D:/openlist/openlist-windows-amd64/openlist.exe';
 let child,version;const origin=`http://127.0.0.1:${port}`;let output='';const lifecycle=[];
 function record(action){lifecycle.push({action,pid:child?.pid,at:new Date().toISOString(),exitCode:child?.exitCode});writeFileSync(join(directory,'service-lifecycle.json'),JSON.stringify(lifecycle,null,2));}
 function saveLog(){writeFileSync(join(directory,'startup-sanitized.log'),output.split(/\r?\n/).filter(line=>!/token|password|secret|cookie|authorization/i.test(line)).map(line=>line.replace(/https?:\/\/[^\s"']+/g,'<url>')).join('\n'));}
 async function stop(){if(child&&child.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;record('stopped-own-process');}}
 async function start(){
  child=spawn(exe,['server','--data',data],{cwd:directory,stdio:['ignore','pipe','pipe'],windowsHide:true});
  record('started-own-process');
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output=(output+chunk.toString()).slice(-65536);saveLog();});
  for(let i=0;i<100;i++){
   if(child.exitCode!==null)throw Error(kind.toUpperCase()+'_SERVICE_EARLY_EXIT');
   try{const r=await fetch(origin+'/api/public/settings',{signal:AbortSignal.timeout(1000)});const d=await r.json();if(r.ok&&d.code===200&&d.data?.version){version=d.data.version;return;}}catch{}
   await delay(150);
  }throw Error(kind.toUpperCase()+'_SERVICE_NOT_READY');
 }
 try{await start();}catch(e){await stop();throw e;}
 return {kind,origin,exe,directory,version,get pid(){return child?.pid;},start,stop,
  verifyOriginalConfig(){if(createHash('sha256').update(readFileSync(sourceConfig)).digest('hex')!==fingerprint)throw Error('ORIGINAL_SERVICE_CONFIG_CHANGED');},
  summary(){return {kind,version,origin,pid:child?.pid,exe,config:'isolated config + read-only SQLite backup of existing '+kind+'; original files not overwritten'};}};
}
