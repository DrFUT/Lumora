// Optimized product acceptance packages; isolated identity, existing TEST key.
// No --debug, no weakened HTTPS, no production configuration/key mutations.
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve('.rc-runtime/release-acceptance');
await mkdir(root,{recursive:true});
const sources=['src-tauri/src/launcher.rs','src-tauri/src/main.rs','src-tauri/src/lib.rs','src-tauri/src/bin/lumora-launcher.rs','src-tauri/nsis/installer.nsi','src-tauri/build.rs','src-tauri/Cargo.toml','src-tauri/Cargo.lock','src-tauri/tauri.conf.json','prototype/app.js'];
async function fingerprint(){const h=createHash('sha256');for(const p of sources){h.update(p);h.update(await readFile(p));}return h.digest('hex');}
const sourceSha256=await fingerprint();
const key=resolve('.rc-runtime/product-launcher-e2e/test-signing.key');
const pubkey=(await readFile(key+'.pub','utf8')).trim();
const hooks=join(root,'test-hooks.nsh');
await writeFile(hooks,`!macro LUMORA_TEST_AFTER_PAYLOAD
  ReadEnvStr $0 LUMORA_TEST_INSTALL_FAULT
  \${If} $0 == "disk-full"
    SetErrorLevel 112
    Quit
  \${ElseIf} $0 == "pause"
    Sleep 30000
  \${EndIf}
!macroend
`);
const env={...process.env,CARGO_TARGET_DIR:resolve('.cargo-target'),TAURI_SIGNING_PRIVATE_KEY:key,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:''};
const artifacts={};
for(const version of ['1.0.0','1.0.1']) {
 const config={version,identifier:'com.lumora.release-acceptance',productName:'Lumora Release Acceptance',bundle:{windows:{nsis:{installMode:'currentUser',installerHooks:hooks,compression:'zlib'}},useLocalToolsDir:true},plugins:{updater:{pubkey,endpoints:['https://localhost:18766/update/latest.json']}}};
 const path=join(root,version+'.json');await writeFile(path,JSON.stringify(config,null,2));
 const status=await new Promise((res,rej)=>{const p=spawn('cargo',['tauri','build','--bundles','nsis','--config',path],{cwd:resolve('src-tauri'),env,windowsHide:true,stdio:'inherit'});p.once('error',rej);p.once('exit',res);});
 if(status!==0)throw Error('Release build failed '+status);
 const packagePath=resolve(`.cargo-target/release/bundle/nsis/Lumora Release Acceptance_${version}_x64-setup.exe`);
 for(const ext of ['', '.sig'])await cp(packagePath+ext,join(root,version+'.exe'+ext));
 // Bundler patches UNK -> NSS inside the installer, then restores app.exe.
 const app=await readFile('.cargo-target/release/app.exe');
 const token=app.indexOf('__TAURI_BUNDLE_TYPE_VAR_UNK');
 if(token<0)throw Error('Bundler token missing');
 Buffer.from('__TAURI_BUNDLE_TYPE_VAR_NSS').copy(app,token);
 artifacts[version]={sha256:createHash('sha256').update(await readFile(packagePath)).digest('hex'),launcherSha256:createHash('sha256').update(await readFile('.cargo-target/release/lumora-launcher.exe')).digest('hex'),appSha256:createHash('sha256').update(app).digest('hex')};
}
if(await fingerprint()!==sourceSha256)throw Error('Source changed during build');
await writeFile(join(root,'package-build.json'),JSON.stringify({at:new Date().toISOString(),profile:'release (optimized, no debug_assertions)',sourceSha256,sources,artifacts,identity:'com.lumora.release-acceptance',testOnly:'Test public key, loopback HTTPS endpoint, installer failure hook; product source/default NSIS otherwise unchanged'},null,2));
