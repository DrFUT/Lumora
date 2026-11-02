import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { openDb } from '../repository/db.ts';
import { seedSystemChannels } from '../repository/channel.ts';
import { insertWork, updateWork, getWork } from '../repository/work.ts';
import { insertSource, insertLibrary } from '../repository/library.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { insertSection } from '../repository/section.ts';
import { insertCollection } from '../repository/collection.ts';
import { channelData } from '../service/adapter.ts';
import { ScanJobStore, startMetadataBatch, metadataBatchStatus, pauseMetadataBatch, runMetadataBatch } from '../service/scan_jobs.ts';
import { scanControlHost } from '../service/ipc_host.ts';

function fixture() {
  const folder = mkdtempSync(resolve('.rc-runtime/presentation-'));
  const path = join(folder, 'library.db'), db = openDb({path}); seedSystemChannels(db);
  const source = insertSource(db, { name: 'offline cloud', kind: 'webdav', config: '{"baseUrl":"http://127.0.0.1:1/dav"}' });
  const library = insertLibrary(db, { source_id: source, name: 'Old library', root_path: 'movies' });
  const add = (title, patch = {}) => {
    const id = insertWork(db, { kind: 'movie', title, year: 2014, ...patch });
    insertMediaFile(db, {library_id:library, source_id:source, rel_path:id+'/'+title+'.mp4', file_name:title+'.mp4', work_id:id});
    return id;
  };
  return { path, db, add, store: new ScanJobStore(db, path) };
}
function tmdbFixture(paths) {
  const films = new Map();
  return {apiKey:'ISOLATED-FIXTURE',fetchImpl:async url=> {
    const u = new URL(url); paths.push(u.pathname+(u.searchParams.has('append_to_response')?'?append_to_response='+u.searchParams.get('append_to_response'):''));
    const title = u.searchParams.get('query') || 'Persisted metadata';
    if (u.pathname.includes('search') && !films.has(title)) films.set(title,157336+films.size);
    const id = u.pathname.includes('search') ? films.get(title) : Number(u.pathname.split('/')[3]);
    const m = { id, title, original_title:title, release_date:'2014-11-05', overview:'Persistent overview', poster_path:'/p.jpg', backdrop_path:'/b.jpg' };
    return {ok:true,status:200,json:async()=>u.pathname.includes('search') ? {results:[m]} : u.pathname.endsWith('images') ? {posters:[],backdrops:[]} : m};
  }};
}
test('unconfigured movie channel displays actual scoped works, newest first, and remains read-only', () => {
  const f=fixture();
  try {
    const first=f.add('First'), second=f.add('中文 第二部');
    f.add('Other kind',{kind:'series'}); f.add('Deleted',{deleted_at:1});
    const before=f.db.prepare('SELECT count(*) n FROM collection').get().n;
    const result=channelData(f.db,'movie');
    assert.deepEqual(result.heroItems.map(w=>w.id),['movie:'+second,'movie:'+first]);
    assert.equal(result.sections[0].collections[0].name,'最近入库');
    assert.deepEqual(result.collections[0].items.map(w=>w.title),['中文 第二部','First']);
    assert.equal(result.moreLabel,'查看全部电影');
    assert.equal(f.db.prepare('SELECT count(*) n FROM collection').get().n,before);
    assert.equal(channelData(f.db,'anime').heroItems.length,0);
  } finally {f.db.close();}
});
test('hidden or custom organization is preserved rather than replaced by automatic rails', () => {
  const f=fixture();
  try {
    f.add('Real movie');
    const section=insertSection(f.db,{channel_id:'movie',name:'Hidden section',visible:false});
    insertCollection(f.db,{channel_id:'movie',section_id:section,name:'Hidden collection',source:'rule',filter:'{"kind":"movie"}'});
    const result=channelData(f.db,'movie');
    assert.equal(result.sections.length,0); assert.equal(result.collections.length,0);
  } finally {f.db.close();}
});
test('old library batch includes pending/failed, protects confirmed/ignored/locked/deleted/missing, and persists across restarts',async()=>{
  const f=fixture(), paths=[];
  const pending=f.add('Interstellar'),failed=f.add('Failed Film',{scrape_state:'failed'});
  const confirmed=f.add('Keep manual',{scrape_state:'confirmed',overview:'Manual text'});
  f.add('Ignored',{scrape_state:'ignored'});f.add('Locked',{locked_fields:'["tmdb_id"]'});
  f.add('Already matched',{scrape_state:'matched',tmdb_id:123});f.add('Deleted',{deleted_at:1});
  const missing=f.add('Missing');f.db.prepare('UPDATE media_file SET missing_since=1 WHERE work_id=?').run(missing);
  const start=startMetadataBatch(f.db,f.store);assert.equal(start.total,2);
  assert.equal(startMetadataBatch(f.db,f.store).total,2); // Idempotent, no duplicate queue.
  assert.equal(pauseMetadataBatch(f.store).state,'paused');
  await runMetadataBatch(f.db,f.store,tmdbFixture(paths));assert.equal(paths.length,0);
  startMetadataBatch(f.db,f.store);f.db.close();
  const reopened=openDb({path:f.path}), store=new ScanJobStore(reopened,f.path);
  try {
    assert.equal(metadataBatchStatus(store).state,'running');
    const result=await scanControlHost({cmd:'scan_schedule_tick',args:{}},{db:reopened,dbPath:f.path,metadataConfig:tmdbFixture(paths)});
    assert.equal(result.ok,true);assert.equal(result.data.batch.state,'complete');assert.equal(result.data.batch.matched,2);
    assert.equal(paths.filter(p=>!p.includes('?append_to_response=')).length,6);
    assert.equal(paths.filter(p=>p.includes('?append_to_response=credits,images')).length,2);
    assert.ok(paths.every(p=>p.startsWith('/3/')));
    assert.equal(reopened.prepare('SELECT count(*) n FROM work_presentation').get().n,2);
    assert.equal(getWork(reopened,pending).tmdb_id,157336);assert.equal(getWork(reopened,failed).tmdb_id,157337);
    assert.equal(getWork(reopened,confirmed).overview,'Manual text');
    assert.equal(reopened.prepare('SELECT count(*) n FROM asset').get().n,2);
  } finally {reopened.close();}
  const check=openDb({path:f.path});assert.equal(getWork(check,pending).overview,'Persistent overview');check.close();
});
test('batch size is bounded at ten and a confirmation made after queuing is preserved',async()=>{
  const f=fixture(),paths=[];
  try {
    const ids=Array.from({length:12},()=>f.add('Interstellar'));
    startMetadataBatch(f.db,f.store);updateWork(f.db,ids[0],{scrape_state:'confirmed',overview:'User confirmed during queue'});
    const result=await runMetadataBatch(f.db,f.store,tmdbFixture(paths));
    assert.equal(result.processed,10);assert.equal(result.remaining,2);assert.equal(result.skipped,1);
    assert.equal(paths.filter(p=>!p.includes('?append_to_response=')).length,27);
    assert.equal(paths.filter(p=>p.includes('?append_to_response=credits,images')).length,1);
    const beforeCooldown=paths.length;
    await runMetadataBatch(f.db,f.store,tmdbFixture(paths));assert.equal(paths.length,beforeCooldown);
    const job=f.store.read('metadata-batch',null);job.nextAt=0;f.store.write('metadata-batch',job);
    assert.equal((await runMetadataBatch(f.db,f.store,tmdbFixture(paths))).state,'complete');
    assert.equal(getWork(f.db,ids[0]).overview,'User confirmed during queue');
  } finally {f.db.close();}
});
test('429 preserves the pending item and enforces persistent global Retry-After',async()=>{
  const f=fixture();let requests=0;
  try {
    f.add('Interstellar');startMetadataBatch(f.db,f.store);
    const cfg={apiKey:'FIXTURE',fetchImpl:async()=>{requests++;return {ok:false,status:429,headers:{get:()=> '7200'}};}};
    const before=Date.now(),r=await runMetadataBatch(f.db,f.store,cfg);
    assert.equal(r.processed,0);assert.equal(r.remaining,1);assert.ok(r.nextAt>=before+7200000);
    await runMetadataBatch(f.db,f.store,cfg);assert.equal(requests,1);
    const lock=f.store.lock('tmdb');assert.ok(lock);lock();
  } finally {f.db.close();}
});
test('network failure cools down, then retries the same item after recovery',async()=>{
  const f=fixture();let requests=0, recovered=false;
  try {
    const id=f.add('Interstellar');startMetadataBatch(f.db,f.store);
    const healthy=tmdbFixture([]);
    const cfg={apiKey:'FIXTURE',fetchImpl:async url=>{
      requests++;
      if(!recovered) throw new Error('simulated network outage');
      return healthy.fetchImpl(url);
    }};
    const base=1_700_000_000_000;
    const failed=await runMetadataBatch(f.db,f.store,cfg,base);
    assert.equal(failed.outcome,'network_failed');
    assert.equal(failed.processed,0);assert.equal(failed.remaining,1);
    assert.equal(requests,1);
    const retryAt=f.store.read('metadata-batch',null).nextAt;
    assert.equal(retryAt,base+5*60000);
    assert.equal(f.store.read('tmdb-throttle',{}).nextAt,retryAt);
    const during=await runMetadataBatch(f.db,f.store,cfg,retryAt-1);
    assert.equal(during.outcome,'network_failed');assert.equal(requests,1);
    recovered=true;
    const resumed=await runMetadataBatch(f.db,f.store,cfg,retryAt+1);
    assert.equal(resumed.state,'complete');assert.equal(resumed.matched,1);
    assert.equal(requests,5);assert.equal(getWork(f.db,id).tmdb_id,157336);
  } finally {f.db.close();}
});
test('ambiguous or unrecognizable titles are counted for manual review without endlessly retrying',async()=>{
  const f=fixture();let requests=0;
  try {
    f.add('00462');startMetadataBatch(f.db,f.store);
    const cfg={apiKey:'FIXTURE',fetchImpl:async()=>{requests++;return {ok:true,status:200,json:async()=>({results:[]})};}};
    const r=await runMetadataBatch(f.db,f.store,cfg);assert.equal(r.state,'complete');assert.equal(r.review,1);
    await runMetadataBatch(f.db,f.store,cfg);assert.equal(requests,1);
  } finally {f.db.close();}
});
