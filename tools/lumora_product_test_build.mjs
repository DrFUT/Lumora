// Builds isolated real application installers. Never reads a private key:
// Tauri receives only the path to an existing test-only signing key.
import {readFile, writeFile, mkdir, cp, readdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {homedir} from 'node:os';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve('.rc-runtime/product-launcher-e2e');
const bundle=resolve('.cargo-target/debug/bundle/nsis');
const sources=['src-tauri/src/launcher.rs','src-tauri/src/main.rs','src-tauri/src/lib.rs','src-tauri/src/bin/lumora-launcher.rs','src-tauri/nsis/installer.nsi','src-tauri/build.rs','src-tauri/tauri.conf.json','prototype/app.js'];
async function fingerprint(){const hash=createHash('sha256');for(const path of sources){hash.update(path);hash.update(await readFile(path));}return hash.digest('hex');}
const sourceSha256=await fingerprint();
// Only an existing isolated TEST key pair is required. Configurations and
// fault hooks are reproducible from this source, with workspace-relative roots.
// Never fall back to the production signing key or generate any key here.
const pubkey=(await readFile(join(root,'test-signing.key.pub'),'utf8')).trim();
const hooks=join(root,'test-hooks.nsh');
await mkdir(root,{recursive:true});
await writeFile(hooks,`!macro LUMORA_TEST_AFTER_PAYLOAD
  ReadEnvStr $0 LUMORA_TEST_INSTALL_FAULT
  \${If} $0 == "disk-full"
    ; Controlled ERROR_DISK_FULL after real NSIS payload writes, not volume filling.
    SetErrorLevel 112
    Quit
  \${ElseIf} $0 == "pause"
    Sleep 30000
  \${EndIf}
!macroend
`);
const baseline={version:'1.0.0',identifier:'com.lumora.launcher-e2e',productName:'Lumora Launcher E2E',
  bundle:{windows:{nsis:{installMode:'currentUser',installerHooks:hooks,compression:'zlib'}},useLocalToolsDir:true},
  plugins:{updater:{pubkey,endpoints:['http://127.0.0.1:18765/update/latest.json'],dangerousInsecureTransportProtocol:true}}};
if(process.argv.includes('--prepare-only')){await writeFile(join(root,'1.0.0.json'),JSON.stringify(baseline,null,2));console.log('Prepared isolated test configuration and hooks; no build or key generation.');process.exit(0);}
const env={...process.env,CARGO_TARGET_DIR:resolve('.cargo-target'),TAURI_SIGNING_PRIVATE_KEY:join(root,'test-signing.key'),TAURI_SIGNING_PRIVATE_KEY_PASSWORD:''};
async function build(config){await mkdir(root,{recursive:true});const file=join(root,config.legacy?'legacy-flat.json':config.version+'.json');const legacy=config.legacy;delete config.legacy;await writeFile(file,JSON.stringify(config,null,2));console.log('BUILD '+(legacy?'legacy flat':config.version));const code=await new Promise((res,rej)=>{const p=spawn('cargo',['tauri','build','--debug','--bundles','nsis','--config',file],{cwd:resolve('src-tauri'),env,stdio:'inherit',windowsHide:true});p.once('error',rej);p.once('exit',res);});if(code!==0)throw Error('Build failed: '+code);}
for(const version of ['1.0.0','1.0.1','1.0.2'])await build({...structuredClone(baseline),version});
// The legacy test installer uses Tauri's stock flat-layout template.
const cache=join(process.env.CARGO_HOME||join(homedir(),'.cargo'),'registry','src');
let template;
for(const registry of await readdir(cache)){const candidate=join(cache,registry,'tauri-bundler-2.10.0','src/bundle/windows/nsis/installer.nsi');if(await readFile(candidate).then(()=>true,()=>false)){template=candidate;break;}}
if(!template)throw Error('Cached stock NSIS template not available');
const saved=join(root,'versioned-artifacts');await mkdir(saved,{recursive:true});
for(const ext of ['.exe','.exe.sig'])await cp(join(bundle,'Lumora Launcher E2E_1.0.0_x64-setup'+ext),join(saved,'1.0.0'+ext));
try{const legacy=structuredClone(baseline);legacy.legacy=true;legacy.bundle.windows.nsis.template=template;await build(legacy);for(const ext of ['.exe','.exe.sig'])await cp(join(bundle,'Lumora Launcher E2E_1.0.0_x64-setup'+ext),join(root,'legacy-flat'+ext));}
finally{for(const ext of ['.exe','.exe.sig'])await cp(join(saved,'1.0.0'+ext),join(bundle,'Lumora Launcher E2E_1.0.0_x64-setup'+ext));}
if(await fingerprint()!==sourceSha256)throw Error('Product sources changed while building; rebuild before accepting E2E results');
const artifacts={};for(const v of ['1.0.0','1.0.1','1.0.2']){const path=join(bundle,`Lumora Launcher E2E_${v}_x64-setup.exe`);artifacts[v]=createHash('sha256').update(await readFile(path)).digest('hex');}
await writeFile(join(root,'package-build.json'),JSON.stringify({at:new Date().toISOString(),sourceSha256,sources,artifacts},null,2));
console.log('Built three versioned packages and one stock flat-layout package. Production configuration and keys unchanged.');
