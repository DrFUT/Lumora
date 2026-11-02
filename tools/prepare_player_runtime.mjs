// Stage only P1 runtime dependencies, never its evidence, databases or build caches.
import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const destination=resolve(process.env.LUMORA_PLAYER_STAGE_DIR||join(root,'staging/player-runtime'));
const build=process.env.LUMORA_PLAYER_EXE?{exe:resolve(process.env.LUMORA_PLAYER_EXE),version:'explicit prebuilt'}:await (await import('./build_player_runtime.mjs')).buildPlayerRuntime();
const exe=build.exe;
const mappings=[
 [exe,'player/lumora-player.exe'],
 ['player-p1/core/player-core.mjs','player-p1/core/player-core.mjs'],
 ['player-p1/core/session.mjs','player-p1/core/session.mjs'],
 ['player-p1/core/state-machine.mjs','player-p1/core/state-machine.mjs'],
 ['player-p1/events/event-service.mjs','player-p1/events/event-service.mjs'],
 ['player-p0/contracts/protocol.mjs','player-p0/contracts/protocol.mjs'],
 ['player-p1/host/tauri-window/interactive-engine.py','player-p1/host/tauri-window/interactive-engine.py'],
 ['player-p1/host/tauri-window/mpv_event_helper.py','player-p1/host/tauri-window/mpv_event_helper.py'],
 ['player-p1/host/tauri-window/track_selection.py','player-p1/host/tauri-window/track_selection.py'],
 ['player-p0/deps/mpv-dev/libmpv-2.dll','player-p0/deps/mpv-dev/libmpv-2.dll'],
];
const files=[];
const python=spawnSync(process.env.LUMORA_PLAYER_BUILD_PYTHON||'python',[join(root,'tools/stage_player_python.py'),join(destination,'runtime/python')],{encoding:'utf8',windowsHide:true});
if(python.status!==0)throw Error('Player Python runtime staging failed: '+python.stderr);
for(const [source,name] of mappings){const from=resolve(root,source),to=join(destination,name);const data=await readFile(from);await mkdir(dirname(to),{recursive:true});if(from!==to)await copyFile(from,to);files.push({path:name,size:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
async function hashPython(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())await hashPython(path);else{const data=await readFile(path);files.push({path:path.slice(destination.length+1).replaceAll('\\','/'),size:data.length,sha256:createHash('sha256').update(data).digest('hex')});}}}
await hashPython(join(destination,'runtime/python'));
await writeFile(join(destination,'player-runtime-manifest.json'),JSON.stringify({schemaVersion:1,playerVersion:build.version,playerBuild:{version:build.version,status:build.status,size:build.size,sha256:build.sha256},files,python:JSON.parse(python.stdout)},null,2));
console.log(JSON.stringify({destination,files:files.length,pythonBundled:true}));
