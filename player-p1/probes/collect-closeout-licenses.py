"""Read-only provenance collection; NOT a redistribution clearance tool."""
import concurrent.futures, datetime, hashlib, json, shutil, tomllib, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
folder=ROOT/'evidence/local'/('license-review-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S'))
folder.mkdir(parents=True)
public={
 'mpv-Copyright':'https://raw.githubusercontent.com/mpv-player/mpv/e471496c56/Copyright',
 'mpv-GPLv2':'https://raw.githubusercontent.com/mpv-player/mpv/e471496c56/LICENSE.GPL',
 'mpv-LGPLv21':'https://raw.githubusercontent.com/mpv-player/mpv/e471496c56/LICENSE.LGPL',
 'mpv-build-recipe':'https://raw.githubusercontent.com/shinchiro/mpv-winbuild-cmake/master/packages/mpv.cmake',
 'ffmpeg-COPYING':'https://raw.githubusercontent.com/FFmpeg/FFmpeg/9a861e968/COPYING.LGPLv2.1',
 'ffmpeg-LICENSE':'https://raw.githubusercontent.com/FFmpeg/FFmpeg/9a861e968/LICENSE.md',
 'ffmpeg-legal':'https://www.ffmpeg.org/legal.html',
 'webview2-distribution':'https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution',
 'vc-runtime-distribution':'https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files?view=msvc-170',
}
def fetch(item):
 name,url=item
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Lumora-P1-license-review'}),timeout=20) as response:
   data=response.read(2*1024*1024)
   path=folder/(name+('.html' if b'<html' in data[:500].lower() or b'<!doctype' in data[:500].lower() else '.txt'));path.write_bytes(data)
   return {'name':name,'url':url,'final_url':response.url,'status':response.status,'file':str(path.relative_to(ROOT)),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'exact_binary_match':'NOT VERIFIED: mpv/ffmpeg commit abbreviations from runtime; build recipe master is reference only'}
 except Exception as exc:return {'name':name,'url':url,'status':'FETCH_FAILED','error_class':type(exc).__name__}
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:references=list(pool.map(fetch,public.items()))
lock=tomllib.loads((ROOT/'host/tauri-window/Cargo.lock').read_text(encoding='utf8'))
registry=Path.home()/'.cargo/registry/src'
crates=[]
for package in lock['package']:
 name,version=package['name'],package['version'];matches=list(registry.glob('*/'+name+'-'+version+'/Cargo.toml'))
 record={'name':name,'version':version,'locked_source':package.get('source'),'checksum':package.get('checksum'),'scope':'lock entry; not proof this package is linked into Windows build'}
 if matches:
  manifest=tomllib.loads(matches[0].read_text(encoding='utf8'));info=manifest['package'];record.update({'declared_license':info.get('license'),'license_file':info.get('license-file'),'repository':info.get('repository'),'metadata_source':str(matches[0]),'metadata_sha256':hashlib.sha256(matches[0].read_bytes()).hexdigest()})
  if name in ['tauri','tauri-runtime-wry','wry','tao','webview2-com','webview2-com-sys','webview2-com-macros']:
   saved=[]
   for p in matches[0].parent.iterdir():
    if p.is_file() and p.name.upper().startswith(('LICENSE','COPYING','NOTICE','AUTHORS')):
     target=folder/(name+'-'+version+'-'+p.name);shutil.copyfile(p,target)
     saved.append({'file':str(target.relative_to(ROOT)),'sha256':hashlib.sha256(target.read_bytes()).hexdigest()})
   record['available_license_texts']=saved
 else:record['metadata_status']='NOT AVAILABLE IN LOCAL CARGO CACHE'
 crates.append(record)
inventory=json.loads((ROOT/'evidence/manifests/dependency-inventory-20261025.json').read_text(encoding='utf8'))
manifest={'schemaVersion':1,'created_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'NOT CLEARED','scope':'public reference material and local Cargo cache only; no build, no new runtime dependency install','binary_inventory':inventory,'references':references,'cargo_lock_sha256':hashlib.sha256((ROOT/'host/tauri-window/Cargo.lock').read_bytes()).hexdigest(),'cargo_packages':crates,'gaps':['Exact shinchiro build recipe commit/patches and all linked libraries not mapped.','No verified complete corresponding source/build bundle for actual binary.','No final selected LICENSE/NOTICE bundle or license-compatibility decision.','Public reference download success does not clear redistribution.','Windows/WebView2/GPU driver license and runtime installation strategy need product-specific review.']}
(folder/'result.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'evidence_directory':str(folder),'status':'NOT CLEARED','references':[(r['name'],r['status']) for r in references],'cargo_packages':len(crates),'metadata_missing':sum('metadata_status' in p for p in crates)},ensure_ascii=False))
