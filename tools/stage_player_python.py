"""Prepare isolated standard-library Python for the existing P1 helper.
Copies only interpreter runtime/stdlib; never site-packages, user config or data.
"""
import argparse,sys,shutil,zipfile,json,hashlib
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('destination');args=parser.parse_args()
source=Path(sys.base_prefix);target=Path(args.destination).resolve();target.mkdir(parents=True,exist_ok=True)
version=f'python{sys.version_info.major}{sys.version_info.minor}'
for name in ['python.exe','python3.dll',version+'.dll','vcruntime140.dll','vcruntime140_1.dll','LICENSE.txt']:
 path=source/name
 if path.is_file():shutil.copy2(path,target/name)
assert (target/'python.exe').is_file() and (target/(version+'.dll')).is_file(),'Interpreter runtime missing'
(target/'DLLs').mkdir(exist_ok=True)
for path in (source/'DLLs').iterdir():
 if path.is_file() and path.suffix.lower() in ('.pyd','.dll'):shutil.copy2(path,target/'DLLs'/path.name)
with zipfile.ZipFile(target/(version+'.zip'),'w',zipfile.ZIP_DEFLATED) as archive:
 for path in (source/'Lib').rglob('*.py'):
  rel=path.relative_to(source/'Lib')
  if not set(rel.parts).intersection({'site-packages','test','tests','__pycache__','idlelib','tkinter','turtledemo','ensurepip'}):archive.write(path,rel.as_posix())
(target/(version+'._pth')).write_text(version+'.zip\n.\nDLLs\n../../player-p1/host/tauri-window\n',encoding='utf-8')
print(json.dumps({'python':sys.version.split()[0],'files':sum(1 for p in target.rglob('*') if p.is_file()),'isolated':True,'sitePackages':False}))
