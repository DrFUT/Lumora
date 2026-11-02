// Fixture-only integration: isolated SQLite, actual repository/service/adapter and playback resolver.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {openDb} from '../repository/db.ts';
import {insertWork,getWork,updateWork} from '../repository/work.ts';
import {insertSeason,insertEpisode} from '../repository/episode.ts';
import {insertSource,insertLibrary} from '../repository/library.ts';
import {insertMediaFile,getPlaybackFile} from '../repository/media_file.ts';
import {insertAsset} from '../repository/asset.ts';
import {refreshPresentation} from '../service/presentation_service.ts';
import {TmdbClient} from '../service/tmdb_client.ts';
import {resolvePlayableLocationAsync} from '../service/playback_location.ts';
import {getWork as uiWork} from '../service/adapter.ts';
import {handle} from '../service/ipc_host.ts';

const folder=mkdtempSync(resolve('.rc-runtime/detail-service-'));
const file=join(folder,'test.db');
let db=openDb({path:file}), calls=[];
const source=insertSource(db,{name:'Fixture',kind:'local',config:'{}'});
const library=insertLibrary(db,{source_id:source,name:'Fixture',root_path:folder});
const show=insertWork(db,{kind:'series',title:'用户片名',tmdb_id:42,scrape_state:'confirmed',locked_fields:'["title"]'});
const season1=insertSeason(db,{work_id:show,season_number:1});
const season2=insertSeason(db,{work_id:show,season_number:2});
const ep1=insertEpisode(db,{work_id:show,season_id:season1,episode_number:1});
const ep2=insertEpisode(db,{work_id:show,season_id:season2,episode_number:3});
for(const [id,name] of [[ep1,'one.mp4'],[ep2,'three.mp4']]) {
  writeFileSync(join(folder,name),'fixture');
  insertMediaFile(db,{work_id:show,episode_id:id,source_id:source,library_id:library,rel_path:name,file_name:name});
}
const movie=insertWork(db,{kind:'movie',title:'Movie',tmdb_id:99,scrape_state:'confirmed'});
const sequel=insertWork(db,{kind:'movie',title:'Sequel',tmdb_id:100});
let fail=false, noLogo=false, onRead;
const client=new TmdbClient({apiKey:'FIXTURE-ONLY',fetchImpl:async address=>{
  const url=new URL(address);calls.push(url.pathname);onRead?.();
  if(fail) throw new Error('offline');
  let body;
  if(url.pathname.includes('/season/')) {
    const num=Number(url.pathname.split('/').at(-1));
    body={episodes:[{episode_number:num===1?1:3,name:'正式集名 '+num,overview:'本集剧情',runtime:45,still_path:'/episode.jpg'},
      {episode_number:9,name:'未入库一集'}]};
  } else if(url.pathname.includes('/collection/')) body={parts:[{id:99,title:'Movie'},{id:100,title:'Sequel',poster_path:'/poster.jpg',release_date:'2020-01-01'},{id:101,title:'Remote only'}]};
  else body={id:url.pathname.includes('/tv/')?42:99,
    credits:{cast:[{name:'演员一',character:'角色一',profile_path:'/person.jpg',order:0}]},
    images:{logos:noLogo?[]:[{iso_639_1:'en',file_path:'/english.png',width:1500},{iso_639_1:'zh',file_path:'/chinese.png',width:800}],backdrops:[{file_path:'/still.jpg',width:3840}]},
    seasons:[{season_number:1,name:'第一季'},{season_number:2,name:'第二季'}],belongs_to_collection:{id:7}};
  return {ok:true,status:200,json:async()=>body,text:async()=>''};
}});
try {
  await refreshPresentation(db,show,client);
  let w=uiWork(db,`series:${show}`);
  assert.equal(w.title,'用户片名');assert.equal(w.scrapeState,'confirmed');
  assert.ok(w.artwork.logo.endsWith('/original/chinese.png'));
  assert.equal(w.cast[0].name,'演员一');assert.equal(w.stills.length,1);
  assert.equal(w.episodes.find(e=>e.id===ep2).episodeNumber,3);
  assert.equal(w.episodes.find(e=>e.id===ep2).seasonNumber,2);
  assert.equal(w.episodes.find(e=>e.id===ep2).runtime,45);
  assert.equal(w.episodes.filter(e=>e.available).length,2);
  assert.equal(w.episodes.find(e=>e.episodeNumber===9).available,false);
  console.log('PASS Chinese official logo, confirmed fields, cast, stills, seasons, local availability');
  const result=await resolvePlayableLocationAsync(db,`series:${show}`,ep2);
  assert.equal(result.ok,true);assert.match(result.location.uri,/three\.mp4$/);
  assert.equal((await resolvePlayableLocationAsync(db,`movie:${movie}`,ep2)).ok,false);
  assert.equal(getPlaybackFile(db,show,999999),null);
  console.log('PASS exact episode playback and cross-work/missing-episode rejection');
  await refreshPresentation(db,movie,client);
  const related=uiWork(db,`movie:${movie}`).related;
  assert.equal(related.find(w=>w.tmdbId===100).id,`movie:${sequel}`);
  assert.equal(related.find(w=>w.tmdbId===101).id,undefined);
  console.log('PASS collection entries link only to actual local works');
  const logoId=getWork(db,show).logo_asset_id;
  const logoRefs=db.prepare('SELECT ref_count FROM asset WHERE id=?').get(logoId).ref_count;
  noLogo=true;await refreshPresentation(db,show,client);
  assert.equal(uiWork(db,`series:${show}`).artwork.logo,null);
  assert.equal(db.prepare("SELECT count(*) n FROM work_asset WHERE work_id=? AND role='logo' AND is_primary=1").get(show).n,0);
  noLogo=false;await refreshPresentation(db,show,client);
  assert.equal(getWork(db,show).logo_asset_id,logoId);
  assert.equal(db.prepare('SELECT ref_count FROM asset WHERE id=?').get(logoId).ref_count,logoRefs);
  console.log('PASS missing official logo clears the old title image and repeat refresh preserves reference counts');
  const custom=insertAsset(db,{kind:'logo',origin:'user',remote_url:'https://image.tmdb.org/t/p/original/user.png'});
  updateWork(db,show,{logo_asset_id:custom});await refreshPresentation(db,show,client);
  assert.equal(getWork(db,show).logo_asset_id,custom);
  fail=true;const cached=uiWork(db,`series:${show}`);
  await assert.rejects(refreshPresentation(db,show,client));
  assert.deepEqual(uiWork(db,`series:${show}`),cached);
  db.close();db=openDb({path:file});assert.equal(uiWork(db,`series:${show}`).cast[0].name,'演员一');
  console.log('PASS user artwork protection, network failure preserves cache and restart reads offline');
  fail=false;let once=false;onRead=()=>{if(!once){once=true;updateWork(db,show,{tmdb_id:43});}};
  await assert.rejects(refreshPresentation(db,show,client));
  assert.equal(uiWork(db,`series:${show}`).presentationCached,false);
  assert.equal(uiWork(db,`series:${show}`).cast.length,0);
  console.log('PASS rebind during request rejects stale cache write');
  const selectedMedia=getPlaybackFile(db,show,ep2).id;
  db.close();
  const response=handle({cmd:'playback_update',args:{event:{schemaVersion:1,event_id:randomUUID(),session_id:randomUUID(),
    work_id:show,work_kind:'series',media_file_id:selectedMedia,episode_id:ep2,played_at:1700000123,time_source:'player_launch'}}},{dbPath:file});
  assert.equal(response.ok,true);
  db=openDb({path:file});const history=db.prepare('SELECT * FROM play_history ORDER BY id DESC LIMIT 1').get();
  assert.equal(history.episode_id,ep2);assert.equal(history.media_file_id,selectedMedia);assert.equal(history.started_at,1700000123);
  console.log('PASS selected episode is also used for playback history');
  // A slow, many-season response must return core details within the bridge budget.
  const realNow=Date.now;let elapsed=0;const budgetCalls=[];
  try {
    Date.now=()=>realNow()+elapsed;
    const slow=new TmdbClient({apiKey:'FIXTURE-ONLY',fetchImpl:async address=>{
      budgetCalls.push(new URL(address).pathname);elapsed=46_000;
      return {ok:true,status:200,json:async()=>({id:42,credits:{cast:[{name:'Cached actor'}]},images:{logos:[],backdrops:[]}})};
    }});
    const partial=await slow.presentation('tv',42,[1,2,3,4,5,6,7,8,9,10]);
    assert.equal(partial.cast[0].name,'Cached actor');
    assert.equal(budgetCalls.length,1);assert.equal(partial.episodes.length,0);
  } finally {Date.now=realNow;}
  console.log('PASS many-season supplement stops at its total deadline and retains core details');
  console.log('PASS 8 integration groups; isolated fixture '+folder);
} finally {try{db.close();}catch{}}
