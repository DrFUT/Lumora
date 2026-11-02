"""One isolated GUI acceptance run; never reads/writes the production database."""
import argparse, ctypes, datetime, hashlib, json, os, re, shutil, socket, subprocess, sys, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--case',choices=['controls','missing','eof','helper-crash','host-kill','repeat','lifecycle','cycles','soak','native-soak','remote-observation','bridge-crash','history-failure','journal-failure'],default='controls');parser.add_argument('--manual',action='store_true');args=parser.parse_args()
folder=ROOT/'evidence/local'/('interactive-'+args.case+'-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S')+'-'+uuid.uuid4().hex[:6]);folder.mkdir(parents=True)
known=json.loads((ROOT/'evidence/local/local-capabilities-20261025T064725/result.json').read_text(encoding='utf8'))
media=next(s['path'] for s in known['samples'] if s['sample']=='hdr-multi-track')
if os.environ.get('LUMORA_P1_MEDIA'):media=os.environ['LUMORA_P1_MEDIA']
if args.case=='missing':media=str(folder/'deliberately-missing.mp4')
uri=os.environ.get('LUMORA_P1_PLAYBACK_URI') or Path(media).as_uri()
context=json.loads(os.environ['LUMORA_P1_CONTEXT_JSON']) if os.environ.get('LUMORA_P1_CONTEXT_JSON') else {'work_id':101,'work_kind':'movie','media_file_id':202,'episode_id':None}
request={'schemaVersion':1,'request_id':str(uuid.uuid4()),'context':context,'location':{'uri':uri,'type':'webdav' if uri.startswith('http') else 'local_file'},'startPolicy':'from-start'}
(folder/'request.json').write_text(json.dumps(request),encoding='utf8')
seed=subprocess.run(['node','--experimental-strip-types',str(ROOT/'probes/seed-exact-history.mjs'),str(folder)],capture_output=True,timeout=20)
(folder/'seed.stdout.log').write_bytes(seed.stdout);(folder/'seed.stderr.log').write_bytes(seed.stderr)
if seed.returncode:raise SystemExit('ISOLATED_CATALOG_SEED_FAILED '+str(folder))
if args.case=='history-failure':
 import sqlite3
 with sqlite3.connect(folder/'events.db') as fixture_db:fixture_db.execute("CREATE TRIGGER p1_deny_history BEFORE INSERT ON play_history BEGIN SELECT RAISE(ABORT,'P1_TEST_HISTORY_DENIED'); END")
