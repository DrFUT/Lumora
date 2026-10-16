// Isolated loopback servers and SQLite: no real cloud listing or user data changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { openDb } from '../repository/db.ts';
import { insertSource, insertLibrary, getLibrary, updateLibrary } from '../repository/library.ts';
import { insertWork, getWork, updateWork } from '../repository/work.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { WebDavProvider } from '../scanner/provider.ts';
import { ScanJobStore, freshCursor, saveScanPlan, scrapeImported } from '../service/scan_jobs.ts';
import { scanLibraryHost, scanControlHost } from '../service/ipc_host.ts';

const root = mkdtempSync(resolve('.rc-runtime/scan-jobs-'));
process.env.LUMORA_SECRET_STORE_DIR = join(root, 'empty-secrets');
delete process.env.LUMORA_SECRET_FILE;
delete process.env.LUMORA_SECRET_ALLOW_ENV;
const xml = (path, children) => '<d:multistatus xmlns:d="DAV:">' +
  [[path + '/', true], ...children.map(([name, dir]) => [path + '/' + encodeURIComponent(name) + (dir ? '/' : ''), dir])]
    .map(([href, dir]) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype>${dir ? '<d:collection/>' : ''}</d:resourcetype><d:getcontentlength>2048</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('') + '</d:multistatus>';
async function serverFixture(tree) {
  const calls = [];
  let blocked = false;
  const server = createServer((req, res) => {
    calls.push({method:req.method, path:decodeURIComponent(req.url).replace(/\/$/, ''), depth:req.headers.depth, time:Date.now()});
    const path = calls.at(-1).path;
    if (blocked) { res.writeHead(429, {'Retry-After':'7200'}); res.end(); return; }
    if (req.method !== 'PROPFIND' || !tree[path]) { res.writeHead(404); res.end(); return; }
    res.writeHead(207); res.end(xml(path, tree[path]));
  });
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  return { calls, block: () => { blocked = true; }, url:`http://127.0.0.1:${server.address().port}/dav`, close:()=>new Promise(r=>server.close(r)) };
}
function database(name, url, profile = {batchSize:2,maxDirectories:1,requestDelayMs:1000}) {
  const dir = join(root,name); mkdirSync(dir);
  const path = join(dir,'library.db'), db = openDb({path});
  const sourceId = insertSource(db,{name:'fixture',kind:'webdav',config:JSON.stringify({baseUrl:url})});
  const libraryId = insertLibrary(db,{source_id:sourceId,name:'fixture',root_path:'movies',scrape_profile:JSON.stringify({custom:'preserve',scan:profile})});
  return {path,db,sourceId,libraryId,store:new ScanJobStore(db,path)};
}
function cli(path, cmd, args = {}) {
  return new Promise((resolve,reject)=>{
    const child = spawn(process.execPath,['--experimental-strip-types','--experimental-sqlite',resolveHost,JSON.stringify({cmd,args})],
      {windowsHide:true,env:{...process.env,LUMORA_DB_PATH:path},stdio:['ignore','pipe','pipe']});
    let out='',err=''; child.stdout.on('data',x=>out+=x); child.stderr.on('data',x=>err+=x);
    child.on('error',reject);child.on('close',code=>{try {resolve(JSON.parse(out));}catch {reject(new Error('Host exit '+code+': '+err));}});
  });
}
const resolveHost = resolve('service/ipc_host.ts');

test('single large directory is fetched once, then persisted pending files resume across Node restarts', async()=>{
  const f=await serverFixture({'/dav/movies':Array.from({length:7},(_,i)=>[`中文 空格 & # ${i}.mp4`,false])});
  const d=database('resume',f.url);
  d.db.close();
  try {
    for(let i=0;i<4;i++) {
      // Simulate elapsed cooldown in this isolated clock/checkpoint only.
      if(i) d.store.write('source-'+d.sourceId,{nextAt:0});
      const r=await cli(d.path,'library_scan',{libraryId:d.libraryId});
      assert.equal(r.ok,true,JSON.stringify(r)); assert.ok(r.data.result.scanned<=2);
      assert.equal(r.data.metadata.outcome,i ? 'cooldown' : 'no_key');
      assert.equal(r.data.batch.complete,i===3);
      assert.equal(r.data.batch.totalFiles,Math.min((i+1)*2,7));
    }
    assert.equal(f.calls.length,1);assert.equal(f.calls[0].depth,'1');
    const db=openDb({path:d.path});
    assert.equal(db.prepare('SELECT count(*) n FROM media_file WHERE missing_since IS NULL AND work_id IS NOT NULL').get().n,7);
    assert.equal(db.prepare('SELECT count(*) n FROM work').get().n,7);
    db.close();
    assert.equal(d.store.read('library-'+d.libraryId,{}).cursor.complete,true);
  } finally {await f.close();}
});

test('BFS batches bound directory requests, respect pacing and do not mistake directory-only batch for completion',async()=>{
  const f=await serverFixture({'/dav/movies':[['a',true],['b',true]],'/dav/movies/a':[['A.mp4',false]],'/dav/movies/b':[['B.mp4',false]]});
  try {
    const p=new WebDavProvider({sourceId:1,libraryId:1,baseUrl:f.url}),cursor=freshCursor();
    const first=await p.list('movies',{batch:{maxFiles:2,maxDirectories:1,requestDelayMs:1000,cursor}});
    assert.equal(first.length,0);assert.equal(cursor.complete,false);assert.equal(f.calls.length,1);
    const next=await p.list('movies',{batch:{maxFiles:2,maxDirectories:2,requestDelayMs:1000,cursor}});
    assert.deepEqual(next.map(x=>x.relPath),['a/A.mp4','b/B.mp4']);assert.equal(cursor.complete,true);
    assert.ok(f.calls[2].time-f.calls[1].time>=950);assert.ok(f.calls.every(x=>x.method==='PROPFIND'&&x.depth==='1'));
  } finally {await f.close();}
});

test('429 stops the source, retains failed directory and persists Retry-After across processes',async()=>{
  const f=await serverFixture({'/dav/movies':[['a',true],['b',true]]}),d=database('429',f.url);
  f.block();d.db.close();
  try {
    const before=Date.now(),r=await cli(d.path,'library_scan',{libraryId:d.libraryId});
    assert.equal(r.ok,true);assert.equal(r.data.result.partial,true);assert.equal(r.data.batch.errorStatus,429);
    assert.ok(d.store.read('source-'+d.sourceId,{}).nextAt>=before+7200000);
    assert.deepEqual(d.store.read('library-'+d.libraryId,{}).cursor.directories,[{path:'',depth:0}]);
    const again=await cli(d.path,'library_scan',{libraryId:d.libraryId});
    assert.equal(again.ok,false);assert.equal(again.error.code,'busy');assert.equal(f.calls.length,1);
  } finally {await f.close();}
});

test('source lock excludes a second one-shot host and is released cleanly',async()=>{
  const f=await serverFixture({'/dav/movies':[]}),d=database('lock',f.url);
  const unlock=d.store.lock('source-'+d.sourceId);assert.ok(unlock);
  try {
    const r=await cli(d.path,'library_scan',{libraryId:d.libraryId});assert.equal(r.ok,false);assert.equal(r.error.code,'busy');assert.equal(f.calls.length,0);
    unlock();const again=d.store.lock('source-'+d.sourceId);assert.ok(again);again();
  } finally {d.db.close();await f.close();}
});

test('settings validate, preserve profile/cursor/cooldown, and pause scheduling without clearing progress',async()=>{
  const d=database('plans','http://127.0.0.1:1/dav'),cursor=freshCursor();cursor.totalFiles=55;
  const next=Date.now()+7200000;d.store.write('library-'+d.libraryId,{cursor,nextScanAt:next});
  const good={intervalMinutes:30,batchSize:50,maxDirectories:5,requestDelayMs:2000};
  saveScanPlan(d.db,d.libraryId,good,d.store);
  assert.equal(JSON.parse(getLibrary(d.db,d.libraryId).scrape_profile).custom,'preserve');
  assert.throws(()=>saveScanPlan(d.db,d.libraryId,{...good,requestDelayMs:0},d.store));
  saveScanPlan(d.db,d.libraryId,{...good,intervalMinutes:0},d.store);
  assert.equal(getLibrary(d.db,d.libraryId).scan_interval_min,0);
  assert.equal(d.store.read('library-'+d.libraryId,{}).cursor.totalFiles,55);assert.equal(d.store.read('library-'+d.libraryId,{}).nextScanAt,next);
  d.db.close();assert.equal((await cli(d.path,'scan_schedule_tick')).data.idle,true);
});

test('timer runs only one batch, never catches up in bursts, and respects disabled/paused libraries',async()=>{
  const f=await serverFixture({'/dav/movies':[['One.mp4',false],['Two.mp4',false],['Three.mp4',false]]}),d=database('tick',f.url);
  updateLibrary(d.db,d.libraryId,{scan_interval_min:1});d.db.close();
  try {
    const a=await cli(d.path,'scan_schedule_tick');assert.equal(a.ok,true);assert.equal(a.data.libraryId,d.libraryId);assert.equal(a.data.result.scanned,2);
    assert.equal((await cli(d.path,'scan_schedule_tick')).data.idle,true);assert.equal(f.calls.length,1);
    const db=openDb({path:d.path});updateLibrary(db,d.libraryId,{enabled:false});db.close();
    d.store.write('source-'+d.sourceId,{nextAt:0});d.store.write('library-'+d.libraryId,{nextScanAt:0});
    assert.equal((await cli(d.path,'scan_schedule_tick')).data.idle,true);assert.equal(f.calls.length,1);
  } finally {await f.close();}
});

test('scan host owns import even without UI; metadata persists details/images and protects confirmed work',async()=>{
  const f=await serverFixture({'/dav/movies':[['Interstellar.2014.mp4',false]]}),d=database('metadata',f.url);
  d.db.close();
  try {
    const scan=await scanLibraryHost({cmd:'library_scan',args:{libraryId:d.libraryId}},{dbPath:d.path});assert.equal(scan.ok,true);
    const db=openDb({path:d.path}),store=new ScanJobStore(db,d.path),work=db.prepare('SELECT * FROM work').get();
    assert.ok(work);assert.equal(work.scrape_state,'pending');assert.equal(scan.data.bridge.created,1);
    const paths=[];
    const cfg={apiKey:'FIXTURE',fetchImpl:async(url)=>{
      const path=new URL(url).pathname;paths.push(path);
      const movie={id:157336,title:'Interstellar',original_title:'Interstellar',release_date:'2014-11-05',overview:'Persistent overview',poster_path:'/p.jpg',backdrop_path:'/b.jpg'};
      const body=path.includes('search')?{results:[movie]}:path.endsWith('images')?{posters:[{file_path:'/p.jpg'}],backdrops:[{file_path:'/b.jpg'}]}:movie;
      return {ok:true,status:200,json:async()=>body,text:async()=>''};
    }};
    store.write('library-'+d.libraryId,{...store.read('library-'+d.libraryId,{}),metadataNextAt:0});
    const result=await scrapeImported(db,d.libraryId,store,cfg);assert.equal(result.matched,1);assert.equal(result.remaining,0);
    assert.equal(paths.length,4);assert.equal(paths.filter(p=>p.endsWith('/movie/157336')).length,2);assert.equal(getWork(db,work.id).tmdb_id,157336);
    updateWork(db,work.id,{scrape_state:'confirmed',overview:'Manual'});
    await scrapeImported(db,d.libraryId,store,cfg);assert.equal(paths.length,4);db.close();
    const reopened=openDb({path:d.path});assert.equal(getWork(reopened,work.id).overview,'Manual');
    assert.equal(reopened.prepare('SELECT count(*) n FROM asset').get().n,2);reopened.close();
  } finally {await f.close();}
});

test('TMDB failure keeps imported media pending and applies a global long Retry-After',async()=>{
  const d=database('tmdb-error','http://127.0.0.1:1/dav'),id=insertWork(d.db,{kind:'movie',title:'Fixture',year:2020});
  insertMediaFile(d.db,{library_id:d.libraryId,source_id:d.sourceId,rel_path:'Fixture.mp4',file_name:'Fixture.mp4',work_id:id});
  let n=0;const before=Date.now();
  const r=await scrapeImported(d.db,d.libraryId,d.store,{apiKey:'FIXTURE',fetchImpl:async()=>{n++;return {ok:false,status:429,headers:{get:()=> '7200'},json:async()=>({}),text:async()=>''};}});
  assert.equal(r.failed,1);assert.equal(r.remaining,1);assert.equal(n,1);assert.equal(getWork(d.db,id).scrape_state,'pending');
  assert.ok(d.store.read('tmdb-throttle',{}).nextAt>=before+7200000);assert.equal(d.db.prepare('SELECT count(*) n FROM media_file').get().n,1);d.db.close();
});

test('library_scan automatically scrapes imported work without a second frontend command',async()=>{
  const f=await serverFixture({'/dav/movies':[['Interstellar.2014.mp4',false]]}),d=database('auto-host',f.url);
  const paths=[];
  const cfg={apiKey:'FIXTURE',fetchImpl:async url=>{
    const p=new URL(url).pathname;paths.push(p);
    const movie={id:157336,title:'Interstellar',original_title:'Interstellar',release_date:'2014-11-05',overview:'Auto scraped',poster_path:'/poster.jpg',backdrop_path:'/backdrop.jpg'};
    return {ok:true,status:200,json:async()=>p.includes('search')?{results:[movie]}:p.endsWith('images')?{posters:[],backdrops:[]}:movie,text:async()=>''};
  }};
  d.db.close();
  try {
    const r=await scanLibraryHost({cmd:'library_scan',args:{libraryId:d.libraryId}},{dbPath:d.path,metadataConfig:cfg});
    assert.equal(r.ok,true);assert.equal(r.data.metadata.matched,1);assert.equal(r.data.metadata.remaining,0);assert.equal(paths.length,4);assert.equal(paths.filter(p=>p.endsWith('/movie/157336')).length,2);
    const db=openDb({path:d.path});const row=db.prepare('SELECT w.tmdb_id,w.overview,w.scrape_state FROM work w JOIN media_file m ON w.id=m.work_id').get();
    assert.equal(row.tmdb_id,157336);assert.equal(row.overview,'Auto scraped');assert.equal(row.scrape_state,'matched');db.close();
    assert.equal(d.store.read('library-'+d.libraryId,{}).metadataQueued,false);
  } finally {await f.close();}
});

test('import failure retains the checkpoint and can be retried without duplicate media or missing flags',async()=>{
  const f=await serverFixture({'/dav/movies':[['Good.2020.mp4',false],['Fail.2020.mp4',false]]}),d=database('import-fail',f.url);
  d.db.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON media_file WHEN NEW.file_name='Fail.2020.mp4' BEGIN SELECT RAISE(ABORT,'fixture import failure'); END");
  d.db.close();
  try {
    const first=await cli(d.path,'library_scan',{libraryId:d.libraryId});assert.equal(first.ok,true);assert.equal(first.data.batch.importFailures,1);assert.equal(first.data.batch.complete,false);
    assert.equal(d.store.read('library-'+d.libraryId,{}).cursor,undefined);
    const db=openDb({path:d.path});db.exec('DROP TRIGGER fixture_fail');db.close();
    d.store.write('source-'+d.sourceId,{nextAt:0});
    const retry=await cli(d.path,'library_scan',{libraryId:d.libraryId});assert.equal(retry.ok,true);assert.equal(retry.data.batch.complete,true);
    const after=openDb({path:d.path});assert.equal(after.prepare('SELECT count(*) n FROM media_file WHERE missing_since IS NULL AND work_id IS NOT NULL').get().n,2);after.close();
  } finally {await f.close();}
});
