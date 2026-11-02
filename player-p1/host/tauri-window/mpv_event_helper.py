"""P1 libmpv engine helper. Stdout is a sanitized engine notification pipe."""
import argparse, ctypes, json, os, time
from ctypes import wintypes
from pathlib import Path

class Event(ctypes.Structure):
    _fields_ = [('event_id', ctypes.c_int), ('error', ctypes.c_int), ('reply_userdata', ctypes.c_uint64), ('data', ctypes.c_void_p)]
class EndFile(ctypes.Structure):
    _fields_ = [('reason', ctypes.c_int), ('error', ctypes.c_int)]
class LogMessage(ctypes.Structure):
    _fields_ = [('prefix',ctypes.c_char_p),('level',ctypes.c_char_p),('text',ctypes.c_char_p),('log_level',ctypes.c_int)]

def emit(kind, **values):
    print(json.dumps({'type': kind, **values}), flush=True)

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--parent-hwnd', type=int, required=True); parser.add_argument('--host-hwnd', type=int); parser.add_argument('--media', required=True); args = parser.parse_args()
    host_hwnd=args.host_hwnd or args.parent_hwnd
    result_path = Path(os.environ['LUMORA_P1_TAURI_RESULT'])
    out = {'file_loaded': False, 'playback_restart': False, 'commands': [], 'controls': {}, 'window': {}, 'events': [], 'runtime_samples': [], 'decoder_logs': [], 'pass': False}
    ctx = None; lib = None; terminal = False
    user32 = ctypes.WinDLL('user32', use_last_error=True)
    user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
    user32.IsWindow.argtypes = [wintypes.HWND]; user32.IsWindow.restype = wintypes.BOOL
    user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    try:
        dll = Path(os.environ.get('LUMORA_LIBMPV_DLL', Path(__file__).resolve().parents[3]/'player-p0/deps/mpv-dev/libmpv-2.dll'))
        lib = ctypes.WinDLL(str(dll)); lib.mpv_create.restype = ctypes.c_void_p
        lib.mpv_set_option_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_option_string.restype = ctypes.c_int
        lib.mpv_initialize.argtypes = [ctypes.c_void_p]; lib.mpv_initialize.restype = ctypes.c_int
        lib.mpv_command.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]; lib.mpv_command.restype = ctypes.c_int
        lib.mpv_get_property_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p]; lib.mpv_get_property_string.restype = ctypes.c_void_p
        lib.mpv_free.argtypes = [ctypes.c_void_p]
        lib.mpv_request_log_messages.argtypes = [ctypes.c_void_p,ctypes.c_char_p]; lib.mpv_request_log_messages.restype = ctypes.c_int
        lib.mpv_wait_event.argtypes = [ctypes.c_void_p, ctypes.c_double]; lib.mpv_wait_event.restype = ctypes.POINTER(Event)
        lib.mpv_terminate_destroy.argtypes = [ctypes.c_void_p]
        ctx = lib.mpv_create()
        if not ctx: raise RuntimeError('CREATE_FAILED')
        lib.mpv_request_log_messages(ctx,b'v')
        def command(*parts):
            argv = (ctypes.c_char_p * (len(parts)+1))(*[p.encode('utf-8') for p in parts], None)
            return int(lib.mpv_command(ctx, argv))
        def prop(name):
            value = lib.mpv_get_property_string(ctx, name.encode())
            if not value: return None
            try: return ctypes.string_at(value).decode('utf-8', errors='replace')
            finally: lib.mpv_free(value)
        if not user32.IsWindow(args.parent_hwnd): raise RuntimeError('INVALID_WINDOW')
        scenario = os.environ.get('LUMORA_P1_SCENARIO','normal')
        remote = scenario.startswith('remote')
        options = [('vo','gpu'),('gpu-api','d3d11'),('hwdec','auto-safe'),('wid',str(args.parent_hwnd)),('audio-client-name','lumora-p1-tauri')]
        if remote:
            options += [('network-timeout','5'),('demuxer-readahead-secs','1'),('demuxer-max-bytes','4MiB'),('demuxer-max-back-bytes','0')]
            out['remote_seeks'] = []
        for key,value in options:
            code = int(lib.mpv_set_option_string(ctx,key.encode(),value.encode())); out['commands'].append({'name': key, 'code': code})
            if code < 0: raise RuntimeError('OPTION_FAILED')
        init = int(lib.mpv_initialize(ctx)); out['commands'].append({'name': 'initialize', 'code': init})
        if init < 0: raise RuntimeError('INIT_FAILED')
        load = command('loadfile',args.media); out['commands'].append({'name': 'loadfile', 'code': load})
        if load < 0: raise RuntimeError('LOAD_FAILED')
        start = time.monotonic(); deadline = start + float(os.environ.get('LUMORA_P1_WINDOW_SECONDS','8'))
        scripted = False; stage = 0; stage_time = start; last_progress = 0; last_sample = 0; observed_state = None
        remote_ready = None; pending_seek = None
        track_plan = []; track_pending = None; track_last = 0
        while time.monotonic() < deadline:
            event = lib.mpv_wait_event(ctx,0.05).contents
            if event.event_id:
                out['events'].append({'id': event.event_id, 'error': event.error})
            if event.event_id == 2 and event.data:
                msg = ctypes.cast(event.data,ctypes.POINTER(LogMessage)).contents
                text = (msg.text or b'').decode(errors='replace').strip()
                if any(term in text.lower() for term in ['using hardware decoding','using adapter','adapter description','d3d11va','device name']):
                    out['decoder_logs'].append({'prefix':(msg.prefix or b'').decode(errors='replace'),'level':(msg.level or b'').decode(errors='replace'),'text':text})
            if event.event_id == 8: out['file_loaded'] = True
            if event.event_id == 21:
                out['playback_restart'] = True
                if remote and pending_seek is not None: pending_seek['playback_restart'] = True
                paused = prop('pause') == 'yes'
                emit('paused' if paused else 'playing'); observed_state = paused
                if not scripted:
                    scripted = True; stage_time = time.monotonic()
                    if scenario=='capabilities':
                        tracks=json.loads(prop('track-list') or '[]'); out['initial_tracks']=tracks; out['track_switches']=[]
                        for kind,key in [('audio','aid'),('sub','sid')]:
                            candidates=[t for t in tracks if t['type']==kind]
                            if len(candidates)>=2:
                                current=next((t for t in candidates if t.get('selected')),candidates[0])
                                alternate=next(t for t in candidates if t['id']!=current['id'])
                                track_plan += [(key,str(t['id'])) for t in [alternate,current]]
                    if scenario == 'eof':
                        duration = float(prop('duration') or 0); out['eof_seek'] = command('seek',str(max(0,duration-1)),'absolute+exact')
                    else:
                        out['controls']['pause'] = command('set','pause','yes')
                        out['controls']['pause_state'] = prop('pause'); stage = 1
            if event.event_id == 7 and event.data:
                end = ctypes.cast(event.data,ctypes.POINTER(EndFile)).contents
                out['end_file'] = {'reason': end.reason, 'error': end.error}
                # A network EOF far before the known duration is not a completed movie.
                last_pos = float(out['runtime_samples'][-1].get('time-pos') or 0) if out['runtime_samples'] else 0
                known_duration = float(out.get('remote_duration') or 0)
                out['stream_truncated'] = bool(remote and end.reason == 0 and known_duration > 0 and last_pos < known_duration-10)
                emit('error' if out['stream_truncated'] or end.reason == 4 else 'ended' if end.reason == 0 else 'stopped')
                terminal = True; break
            if not user32.IsWindow(args.parent_hwnd):
                command('stop'); emit('stopped'); terminal = True; break
            now = time.monotonic()
            if scripted:
                paused = prop('pause') == 'yes'
                if paused != observed_state: emit('paused' if paused else 'playing'); observed_state = paused
                position = prop('time-pos'); duration = prop('duration')
                if position is not None and now-last_progress > 0.5:
                    emit('progress', position_sec=float(position), duration_sec=float(duration) if duration else None); last_progress = now
                if position is not None and now-last_sample > 1:
                    out['runtime_samples'].append({'elapsed_sec':now-start, **{key:prop(key) for key in ['time-pos','pause','hwdec-current','video-format','video-params','video-dec-params','video-frame-info','frame-drop-count','decoder-frame-drop-count','current-ao','audio-params','audio-out-params','aid','sid']}})
                    last_sample = now
                if stage == 1 and now-stage_time > 0.4:
                    out['controls']['seek'] = command('seek','600' if scenario=='capabilities' else '10','absolute+exact')
                    out['controls']['volume'] = command('set','volume','35'); out['controls']['volume_state'] = prop('volume')
                    out['controls']['resume'] = command('set','pause','no')
                    out['window']['resize_code'] = int(user32.SetWindowPos(host_hwnd,0,0,0,1024,576,0x0002|0x0004|0x0010))
                    out['controls']['fullscreen_on'] = command('set','fullscreen','yes'); stage = 2; stage_time = now
                elif stage == 2 and now-stage_time > 0.4:
                    out['controls']['fullscreen_off'] = command('set','fullscreen','no'); stage = 3
                    if remote: remote_ready = now
                if remote and remote_ready is not None:
                    if duration and float(duration) > 0: out['remote_duration'] = float(duration)
                    if pending_seek is not None and position is not None:
                        actual = float(position)
                        if pending_seek.get('playback_restart') and abs(actual-pending_seek['target_sec']) < 3:
                            pending_seek.setdefault('first_position_sec',actual)
                            if actual > pending_seek['first_position_sec']+0.5:
                                pending_seek['verified'] = True; pending_seek['actual_sec'] = actual
                                pending_seek['elapsed_ms'] = (now-pending_seek['issued_monotonic'])*1000
                                pending_seek = None
                    index = len(out['remote_seeks'])
                    if index < 3 and pending_seek is None and now-remote_ready > 2+index*7:
                        fraction = [0.13,0.51,0.89][index]
                        target = out['remote_duration']*fraction
                        pending_seek = {'fraction':fraction,'target_sec':target,'issued_monotonic':now,'code':command('seek',str(target),'absolute+exact'),'verified':False,'playback_restart':False}
                        out['remote_seeks'].append(pending_seek)
                if scenario == 'crash' and now-start > 3: os._exit(91)
                if scenario=='capabilities' and stage==3:
                    if track_pending and now-track_last>1:
                        track_pending['selected_after']=prop(track_pending['property'])
                        track_pending['position_after']=prop('time-pos')
                        track_pending['audio_output']=prop('audio-out-params')
                        track_pending['observed_selection']=track_pending['code']>=0 and track_pending['selected_before']!=track_pending['target_id'] and track_pending['selected_after']==track_pending['target_id'] and float(track_pending['position_after'] or 0)>float(track_pending['position_before'] or 0)
                        track_pending=None
                    if track_plan and not track_pending and now-track_last>3:
                        key,target=track_plan.pop(0)
                        track_pending={'property':key,'target_id':target,'selected_before':prop(key),'position_before':prop('time-pos'),'code':command('set',key,target),'elapsed_sec':now-start}
                        out['track_switches'].append(track_pending);track_last=now
        out['properties'] = {key: prop(key) for key in ['mpv-version','ffmpeg-version','mpv-configuration','hwdec-current','audio-out-params','current-ao','video-params','track-list']}
        # Actual loaded module snapshot, distinct from static PE imports.
        kernel32=ctypes.WinDLL('kernel32',use_last_error=True)
        kernel32.GetCurrentProcess.restype=wintypes.HANDLE
        kernel32.K32EnumProcessModules.argtypes=[wintypes.HANDLE,ctypes.POINTER(wintypes.HMODULE),wintypes.DWORD,ctypes.POINTER(wintypes.DWORD)]
        kernel32.K32GetModuleFileNameExW.argtypes=[wintypes.HANDLE,wintypes.HMODULE,wintypes.LPWSTR,wintypes.DWORD]
        modules=(wintypes.HMODULE*1024)();needed=wintypes.DWORD();handle=kernel32.GetCurrentProcess()
        if kernel32.K32EnumProcessModules(handle,modules,ctypes.sizeof(modules),ctypes.byref(needed)):
            out['loaded_modules']=[]
            for index in range(min(needed.value//ctypes.sizeof(wintypes.HMODULE),len(modules))):
                buf=ctypes.create_unicode_buffer(32768)
                if kernel32.K32GetModuleFileNameExW(handle,modules[index],buf,len(buf)): out['loaded_modules'].append(buf.value)
        if not terminal:
            command('stop'); emit('stopped'); terminal = True
        out['controls']['pass'] = all(out['controls'].get(key,-1)>=0 for key in ['pause','seek','volume','resume','fullscreen_on','fullscreen_off'])
        if remote:
            out['remote_video_params'] = out['properties'].get('video-params')
            try: dimensions = json.loads(out['remote_video_params'] or '{}')
            except ValueError: dimensions = {}
            out['four_k_observed'] = dimensions.get('w',0) >= 3840
            out['pass'] = out['file_loaded'] and out['controls']['pass'] and out['four_k_observed'] and len(out['remote_seeks']) == 3 and all(s['verified'] for s in out['remote_seeks']) and not out.get('stream_truncated')
        else:
            out['pass'] = out['file_loaded'] and out['playback_restart'] and (out['controls']['pass'] if scenario in ('normal','capabilities') else out.get('end_file',{}).get('reason') == 0)
            if scenario=='capabilities': out['track_control_observed']=bool(out.get('track_switches')) and all(s.get('observed_selection') for s in out.get('track_switches',[]))
    except Exception as exc:
        out['error_code'] = str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__
        if not terminal: emit('error'); terminal = True
    finally:
        if ctx and lib: lib.mpv_terminate_destroy(ctx); out['destroyed'] = True
        result_path.parent.mkdir(parents=True,exist_ok=True)
        result_path.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
        import sys
        sys.stdout.flush(); sys.stdout.close()
        # Allow actual frontend IPC verification to finish even on a fast
        # media-open error. This is a bounded harness handshake, not a retry.
        frontend = Path(os.environ.get('LUMORA_P1_FRONTEND_RESULT', str(result_path)+'.frontend'))
        until = time.monotonic()+6
        while not frontend.is_file() and time.monotonic()<until: time.sleep(0.1)
        time.sleep(0.4)
        out['window']['close_request_code'] = int(user32.PostMessageW(host_hwnd,0x0010,0,0))
        result_path.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    return 0 if out['pass'] else 2

if __name__=='__main__': raise SystemExit(main())
