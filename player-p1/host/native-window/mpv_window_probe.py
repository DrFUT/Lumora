"""Windows-only P1 native HWND + libmpv wid probe.

This is intentionally separate from Tauri. A PASS here proves native window
embedding only; it does not prove Tauri integration.
"""
import ctypes, json, os, sys, time
from ctypes import wintypes
from pathlib import Path

if os.name != 'nt': raise SystemExit('P1 native window probe requires Windows')
ROOT = Path(__file__).resolve().parents[3]
DLL = Path(os.environ.get('LUMORA_LIBMPV_DLL', ROOT/'player-p0/deps/mpv-dev/libmpv-2.dll'))
MEDIA = os.environ.get('LUMORA_P1_MEDIA')
if not MEDIA or not Path(MEDIA).is_file(): raise SystemExit('LUMORA_P1_MEDIA must be an existing local video')
DURATION = float(os.environ.get('LUMORA_P1_WINDOW_SECONDS', '8'))

user32 = ctypes.WinDLL('user32', use_last_error=True)
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]; kernel32.GetModuleHandleW.restype = wintypes.HINSTANCE
LRESULT = wintypes.LPARAM
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
WM_CLOSE, WM_DESTROY, WM_TIMER, WM_SIZE = 0x0010, 0x0002, 0x0113, 0x0005
WM_QUIT = 0x0012; WS_OVERLAPPEDWINDOW = 0x00CF0000; SW_SHOW = 5

class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [('cbSize', wintypes.UINT), ('style', wintypes.UINT), ('lpfnWndProc', WNDPROC), ('cbClsExtra', ctypes.c_int), ('cbWndExtra', ctypes.c_int), ('hInstance', wintypes.HINSTANCE), ('hIcon', wintypes.HANDLE), ('hCursor', wintypes.HANDLE), ('hbrBackground', wintypes.HANDLE), ('lpszMenuName', wintypes.LPCWSTR), ('lpszClassName', wintypes.LPCWSTR), ('hIconSm', wintypes.HANDLE)]
class MSG(ctypes.Structure):
    _fields_ = [('hwnd', wintypes.HWND), ('message', wintypes.UINT), ('wParam', wintypes.WPARAM), ('lParam', wintypes.LPARAM), ('time', wintypes.DWORD), ('pt_x', ctypes.c_long), ('pt_y', ctypes.c_long)]
class Event(ctypes.Structure):
    _fields_ = [('event_id', ctypes.c_int), ('error', ctypes.c_int), ('reply_userdata', ctypes.c_uint64), ('data', ctypes.c_void_p)]
class EndFile(ctypes.Structure):
    _fields_ = [('reason', ctypes.c_int), ('error', ctypes.c_int), ('playlist_entry_id', ctypes.c_int64), ('playlist_insert_id', ctypes.c_int64), ('playlist_insert_num_entries', ctypes.c_int)]

user32.RegisterClassExW.argtypes = [ctypes.POINTER(WNDCLASSEXW)]; user32.RegisterClassExW.restype = wintypes.ATOM
user32.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID]; user32.CreateWindowExW.restype = wintypes.HWND
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]; user32.UpdateWindow.argtypes = [wintypes.HWND]
user32.DestroyWindow.argtypes = [wintypes.HWND]; user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.SetTimer.argtypes = [wintypes.HWND, ctypes.c_void_p, wintypes.UINT, wintypes.LPVOID]
user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]; user32.DefWindowProcW.restype = LRESULT