with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
env={**os.environ,'LUMORA_P1_INTERACTIVE':'1','LUMORA_P1_MEDIA':os.environ.get('LUMORA_P1_PLAYBACK_URI') or media,'LUMORA_P1_HELPER':str(ROOT/'host/tauri-window/interactive-engine.py'),'LUMORA_P1_PYTHON':sys.executable,'LUMORA_P1_BRIDGE_HOST':str(ROOT/'host/tauri-window/interactive-bridge.mjs'),'LUMORA_P1_BRIDGE_DB':str(folder/'events.db'),'LUMORA_P1_BRIDGE_EVENTS':str(folder/'events.ndjson'),'LUMORA_P1_BRIDGE_RESULT':str(folder/'bridge-result.json'),'LUMORA_P1_BRIDGE_REQUEST':str(folder/'request.json'),'LUMORA_P1_OPEN_RESULT':str(folder/'open-result.json'),'LUMORA_P1_FRONTEND_RESULT':str(folder/'frontend-result.json'),'LUMORA_LIBMPV_DLL':str(ROOT.parent/'player-p0/deps/mpv-dev/libmpv-2.dll'),'LUMORA_P1_TAURI_RESULT':str(folder/'engine-result.json'),'LUMORA_P1_SETUP_LOG':str(folder/'setup.log'),'LUMORA_P1_WEBVIEW_DATA':str(folder/'webview'),'LUMORA_P1_AUTO_EXIT_SECONDS':'180','WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS':f'--remote-debugging-port={port} --remote-debugging-address=127.0.0.1','PYTHONIOENCODING':'utf-8'}
env['LUMORA_P1_EXACT_HISTORY']='1'
if args.case=='journal-failure':env['LUMORA_P1_JOURNAL_FAULT']='1'
if args.case in ('soak','native-soak'):env['LUMORA_P1_AUTO_EXIT_SECONDS']='1950'
if args.case=='cycles':env['LUMORA_P1_AUTO_EXIT_SECONDS']='300'
if os.environ.get('LUMORA_P1_RUN_POINTER'):Path(os.environ['LUMORA_P1_RUN_POINTER']).write_text(str(folder),encoding='utf8')
with (folder/'stdout.log').open('wb') as stdout,(folder/'stderr.log').open('wb') as stderr:
 process=subprocess.Popen([str(ROOT/'out/tauri-target/debug/lumora-player-p1-tauri.exe')],env=env,cwd=ROOT,stdout=stdout,stderr=stderr)
 launch={'pid':process.pid,'port':port,'case':args.case,'evidence_directory':str(folder),'context':context,'manual':args.manual,'binary_sha256':hashlib.sha256((ROOT/'out/tauri-target/debug/lumora-player-p1-tauri.exe').read_bytes()).hexdigest(),'auto_exit_seconds':int(env['LUMORA_P1_AUTO_EXIT_SECONDS']),'visual_soak':env.get('LUMORA_P1_VISUAL_SOAK')=='1','host_started_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
 if launch['visual_soak']:
  snapshots=folder/'probe-sources';snapshots.mkdir()
  launch['probe_sources']=[]
  for relative_source in ['probes/run-interactive.py','probes/native-soak-driver.mjs','probes/observe-visible-video.ps1','probes/native-ui-input.ps1','probes/observe-player-mouse.py','reports/24-visible-soak-fixed-protocol.md']:
   source=ROOT/relative_source;shutil.copy2(source,snapshots/source.name)
   launch['probe_sources'].append({'path':relative_source,'sha256':hashlib.sha256(source.read_bytes()).hexdigest()})
 (folder/'launch.json').write_text(json.dumps(launch),encoding='utf8')
 driver_exit_code=None
 if not args.manual:
  try:
   driver_script=ROOT/'probes/native-soak-driver.mjs' if args.case=='native-soak' else ROOT/'probes/interactive-ui-driver.mjs'
   driver=subprocess.run(['node',str(driver_script),str(folder)],cwd=ROOT,env=env,capture_output=True,timeout=1900 if args.case in ('soak','native-soak') else 280 if args.case=='cycles' else 140)
   driver_exit_code=driver.returncode
   (folder/'driver.stdout.log').write_bytes(driver.stdout);(folder/'driver.stderr.log').write_bytes(driver.stderr)
   print(driver.stdout.decode('utf8',errors='replace'),flush=True)
  except subprocess.TimeoutExpired as exc:
   (folder/'driver.stdout.log').write_bytes(exc.stdout or b'');(folder/'driver.stderr.log').write_bytes((exc.stderr or b'')+b'\nDRIVER_TIMEOUT\n')
 timed_out=False
 try:exit_code=process.wait(timeout=180 if args.manual else 12)
 except subprocess.TimeoutExpired:timed_out=True;process.kill();exit_code=process.wait()
replay=subprocess.run(['node',str(ROOT/'probes/verify-bridge-replay.mjs'),str(folder/'events.db'),str(folder/'events.ndjson')],capture_output=True,timeout=15)
try:verification=json.loads(replay.stdout)
except ValueError:verification={'status':'FAIL'}
kernel=ctypes.WinDLL('kernel32',use_last_error=True);kernel.OpenProcess.argtypes=[ctypes.c_uint,ctypes.c_int,ctypes.c_uint];kernel.OpenProcess.restype=ctypes.c_void_p
kernel.WaitForSingleObject.argtypes=[ctypes.c_void_p,ctypes.c_uint];kernel.CloseHandle.argtypes=[ctypes.c_void_p]
owned_pids={process.pid}
setup=(folder/'setup.log').read_text(encoding='utf8') if (folder/'setup.log').exists() else ''
owned_pids.update(int(p) for p in re.findall(r'interactive (?:helper spawned|bridge spawned|child) pid=(\d+)',setup))
processes=[]
for pid in sorted(owned_pids):
 handle=kernel.OpenProcess(0x100000,False,pid)
 if handle:
  wait=kernel.WaitForSingleObject(handle,0);kernel.CloseHandle(handle);processes.append({'pid':pid,'exited':wait==0,'wait':wait})
 else:
  error=ctypes.get_last_error();processes.append({'pid':pid,'exited':error==87,'open_error':error})
audit=subprocess.run(['node',str(ROOT/'probes/audit-interactive-db.mjs'),str(folder)],capture_output=True,timeout=15)
try:db_audit=json.loads(audit.stdout)
except ValueError:db_audit={'status':'FAIL'}
(folder/'database-audit.json').write_text(json.dumps(db_audit,indent=2),encoding='utf8')
try:
 if args.case=='native-soak':
  driver_result=json.loads((folder/'native-soak-result.json').read_text(encoding='utf8'));ui_pass=driver_result.get('status')=='PASS'
 else:
  driver_result=json.loads((folder/'ui-driver-result.json').read_text(encoding='utf8'));ui_pass=all(r['status']=='PASS' for r in driver_result['results']) and bool(driver_result['results'])
except (OSError,ValueError):ui_pass=False
release_pass=all(p['exited'] for p in processes)
status='PASS' if ui_pass and driver_exit_code==0 and release_pass and not timed_out and verification.get('status')=='PASS' and db_audit.get('status')=='PASS' and (exit_code==0 or args.case=='host-kill') else 'FAIL'
(folder/'host-result.json').write_text(json.dumps({'status':status,'pid':process.pid,'exit_code':exit_code,'exit_code_hex':hex(exit_code&0xffffffff),'driver_exit_code':driver_exit_code,'timed_out':timed_out,'replay':verification,'owned_processes':processes,'resource_release_status':'PASS' if release_pass else 'FAIL','db_audit_status':db_audit.get('status')},indent=2),encoding='utf8')
print(json.dumps({'status':status,'evidence_directory':str(folder),'host_exit_code':exit_code,'timed_out':timed_out,'replay':verification.get('status'),'resource_release':'PASS' if release_pass else 'FAIL'},ensure_ascii=False))
sys.exit(0 if status=='PASS' else 2)
