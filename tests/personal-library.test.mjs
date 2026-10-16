import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {openDb} from '../repository/db.ts';
import {insertWork} from '../repository/work.ts';
import {updateWork} from '../repository/work.ts';
import {insertAsset} from '../repository/asset.ts';
import {insertCollection} from '../repository/collection.ts';
import {seedSystemChannels} from '../repository/channel.ts';
import {appendHistory} from '../repository/playback.ts';
import {personalLibrary} from '../service/personal_library.ts';

const path=join(mkdtempSync(resolve('.rc-runtime/personal-test-')),'library.db');
const db=openDb({path});
seedSystemChannels(db);
const movie=insertWork(db,{kind:'movie',title:'测试电影',year:2026});
const series=insertWork(db,{kind:'series',title:'测试剧集'});
const ids=[`movie:${movie}`,`series:${series}`];
const request=r=>{const response=personalLibrary(db,r);assert.equal(response.ok,true,JSON.stringify(response));return response.data;};

test('albums persist, deduplicate, rename, remove and delete without changing works or history',()=>{
  const created=request({action:'create',title:'  周末影院  ',workIds:ids}).album;
  assert.equal(created.title,'周末影院');assert.equal(created.count,2);
  request({action:'add',id:created.id,workIds:[ids[0],ids[0]]});
  assert.equal(request({action:'get',id:created.id}).album.count,2);
  request({action:'rename',id:created.id,title:'新的片单'});
  request({action:'remove',id:created.id,workIds:[ids[0]]});
  const reopened=openDb({path});
  const saved=personalLibrary(reopened,{action:'get',id:created.id}).data.album;
  assert.equal(saved.title,'新的片单');assert.deepEqual(saved.works.map(w=>w.id),[ids[1]]);reopened.close();
  request({action:'delete',id:created.id});
  assert.equal(personalLibrary(db,{action:'get',id:created.id}).error.code,'not_found');
  assert.equal(db.prepare('SELECT count(*) n FROM work WHERE deleted_at IS NULL').get().n,2);
});

test('album validation rejects invalid work kinds and protects channel and system collections atomically',()=>{
  const system=insertCollection(db,{name:'system',owner:'system'});
  const channel=insertCollection(db,{name:'channel',owner:'user',channel_id:'movie'});
  for(const id of [system,channel]) assert.equal(personalLibrary(db,{action:'delete',id:`album:${id}`}).error.code,'not_found');
  const before=request({action:'list'}).albums.length;
  for(const input of [{title:' '},{title:'x'.repeat(81)},{title:'bad',workIds:[ids[0],`movie:${series}`]}])
    assert.equal(personalLibrary(db,{action:'create',...input}).ok,false);
  assert.equal(request({action:'list'}).albums.length,before);
  assert.deepEqual(request({action:'candidates',query:'测试电影'}).works.map(w=>w.id),[ids[0]]);
});

test('history preserves seconds, event order, progress, completion and pagination',()=>{
  for(let i=0;i<43;i++)appendHistory(db,{work_id:movie,started_at:1791990000+i,position_to:i*60,completed:i===42});
  const first=request({action:'history',limit:40});
  assert.equal(first.entries.length,40);assert.equal(first.hasMore,true);
  assert.equal(first.entries[0].startedAt,1791990042);assert.equal(first.entries[0].position,2520);assert.equal(first.entries[0].completed,true);
  const rest=request({action:'history',offset:40,limit:40});
  assert.equal(rest.entries.length,3);assert.equal(rest.hasMore,false);
  assert.equal(new Set([...first.entries,...rest.entries].map(e=>e.id)).size,43);
  assert.equal(personalLibrary(db,{action:'history',offset:-1}).ok,false);
});

test('one work can belong to multiple albums and a member poster can be selected as cover',()=>{
  const asset=insertAsset(db,{kind:'poster',origin:'tmdb',remote_url:'https://image.test/poster.jpg',source_hash:'personal-cover-test'});
  updateWork(db,movie,{poster_asset_id:asset});
  const first=request({action:'create',title:'第一张片单'}).album;
  const second=request({action:'create',title:'第二张片单'}).album;
  request({action:'add',id:first.id,workIds:[`movie:${movie}`]});
  request({action:'add',id:second.id,workIds:[`movie:${movie}`]});
  assert.equal(request({action:'get',id:first.id}).album.count,1);
  assert.equal(request({action:'get',id:second.id}).album.count,1);
  const covered=request({action:'cover',id:first.id,coverWorkId:`movie:${movie}`}).album;
  assert.equal(covered.cover,'https://image.test/poster.jpg');
  assert.equal(request({action:'cover',id:first.id,coverWorkId:null}).album.cover,null);
});