def main():
    lib = ctypes.WinDLL(str(DLL))
    lib.mpv_create.restype = ctypes.c_void_p; lib.mpv_client_api_version.restype = ctypes.c_uint64
    lib.mpv_set_option_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_option_string.restype = ctypes.c_int
    lib.mpv_initialize.argtypes = [ctypes.c_void_p]; lib.mpv_initialize.restype = ctypes.c_int
    lib.mpv_command.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]; lib.mpv_command.restype = ctypes.c_int
    lib.mpv_wait_event.argtypes = [ctypes.c_void_p, ctypes.c_double]; lib.mpv_wait_event.restype = ctypes.POINTER(Event)
    lib.mpv_terminate_destroy.argtypes = [ctypes.c_void_p]
    events = []; result = {'dll': str(DLL), 'media': str(Path(MEDIA)), 'window': {'created': False, 'closed': False}, 'api_version': int(lib.mpv_client_api_version()), 'file_loaded': False, 'commands': []}
    class_name = f'LumoraP1Mpv{os.getpid()}'
    hinstance = kernel32.GetModuleHandleW(None)
    @WNDPROC
    def wndproc(hwnd, msg, wparam, lparam):
        if msg == WM_TIMER:
            user32.PostMessageW(hwnd, WM_CLOSE, 0, 0); return 0
        if msg == WM_CLOSE:
            user32.DestroyWindow(hwnd); return 0
        if msg == WM_DESTROY:
            result['window']['closed'] = True; user32.PostQuitMessage(0); return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)
    cls = WNDCLASSEXW(ctypes.sizeof(WNDCLASSEXW), 0, wndproc, 0, 0, hinstance, None, None, None, None, class_name, None)
    if not user32.RegisterClassExW(ctypes.byref(cls)): raise ctypes.WinError(ctypes.get_last_error())
    hwnd = user32.CreateWindowExW(0, class_name, 'Lumora Player P1 Native libmpv', WS_OVERLAPPEDWINDOW, 80, 80, 1280, 720, None, None, hinstance, None)
    if not hwnd: raise ctypes.WinError(ctypes.get_last_error())
    result['window'].update({'created': True, 'hwnd': int(hwnd), 'width': 1280, 'height': 720})
    user32.ShowWindow(hwnd, SW_SHOW); user32.UpdateWindow(hwnd); user32.SetTimer(hwnd, 1, max(1000, int(DURATION*1000)), None)
    ctx = lib.mpv_create()
    if not ctx: raise RuntimeError('mpv_create returned null')
    try:
        options = [(b'vo', b'gpu'), (b'gpu-api', b'd3d11'), (b'hwdec', b'auto-safe'), (b'wid', str(int(hwnd)).encode()), (b'keep-open', b'no'), (b'audio-client-name', b'lumora-p1-native')]
        for key, value in options:
            code = lib.mpv_set_option_string(ctx, key, value); result['commands'].append({'op': 'option', 'name': key.decode(), 'code': code})
            if code < 0: raise RuntimeError(f'option {key!r} failed: {code}')
        code = lib.mpv_initialize(ctx); result['commands'].append({'op': 'initialize', 'code': code})
        if code < 0: raise RuntimeError(f'mpv_initialize failed: {code}')
        argv = (ctypes.c_char_p * 3)(b'loadfile', os.fsencode(MEDIA), None)
        code = lib.mpv_command(ctx, argv); result['commands'].append({'op': 'loadfile', 'code': code})
        if code < 0: raise RuntimeError(f'loadfile failed: {code}')
        msg = MSG(); end = time.time() + DURATION + 3
        while time.time() < end and not result['window']['closed']:
            while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                if msg.message == WM_QUIT: result['window']['closed'] = True; break
                user32.TranslateMessage(ctypes.byref(msg)); user32.DispatchMessageW(ctypes.byref(msg))
            evp = lib.mpv_wait_event(ctx, 0.01)
            if evp:
                ev = evp.contents
                if ev.event_id != 0: events.append({'id': ev.event_id, 'error': ev.error})
                if ev.event_id == 8: result['file_loaded'] = True
                if ev.event_id == 7 and ev.data:
                    data = ctypes.cast(ev.data, ctypes.POINTER(EndFile)).contents; result['end_file'] = {'reason': data.reason, 'error': data.error}
        result['events'] = events
        result['pass'] = bool(result['window']['created'] and result['file_loaded'] and result['window']['closed'])
    finally:
        lib.mpv_terminate_destroy(ctx)
        try: user32.DestroyWindow(hwnd)
        except Exception: pass
    print(json.dumps(result, ensure_ascii=False, indent=2)); return 0 if result.get('pass') else 2

if __name__ == '__main__': raise SystemExit(main())
