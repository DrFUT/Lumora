"""P1 lab helper: attach libmpv's wid to a Tauri HWND supplied by the harness."""
import argparse, ctypes, json, os, time
from ctypes import wintypes
from pathlib import Path

class Event(ctypes.Structure):
    _fields_ = [('event_id', ctypes.c_int), ('error', ctypes.c_int), ('reply_userdata', ctypes.c_uint64), ('data', ctypes.c_void_p)]

user32 = ctypes.WinDLL('user32', use_last_error=True)
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.SetWindowPos.restype = wintypes.BOOL
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.PostMessageW.restype = wintypes.BOOL
SWP_NOMOVE = 0x0002; SWP_NOZORDER = 0x0004; SWP_NOACTIVATE = 0x0010
WM_CLOSE = 0x0010

def command(lib, ctx, *args):
    argv = (ctypes.c_char_p * (len(args) + 1))(*(os.fsencode(a) if isinstance(a, str) else a for a in (*args, None)))
    return lib.mpv_command(ctx, argv)

def set_property(lib, ctx, name, value):
    return command(lib, ctx, 'set', name, str(value))

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--parent-hwnd', type=int, required=True); parser.add_argument('--media', required=True); args = parser.parse_args()
    dll = Path(os.environ.get('LUMORA_LIBMPV_DLL', Path(__file__).resolve().parents[3]/'player-p0/deps/mpv-dev/libmpv-2.dll'))
    lib = ctypes.WinDLL(str(dll)); lib.mpv_create.restype = ctypes.c_void_p; lib.mpv_client_api_version.restype = ctypes.c_uint64
    lib.mpv_set_option_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_option_string.restype = ctypes.c_int
    lib.mpv_initialize.argtypes = [ctypes.c_void_p]; lib.mpv_initialize.restype = ctypes.c_int
    lib.mpv_command.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]; lib.mpv_command.restype = ctypes.c_int
    lib.mpv_set_property_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_property_string.restype = ctypes.c_int
    lib.mpv_get_property_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p]; lib.mpv_get_property_string.restype = ctypes.c_char_p
    lib.mpv_wait_event.argtypes = [ctypes.c_void_p, ctypes.c_double]; lib.mpv_wait_event.restype = ctypes.POINTER(Event)
    lib.mpv_terminate_destroy.argtypes = [ctypes.c_void_p]
    out = {'hwnd': args.parent_hwnd, 'media': args.media, 'api_version': int(lib.mpv_client_api_version()), 'file_loaded': False, 'commands': [], 'controls': {}, 'window': {}}
    ctx = lib.mpv_create()
    if not ctx: raise RuntimeError('mpv_create returned null')
    try:
        for key, value in ((b'vo',b'gpu'),(b'gpu-api',b'd3d11'),(b'hwdec',b'auto-safe'),(b'wid',str(args.parent_hwnd).encode()),(b'audio-client-name',b'lumora-p1-tauri')):
            out['commands'].append({'name': key.decode(), 'code': lib.mpv_set_option_string(ctx,key,value)})
        out['commands'].append({'name':'initialize','code':lib.mpv_initialize(ctx)})
        out['commands'].append({'name':'loadfile','code':command(lib, ctx, 'loadfile', args.media)})
        deadline=time.time()+float(os.environ.get('LUMORA_P1_WINDOW_SECONDS','8'))
        scripted = False
        while time.time()<deadline:
            event=lib.mpv_wait_event(ctx,0.05)
            if event and event.contents.event_id==8:
                out['file_loaded']=True
                if not scripted:
                    scripted = True
                    # Exercise the same controls exposed by the P1 contract.
                    out['controls']['pause'] = set_property(lib, ctx, 'pause', 'yes')
                    out['controls']['pause_state'] = lib.mpv_get_property_string(ctx, b'pause').decode(errors='replace')
                    out['controls']['seek'] = command(lib, ctx, 'seek', '10', 'absolute')
                    out['controls']['volume'] = set_property(lib, ctx, 'volume', '35')
                    out['controls']['volume_state'] = lib.mpv_get_property_string(ctx, b'volume').decode(errors='replace')
                    out['window']['resize_to'] = {'width': 1024, 'height': 576}
                    out['window']['resize_code'] = int(user32.SetWindowPos(args.parent_hwnd, 0, 0, 0, 1024, 576, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE))
                    out['controls']['resume'] = set_property(lib, ctx, 'pause', 'no')
                    out['controls']['fullscreen_on'] = set_property(lib, ctx, 'fullscreen', 'yes')
                    time.sleep(0.2)
                    out['controls']['fullscreen_off'] = set_property(lib, ctx, 'fullscreen', 'no')
        out['controls']['all_nonnegative'] = all(v >= 0 for v in out['controls'].values() if isinstance(v, int))
        out['controls']['pass'] = all(out['controls'].get(k, -1) >= 0 for k in ('pause','seek','volume','resume','fullscreen_on','fullscreen_off')) and out['controls'].get('pause_state') == 'yes'
        out['pass']=out['file_loaded'] and out['controls']['pass'] and out['window'].get('resize_code') == 1 and all(x['code']>=0 for x in out['commands'])
    finally: lib.mpv_terminate_destroy(ctx)
    result_path = Path(os.environ.get('LUMORA_P1_TAURI_RESULT', 'tauri-window-result.json'))
    result_path.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    # Close the host window through its normal Win32 close path after the
    # evidence is durable. This exercises Tauri's ordinary window shutdown.
    out['window']['close_request_code'] = int(user32.PostMessageW(args.parent_hwnd, WM_CLOSE, 0, 0))
    result_path.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    return 0 if out.get('pass') else 2

if __name__=='__main__':
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except BaseException as exc:
        error_path = Path(os.environ.get('LUMORA_P1_TAURI_RESULT', 'tauri-window-result.json'))
        error_path.write_text(json.dumps({'pass': False, 'error': type(exc).__name__ + ': ' + str(exc)}, ensure_ascii=False, indent=2), encoding='utf-8')
        raise
