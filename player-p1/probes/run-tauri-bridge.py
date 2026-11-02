"""Repeatable isolated Windows GUI evidence, no production build or DB."""
import argparse, datetime, json, os, re, sqlite3, subprocess, sys, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--scenario', choices=['normal','eof','missing','crash','capabilities','remote','remote-disconnect','remote-permission','remote-missing'], default='normal'); parser.add_argument('--reuse-db'); args = parser.parse_args()
    media = os.environ.get('LUMORA_P1_MEDIA')
    playback_uri=os.environ.get('LUMORA_P1_PLAYBACK_URI')
    if not playback_uri and (not media or not Path(media).is_file()): raise SystemExit('Set LUMORA_P1_MEDIA to the real local sample')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S')
    folder = ROOT/'evidence/local'/('tauri-bridge-'+args.scenario+'-'+stamp+'-'+uuid.uuid4().hex[:6]); folder.mkdir(parents=True)
    db = Path(args.reuse_db).resolve() if args.reuse_db else folder/'events.db'
    if not db.is_relative_to(ROOT/'evidence/local'): raise SystemExit('Reuse database must stay inside player-p1/evidence/local')
    selected_media = playback_uri or (str(folder/'deliberately-missing.mp4') if args.scenario == 'missing' else media)
    context=json.loads(os.environ['LUMORA_P1_CONTEXT_JSON']) if playback_uri else {'work_id':101,'work_kind':'movie','media_file_id':202,'episode_id':None}
    request = {'schemaVersion':1,'request_id':str(uuid.uuid4()),'context':context,'location':{'uri':selected_media if playback_uri else Path(selected_media).as_uri(),'type':'webdav' if playback_uri else 'local_file'},'startPolicy':'from-start'}
    (folder/'request.json').write_text(json.dumps(request),encoding='utf-8')
    env = {**os.environ, 'LUMORA_P1_MEDIA':selected_media, 'LUMORA_P1_HELPER':str(ROOT/'host/tauri-window/mpv_event_helper.py'),
      'LUMORA_P1_PYTHON':sys.executable, 'LUMORA_P1_BRIDGE_HOST':str(ROOT/'host/tauri-window/bridge-host.mjs'),
      'LUMORA_P1_BRIDGE_DB':str(db), 'LUMORA_P1_BRIDGE_EVENTS':str(folder/'events.ndjson'),
      'LUMORA_P1_BRIDGE_RESULT':str(folder/'bridge-result.json'), 'LUMORA_P1_BRIDGE_REQUEST':str(folder/'request.json'),
      'LUMORA_P1_QUERY_WORKER':str(ROOT/'host/tauri-window/ipc-query.mjs'), 'LUMORA_P1_FRONTEND_RESULT':str(folder/'frontend-result.json'),
      'LUMORA_P1_OPEN_RESULT':str(folder/'open-result.json'), 'LUMORA_LIBMPV_DLL':str(ROOT.parent/'player-p0/deps/mpv-dev/libmpv-2.dll'),
      'LUMORA_P1_TAURI_RESULT':str(folder/'engine-result.json'), 'LUMORA_P1_SETUP_LOG':str(folder/'setup.log'),
      'LUMORA_P1_WEBVIEW_DATA':str(folder/'webview'), 'LUMORA_P1_AUTO_EXIT_SECONDS':'45' if playback_uri else '18',
      'LUMORA_P1_WINDOW_SECONDS':'35' if playback_uri else '22' if args.scenario=='capabilities' else '8', 'LUMORA_P1_SCENARIO':args.scenario, 'PYTHONIOENCODING':'utf-8'}
    if args.scenario=='capabilities': env['LUMORA_P1_AUTO_EXIT_SECONDS']='32'
    # The controller reads only this path to inject faults after real playback.
    if os.environ.get('LUMORA_P1_RUN_POINTER'): Path(os.environ['LUMORA_P1_RUN_POINTER']).write_text(str(folder),encoding='utf-8')
    with (folder/'stdout.log').open('wb') as out, (folder/'stderr.log').open('wb') as err:
        process = subprocess.Popen([str(ROOT/'out/tauri-target/debug/lumora-player-p1-tauri.exe')],env=env,cwd=ROOT,stdout=out,stderr=err)
        timed_out = False
        try: exit_code = process.wait(timeout=55 if playback_uri else 35)
        except subprocess.TimeoutExpired: timed_out = True; process.kill(); exit_code = process.wait()
    # Reopen the SQLite in another process, then replay saved events twice.
    verify = subprocess.run(['node',str(ROOT/'probes/verify-bridge-replay.mjs'),str(db),str(folder/'events.ndjson')],capture_output=True,timeout=15)
    try: replay = json.loads(verify.stdout)
    except ValueError: replay = {'status':'FAIL','reason':'verification_process_failed'}
    bridge = json.loads((folder/'bridge-result.json').read_text(encoding='utf-8')) if (folder/'bridge-result.json').is_file() else None
    engine = json.loads((folder/'engine-result.json').read_text(encoding='utf-8')) if (folder/'engine-result.json').is_file() else None
    frontend = json.loads((folder/'frontend-result.json').read_text(encoding='utf-8')) if (folder/'frontend-result.json').is_file() else None
    opened = json.loads((folder/'open-result.json').read_text(encoding='utf-8')) if (folder/'open-result.json').is_file() else None
    events = [json.loads(s) for s in (folder/'events.ndjson').read_text(encoding='utf-8').splitlines()] if (folder/'events.ndjson').is_file() else []
    expected = {'normal':'stopped','capabilities':'stopped','eof':'ended','missing':'error','crash':'error','remote':'stopped','remote-disconnect':'error','remote-permission':'error','remote-missing':'error'}[args.scenario]
    setup_log = (folder/'setup.log').read_text(encoding='utf-8') if (folder/'setup.log').is_file() else ''
    child_exits = [line for line in setup_log.splitlines() if 'child pid=' in line and 'wait=' in line]
    session_history=[]
    if db.is_file() and bridge:
        with sqlite3.connect(db.as_uri()+'?mode=ro',uri=True) as conn:
            session_history=conn.execute('SELECT work_id,media_file_id,played_at FROM p1_watch_history WHERE session_id=?',(bridge['session_id'],)).fetchall()
    starts=[e for e in events if e['type']=='started']
    expected_history=[(context['work_id'],context['media_file_id'],e['payload']['played_at']) for e in starts]
    checks = {
      'ordinary_exit':exit_code==0 and not timed_out,
      'frontend_ipc':bool(frontend and frontend['status']=='PASS'),
      'request_session_correlation':bool(frontend and opened and bridge and opened['request_id']==frontend.get('open_request_id') and opened['session_id']==bridge['session_id']==frontend.get('response',{}).get('session_id')),
      'terminal':bool(bridge and bridge['state']==expected and not bridge['failed']),
      'independent_replay':replay.get('status')=='PASS',
      'engine':bool(engine and (engine.get('pass') if args.scenario in ('normal','capabilities','eof','remote') else engine.get('end_file',{}).get('reason')==4 or engine.get('stream_truncated'))) if args.scenario!='crash' else bool(bridge and any(e['payload'].get('code')=='ENGINE_DISCONNECTED' for e in events)),
      'history':len([e for e in events if e['type']=='started']) == (0 if args.scenario in ('missing','remote-missing') else 1),
      'sequence':bool(events) and [e['sequence'] for e in events]==list(range(1,len(events)+1)),
      'context_and_sqlite':bool(events) and all(e['context']==context for e in events) and session_history==expected_history,
      'terminal_boundary':bool(events) and events[-1]['type']==expected and len([e for e in events if e['type'] in ('ended','stopped','error')])==1,
      'child_exit':len(child_exits)==2 and all('forced=false' in line for line in child_exits),
    }
    result = {'schemaVersion':1,'scenario':args.scenario,'evidence_directory':str(folder),'database_path':str(db),'pid':process.pid,'harness_exit_code':exit_code,'exit_code_hex':hex(exit_code & 0xffffffff),'timed_out':timed_out,'checks':checks,'frontend':frontend,'opened':opened,
      'bridge':bridge,'engine':engine,'replay':replay,'event_types':[e['type'] for e in events],
      'expected_terminal':expected,'status':'PASS' if all(checks.values()) else 'FAIL'}
    (folder/'run-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'scenario':args.scenario,'status':result['status'],'evidence_directory':str(folder),'event_types':result['event_types'],'harness_exit_code':exit_code},ensure_ascii=False,indent=2))
    return 0 if result['status']=='PASS' else 2
if __name__=='__main__': sys.exit(main())
