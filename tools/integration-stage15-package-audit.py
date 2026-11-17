"""Static release/installer audit. Does not execute installers or change registry."""
import hashlib, json, pathlib, re, subprocess
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'docs/integration-stage15-evidence'
OLD=pathlib.Path('D:/MyCinema/.worktrees/lumora-release-candidate')
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def script(p):
    text=p.read_text(encoding='utf-8-sig')
    defines=dict(re.findall(r'^!define (\w+) "([^"\n]*)"',text,re.M))
    name=defines['PRODUCTNAME'];manufacturer=defines['MANUFACTURER']
    return dict(path=str(p),sha256=sha(p),defines={k:defines.get(k) for k in ['MANUFACTURER','PRODUCTNAME','VERSION','BUNDLEID','INSTALLMODE','UNINSTALLERSIGNCOMMAND','INSTALLWEBVIEW2MODE']},resolved=dict(uninstallKey='Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+name,locationKey='Software\\'+manufacturer+'\\'+name,defaultDirectory='$LOCALAPPDATA\\'+name,shortcut=name+'.lnk'),legacyProductAlias=bool(re.search(r'(?im)^[ \t]*(?:ReadRegStr|!define[ \t]+(?:UNINSTKEY|MANUPRODUCTKEY|LEGACY\w*))\b[^\n]*MyCinema',text)) if name!='MyCinema' else None,excerpts=[dict(line=i+1,text=s) for i,s in enumerate(text.splitlines()) if any(x in s for x in ['ReadRegStr $R0 SHCTX','ReadRegStr $R1 SHCTX','ReadRegStr $4 SHCTX','StrCpy $INSTDIR "$LOCALAPPDATA','BUNDLEID}.installer','RMDir /r','DeleteRegKey SHCTX'])])
rc=ROOT/'output/release-candidate/Lumora-1.1.2-rc1'
manifest=json.loads((rc/'file-manifest.json').read_text(encoding='utf-8'))
bad=[f['path'] for f in manifest['files'] if (rc/f['path']).stat().st_size!=f['bytes'] or sha(rc/f['path'])!=f['sha256']]
result=dict(rc1Files=sum(p.is_file() for p in rc.rglob('*')),rc1ManifestSha256=sha(rc/'file-manifest.json'),manifestMismatches=bad,oldInstaller=script(OLD/'.release-dev/cargo-target/release/nsis/x64/installer.nsi'),rc1Installer=script(ROOT/'.integration-rc1-build/release/nsis/x64/installer.nsi'),databaseChangesSince111=subprocess.check_output(['git','-C',str(ROOT),'diff','v1.1.1','--','src-tauri/migrations','repository/db.ts'],text=True),rc1Config=json.loads((ROOT/'src-tauri/tauri.rc1.conf.json').read_text(encoding='utf-8')))
result['upgradeIdentityMatch']=result['oldInstaller']['resolved']==result['rc1Installer']['resolved']
result['finding']='Static installer identity regression: RC1 reads only Lumora registry paths; official 1.1.1 writes MyCinema. BUNDLEID equality protects a mutex, not previous-install discovery. Actual NSIS upgrade NOT TESTED.'
with (OUT/'package-audit-v2.json').open('x',encoding='utf-8') as f:json.dump(result,f,ensure_ascii=False,indent=2)
print(json.dumps({k:result[k] for k in ['rc1Files','manifestMismatches','upgradeIdentityMatch','databaseChangesSince111','finding']},ensure_ascii=False,indent=2))
