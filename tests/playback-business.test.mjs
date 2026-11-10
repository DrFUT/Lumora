import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
const source=()=>readFileSync(new URL('../bridge/playback-business.js',import.meta.url),'utf8');
function create(){let state={session_id:randomUUID(),context:{work_id:7,media_file_id:9},engine:{position_sec:42},state:'paused'};const calls=[];
 const root={crypto:{randomUUID},LUMORA:{async invokeSafe(cmd,args){calls.push({cmd,args});return {ok:true,data:cmd==='playback_status'?structuredClone(state):{accepted:true}};}}};vm.runInNewContext(source(),{globalThis:root});return {api:root.LumoraPlayback,calls,state};}
test('Jarvis business control obtains the active context and wraps a versioned scoped command',async()=>{const {api,calls,state}=create();assert.equal((await api.currentContext()).media_file_id,9);await api.pause();const c=calls.at(-1);assert.equal(c.cmd,'playback_control');assert.equal(c.args.command.session_id,state.session_id);assert.equal(c.args.command.action,'pause');assert.equal(c.args.command.schemaVersion,1);});
test('business open passes exact library identity, and invalid seek never reaches player',async()=>{const {api,calls}=create();await api.openMedia({workId:'movie:7',mediaFileId:9});assert.equal(calls[0].cmd,'play_launch');assert.equal(calls[0].args.mediaFileId,9);await assert.rejects(()=>api.seek(-1),/position/);assert.equal(calls.length,1);});
