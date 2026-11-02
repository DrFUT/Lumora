import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const stage=resolve('staging/player-runtime'),manifest=JSON.parse(await readFile(join(stage,'player-runtime-manifest.json'),'utf8'));
const target=resolve('.rc-runtime/p3-integration/sealed-runtime-'+randomUUID());
for(const f of manifest.files){const to=join(target,f.path);await mkdir(dirname(to),{recursive:true});await copyFile(join(stage,f.path),to);}
async function inventory(dir=target){let list=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=join(dir,e.name);if(e.isDirectory())list.push(...await inventory(path));else list.push([path.slice(target.length+1),createHash('sha256').update(await readFile(path)).digest('hex')]);}return list.sort((a,b)=>a[0].localeCompare(b[0]));}
const before=await inventory();
const child=spawnSync(join(target,'runtime/python/python.exe'),['-B','-c','import ctypes, argparse, queue, threading, mpv_event_helper, track_selection; import sys; assert sys.dont_write_bytecode'],{encoding:'utf8',windowsHide:true});
assert.equal(child.status,0,child.stderr);const after=await inventory();assert.deepEqual(after,before);
await writeFile(join(target,'verification.json'),JSON.stringify({status:'PASS',files:before.length,bytecodeDisabled:true,inventoryUnchanged:true},null,2));console.log(JSON.stringify({status:'PASS',target,files:before.length}));
