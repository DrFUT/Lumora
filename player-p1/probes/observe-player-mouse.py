"""Read-only mouse attribution evidence, scoped to the selected player window.
No keylogging, no input suppression, no events from other windows are retained.
"""
import argparse,ctypes,datetime,json,time
from ctypes import wintypes
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('--pid',type=int,required=True);parser.add_argument('--evidence',required=True);args=parser.parse_args()
folder=Path(args.evidence).resolve();allowed=Path(__file__).resolve().parents[1]/'evidence/local'
if not folder.is_relative_to(allowed):raise SystemExit('P1_EVIDENCE_REQUIRED')
u=ctypes.WinDLL('user32',use_last_error=True);k=ctypes.WinDLL('kernel32',use_last_error=True)
class Point(ctypes.Structure):_fields_=[('x',wintypes.LONG),('y',wintypes.LONG)]
class Mouse(ctypes.Structure):_fields_=[('pt',Point),('data',wintypes.DWORD),('flags',wintypes.DWORD),('time',wintypes.DWORD),('extra',ctypes.c_size_t)]
callback_type=ctypes.WINFUNCTYPE(ctypes.c_ssize_t,ctypes.c_int,wintypes.WPARAM,wintypes.LPARAM)
u.WindowFromPoint.argtypes=[Point];u.WindowFromPoint.restype=wintypes.HWND
u.GetAncestor.argtypes=[wintypes.HWND,wintypes.UINT];u.GetAncestor.restype=wintypes.HWND
u.GetWindowThreadProcessId.argtypes=[wintypes.HWND,ctypes.POINTER(wintypes.DWORD)]
u.CallNextHookEx.argtypes=[wintypes.HHOOK,ctypes.c_int,wintypes.WPARAM,wintypes.LPARAM];u.CallNextHookEx.restype=ctypes.c_ssize_t
u.SetWindowsHookExW.argtypes=[ctypes.c_int,callback_type,wintypes.HINSTANCE,wintypes.DWORD];u.SetWindowsHookExW.restype=wintypes.HHOOK
u.UnhookWindowsHookEx.argtypes=[wintypes.HHOOK]
k.GetModuleHandleW.argtypes=[wintypes.LPCWSTR];k.GetModuleHandleW.restype=wintypes.HMODULE
k.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD];k.OpenProcess.restype=wintypes.HANDLE
k.WaitForSingleObject.argtypes=[wintypes.HANDLE,wintypes.DWORD];k.CloseHandle.argtypes=[wintypes.HANDLE]
count=0;hook=None
def callback(code,message,data):
 global count
 if code>=0 and message in (0x201,0x202,0x204,0x205,0x207,0x208,0x20A):
  try:
   event=ctypes.cast(data,ctypes.POINTER(Mouse)).contents
   hit=u.WindowFromPoint(event.pt);root=u.GetAncestor(hit,2);pid=wintypes.DWORD();u.GetWindowThreadProcessId(root,ctypes.byref(pid))
   if pid.value==args.pid:
    row={'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'monotonic':time.monotonic(),'target_pid':args.pid,'root_hwnd':root,'hit_hwnd':hit,'message':message,'x':event.pt.x,'y':event.pt.y,'flags':event.flags,'injected':bool(event.flags&1),'lower_integrity_injected':bool(event.flags&2),'os_tick':event.time}
    with (folder/'player-mouse.ndjson').open('a',encoding='utf8') as f:f.write(json.dumps(row)+'\n')
    count+=1
  except Exception:pass
 return u.CallNextHookEx(hook,code,message,data)
callback_ref=callback_type(callback)
try:
 hook=u.SetWindowsHookExW(14,callback_ref,k.GetModuleHandleW(None),0)
 if not hook:raise ctypes.WinError(ctypes.get_last_error())
 (folder/'mouse-observer-ready.json').write_text(json.dumps({'status':'READY','target_pid':args.pid,'scope':'player mouse buttons/wheel only; no keys; no input blocking'}),encoding='utf8')
 process=k.OpenProcess(0x100000,False,args.pid);start=time.monotonic();message=wintypes.MSG()
 if not process:raise ctypes.WinError(ctypes.get_last_error())
 try:
  while time.monotonic()-start<1950 and k.WaitForSingleObject(process,0)==258:
   while u.PeekMessageW(ctypes.byref(message),None,0,0,1):u.TranslateMessage(ctypes.byref(message));u.DispatchMessageW(ctypes.byref(message))
   time.sleep(.01)
 finally:k.CloseHandle(process)
 (folder/'mouse-observer-result.json').write_text(json.dumps({'status':'COMPLETED','target_pid':args.pid,'recorded_player_events':count}),encoding='utf8')
except Exception as error:(folder/'mouse-observer-result.json').write_text(json.dumps({'status':'BLOCKED','error_type':type(error).__name__,'winerror':getattr(error,'winerror',None)}),encoding='utf8')
finally:
 if hook:u.UnhookWindowsHookEx(hook)
