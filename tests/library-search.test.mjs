import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../repository/db.ts';
import {insertWork,softDeleteWork,updateWork} from '../repository/work.ts';
import {personalLibrary} from '../service/personal_library.ts';

test('library search covers the entire database, normalizes text and ranks title matches',()=>{
  const db=openDb();
  try {
    for(let i=0;i<510;i++) insertWork(db,{kind:'movie',title:'无关作品 '+i});
    const partial=insertWork(db,{kind:'anime',title:'熊出没之年货',original_title:'Boonie Bears'});
    const exact=insertWork(db,{kind:'anime',title:'熊出没'});
    const hidden=insertWork(db,{kind:'movie',title:'熊出没已删除'});softDeleteWork(db,hidden);
    const fullwidth=insertWork(db,{kind:'movie',title:'ＡＢＣ Test',overview:'森林冒险故事'});
    const search=(query,offset=0)=>personalLibrary(db,{action:'search',query,offset});
    assert.deepEqual(search('熊出没').data.works.map(w=>w.id),['anime:'+exact,'anime:'+partial]);
    assert.equal(search('熊出').data.works.length,2);
    assert.equal(search('BOONIE').data.works[0].id,'anime:'+partial);
    assert.equal(search('abc').data.works[0].id,'movie:'+fullwidth);
    assert.equal(search('森林').data.works[0].id,'movie:'+fullwidth);
    for(const query of ['%', '_', '"', "' OR 1=1 --"]) assert.equal(search(query).data.works.length,0);
    assert.equal(search('').data.hasMore,true);assert.equal(search('').data.works.length,60);
    assert.equal(search('',60).data.works.length,60);
    updateWork(db,exact,{title:'新片名'});
    assert.deepEqual(search('熊出没').data.works.map(w=>w.id),['anime:'+partial]);
    assert.equal(search('x'.repeat(201)).ok,false);
    assert.equal(search('熊',-1).ok,false);
  }finally{db.close();}
});
