import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedProcessSnapshot} from '../tools/p3_process_ownership.mjs';
const p=(pid,parent,second)=>({ProcessId:pid,ParentProcessId:parent,CreationDate:`2026-11-01T01:00:${String(second).padStart(2,'0')}.000Z`});
test('GUI ownership follows descendants after their original parent exits',()=>{
 const known=new Map([[1,null]]);
 assert.equal(ownedProcessSnapshot(known,[p(3,2,3),p(2,1,2),p(1,0,1)]).length,3);
 assert.deepEqual(ownedProcessSnapshot(known,[p(3,2,3)]).map(p=>p.ProcessId),[3]);
});
test('reused PID and its unrelated descendants are excluded',()=>{
 const known=new Map([[1,null]]);
 ownedProcessSnapshot(known,[p(1,0,1),p(2,1,2)]);
 assert.deepEqual(ownedProcessSnapshot(known,[p(2,99,8),p(3,2,9)]),[]);
});
test('older unrelated process cannot become a child of a reused parent PID',()=>{
 const known=new Map([[1,null]]);
 assert.deepEqual(ownedProcessSnapshot(known,[p(1,0,8),p(2,1,2)]).map(p=>p.ProcessId),[1]);
});
