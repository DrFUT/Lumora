"""libmpv actor: bounded JSON pipe, fixed actions, one native target per process."""
import argparse, ctypes, json, os, queue, sys, threading, time
from pathlib import Path
from ctypes import wintypes
from mpv_event_helper import Event, EndFile, LogMessage
from track_selection import command_for_track

def emit(kind, **values):
    print(json.dumps({'type':kind,**values},ensure_ascii=False),flush=True)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--parent-hwnd',type=int,required=True);parser.add_argument('--host-hwnd',type=int,required=True);parser.add_argument('--media',required=True);args=parser.parse_args()
    out={'schemaVersion':1,'video_target_hwnd':args.parent_hwnd,'host_hwnd':args.host_hwnd,'decoder_logs':[],'commands':[],'runtime_samples':[],'events':[],'destroyed':False}
    target=Path(os.environ['LUMORA_P1_TAURI_RESULT']);ctx=None;lib=None;last={};terminal=False;loaded=False
    inbox=queue.Queue(maxsize=64)
    def read_commands():
        try:
            for line in sys.stdin:
                if len(line)>65536:continue
                try: value=json.loads(line)
                except ValueError:continue
                try:inbox.put(value,timeout=1)
                except queue.Full:break
        finally:inbox.put({'action':'shutdown'},timeout=2)
    try:
        user32=ctypes.WinDLL('user32',use_last_error=True);user32.IsWindow.argtypes=[wintypes.HWND];user32.IsWindow.restype=wintypes.BOOL
        # Match the per-monitor aware native host before libmpv creates its child.
        user32.SetProcessDpiAwarenessContext.argtypes=[ctypes.c_void_p]
        user32.SetProcessDpiAwarenessContext.restype=wintypes.BOOL
        out['per_monitor_v2']=bool(user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)))
        if not user32.IsWindow(args.parent_hwnd):raise RuntimeError('VIDEO_TARGET_INVALID')
        lib=ctypes.WinDLL(os.environ['LUMORA_LIBMPV_DLL']);lib.mpv_create.restype=ctypes.c_void_p
        for name,params,result in [
            ('mpv_set_option_string',[ctypes.c_void_p,ctypes.c_char_p,ctypes.c_char_p],ctypes.c_int),
            ('mpv_initialize',[ctypes.c_void_p],ctypes.c_int),
            ('mpv_command',[ctypes.c_void_p,ctypes.POINTER(ctypes.c_char_p)],ctypes.c_int),
            ('mpv_get_property_string',[ctypes.c_void_p,ctypes.c_char_p],ctypes.c_void_p),
            ('mpv_free',[ctypes.c_void_p],None),
            ('mpv_request_log_messages',[ctypes.c_void_p,ctypes.c_char_p],ctypes.c_int),
            ('mpv_wait_event',[ctypes.c_void_p,ctypes.c_double],ctypes.POINTER(Event)),
            ('mpv_terminate_destroy',[ctypes.c_void_p],None)]:
            fn=getattr(lib,name);fn.argtypes=params;fn.restype=result
        ctx=lib.mpv_create()
        if not ctx:raise RuntimeError('ENGINE_CREATE_FAILED')
        lib.mpv_request_log_messages(ctx,b'v')
        options=[('vo','gpu'),('gpu-api','d3d11'),('hwdec',os.environ.get('LUMORA_P1_HWDEC','auto-safe')),('wid',str(args.parent_hwnd)),('input-default-bindings','no'),('input-vo-keyboard','no'),('audio-client-name','lumora-p1-interactive'),('network-timeout','5'),('demuxer-readahead-secs','1'),('demuxer-max-bytes','4MiB')]
        for key,value in options:
            code=lib.mpv_set_option_string(ctx,key.encode(),value.encode());out['commands'].append({'action':'option','name':key,'code':code})
            if code<0:raise RuntimeError('ENGINE_OPTION_FAILED')
        if lib.mpv_initialize(ctx)<0:raise RuntimeError('ENGINE_INIT_FAILED')
        def command(*parts):
            argv=(ctypes.c_char_p*(len(parts)+1))(*[str(p).encode('utf8') for p in parts],None)
            return int(lib.mpv_command(ctx,argv))
        def prop(key):
            value=lib.mpv_get_property_string(ctx,key.encode())
            if not value:return None
            try:return ctypes.string_at(value).decode('utf8',errors='replace')
            finally:lib.mpv_free(value)
        def number(key):
            try:return float(prop(key))
            except (ValueError,TypeError):return None
        def snapshot():
            values={'pause':prop('pause')=='yes','position_sec':number('time-pos'),'duration_sec':number('duration'),'volume':number('volume'),'hwdec_current':prop('hwdec-current'),'current_vo':prop('current-vo'),'current_ao':prop('current-ao'),'aid':prop('aid'),'sid':prop('sid')}
            try:values['video_params']=json.loads(prop('video-params') or '{}')
            except ValueError:values['video_params']={}
            try:values['tracks']=[{k:t.get(k) for k in ['id','type','lang','title','selected','codec']} for t in json.loads(prop('track-list') or '[]')]
            except ValueError:values['tracks']=[]
            for key in ['position_sec','duration_sec','volume']:
                if values[key] is None:values[key]=last.get(key)
            last.update(values);return values
        threading.Thread(target=read_commands,daemon=True).start()
        emit('ready');last_progress=0;last_sample=0;last_pause=None;running=True
        while running and user32.IsWindow(args.parent_hwnd):
            ev=lib.mpv_wait_event(ctx,0.02).contents
            if ev.event_id==2 and ev.data:
                msg=ctypes.cast(ev.data,ctypes.POINTER(LogMessage)).contents;text=(msg.text or b'').decode(errors='replace').strip()
                if any(t in text.lower() for t in ['using hardware decoding','device name:','d3d11 swapchain','swapchain color space']):out['decoder_logs'].append(text);out['decoder_logs']=out['decoder_logs'][-64:]
            if ev.event_id==8:loaded=True;out['file_loaded']=True
            if ev.event_id==21 and not terminal:
                paused=prop('pause')=='yes';emit('paused' if paused else 'playing');last_pause=paused
            if ev.event_id==7 and ev.data and not terminal:
                end=ctypes.cast(ev.data,ctypes.POINTER(EndFile)).contents;out['end_file']={'reason':end.reason,'error':end.error}
                duration=last.get('duration_sec') or 0;position=last.get('position_sec') or 0
                truncated=args.media.startswith('http') and end.reason==0 and duration>0 and position<duration-10
                kind='error' if end.reason==4 or truncated else 'ended' if end.reason==0 else 'stopped'
                emit(kind);out['events'].append(kind);terminal=True
            now=time.monotonic()
            if loaded and not terminal:
                state=snapshot()
                if last_pause is not None and state['pause']!=last_pause:
                    emit('paused' if state['pause'] else 'playing');last_pause=state['pause']
                if now-last_progress>0.3 and state['position_sec'] is not None:
                    emit('progress',position_sec=state['position_sec'],duration_sec=state['duration_sec']);last_progress=now
                if now-last_sample>1:out['runtime_samples'].append(state);out['runtime_samples']=out['runtime_samples'][-120:];last_sample=now
            for _ in range(16):
                try:message=inbox.get_nowait()
                except queue.Empty:break
                action=message.get('action');arguments=message.get('args') or {};request_id=message.get('request_id')
                code=-1
                if action=='shutdown':running=False;break
                if action=='open':
                    terminal=False;loaded=False;code=command('loadfile',args.media)
                elif action=='play':code=command('set','pause','no')
                elif action=='pause':code=command('set','pause','yes')
                elif action=='stop':code=command('stop');emit('stopped');terminal=True
                elif action=='seek':
                    pos=arguments.get('position_sec');duration=number('duration')
                    if isinstance(pos,(int,float)) and pos>=0 and (duration is None or pos<=duration):code=command('seek',str(pos),'absolute+exact')
                elif action=='setVolume':
                    volume=arguments.get('volume')
                    if isinstance(volume,(int,float)) and 0<=volume<=100:code=command('set','volume',str(volume))
                elif action=='selectTrack':
                    try:
                        parts=command_for_track(json.loads(prop('track-list') or '[]'),arguments.get('track_id'),arguments.get('track_type'))
                        code=command(*parts)
                    except (TypeError,ValueError,json.JSONDecodeError):
                        code=-1
                elif action in ['queryState','queryTracks','queryCapabilities']:code=0
                state=snapshot()
                if not terminal and loaded and state['pause']!=last_pause:
                    emit('paused' if state['pause'] else 'playing');last_pause=state['pause']
                out['commands'].append({'action':action,'request_id':request_id,'code':code,'snapshot':state})
                out['commands']=out['commands'][-256:]
                emit('commandResult',request_id=request_id,ok=code>=0,code='OK' if code>=0 else 'ENGINE_COMMAND_FAILED',snapshot=state)
        if not terminal:command('stop');emit('stopped');out['events'].append('stopped')
        out['last_snapshot']=snapshot()
    except Exception as exc:
        out['error_code']=str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__;emit('error')
    finally:
        if ctx and lib:lib.mpv_terminate_destroy(ctx);out['destroyed']=True
        target.parent.mkdir(parents=True,exist_ok=True);serialized=json.dumps(out,ensure_ascii=False,indent=2)
        target.write_text(serialized,encoding='utf8')
        target.with_name(f'engine-result-{os.getpid()}.json').write_text(serialized,encoding='utf8')
    return 0 if not out.get('error_code') else 2
if __name__=='__main__':raise SystemExit(main())
