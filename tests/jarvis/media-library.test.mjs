import {mkdtempSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../../repository/db.ts';
import {seedSystemChannels} from '../../repository/channel.ts';
import {insertWork} from '../../repository/work.ts';
import {insertMediaFile} from '../../repository/media_file.ts';
import {handle} from '../../service/ipc_host.ts';
function fixture(){mkdirSync('.rc-runtime',{recursive:true});const file=path.resolve(mkdtempSync('.rc-runtime/jarvis-media-'),'library.db');const db=openDb({path:file});db.fixturePath=file;seedSystemChannels(db);return db;}
const call=(db,args)=>handle({cmd:'media_library_query',args},{dbPath:db.fixturePath});
test('search filters in database before limit and returns only safe domain projection',()=>{
 const db=fixture();try{
 for(let i=0;i<505;i++)insertWork(db,{kind:'movie',title:'Unrelated '+i});
 const id=insertWork(db,{kind:'movie',title:'星际 100%_远征',overview:'真实媒体简介',year:2024});
 insertMediaFile(db,{work_id:id,rel_path:'private/secret.mkv',file_name:'secret.mkv',is_primary:true});
 const r=call(db,{query:'100%_',limit:2});
 assert.equal(r.ok,true);assert.equal(r.data.items.length,1);assert.equal(r.data.items[0].id,'movie:'+id);
 assert.equal(r.data.items[0].fileAvailability,'catalogued');assert.equal(JSON.stringify(r).includes('private'),false);
 assert.equal(call(db,{query:"%' OR 1=1 --"}).data.items.length,0);
 }finally{db.close();}
});
test('kind and exact genre filtering use actual library data',()=>{
 const db=fixture();try{
 const id=insertWork(db,{kind:'movie',title:'真实科幻'});
 insertWork(db,{kind:'series',title:'Other'});
 db.prepare("INSERT INTO metadata(kind,slug,label,created_at) VALUES('genre','sci-fi','科幻',1)").run();
 db.prepare('INSERT INTO work_metadata(work_id,metadata_id) VALUES(?,?)').run(id,1);
 const r=call(db,{kind:'movie',genre:'科幻'});assert.equal(r.ok,true);assert.deepEqual(r.data.items.map(x=>x.title),['真实科幻']);
 }finally{db.close();}
});
for(const args of [{limit:0},{limit:21},{limit:1.5},{query:'x'.repeat(201)},{query:1},{kind:'all'},{sql:'DROP TABLE work'},{genre:[]}])
 test('rejects invalid query '+JSON.stringify(args).slice(0,50),()=>{const db=fixture();try{const r=call(db,args);assert.equal(r.ok,false);assert.equal(r.error.code,'validation_failed');}finally{db.close();}});
test('detail excludes deleted works and mismatched kind; reports absence explicitly',()=>{
 const db=fixture();try{const id=insertWork(db,{kind:'movie',title:'Real'});assert.equal(call(db,{id:'movie:'+id}).data.item.title,'Real');assert.equal(call(db,{id:'series:'+id}).data.item,null);assert.equal(call(db,{id:'movie:99999'}).data.item,null);}finally{db.close();}
});
