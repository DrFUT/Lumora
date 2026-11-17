param([int]$TargetProcessId,[long]$WindowHandle,[switch]$Activate,[ValidateSet('none','move','click','drag','key')][string]$Action='none',[double]$X=0.5,[double]$Y=0.5,[double]$EndX=0.5,[int]$Key=32)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class Stage15Window {
 public delegate bool EnumProc(IntPtr h,IntPtr p);
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L,T,R,B; }
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int X,Y; }
 [StructLayout(LayoutKind.Sequential)] public struct MouseInput {public int X,Y;public uint Data,Flags,Time;public UIntPtr Extra;}
 [StructLayout(LayoutKind.Sequential)] public struct Input {public uint Type;public MouseInput Data;}
 [DllImport("user32.dll",SetLastError=true)] public static extern uint SendInput(uint n,Input[] i,int s);
 public static void Mouse(uint f){var i=new Input{Type=0,Data=new MouseInput{Flags=f,X=f==1?1:0}};if(SendInput(1,new[]{i},Marshal.SizeOf<Input>())!=1)throw new Exception("SendInput refused: "+Marshal.GetLastWin32Error());}
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f,IntPtr p);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h,EnumProc f,IntPtr p);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h,uint f);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder b,int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h,StringBuilder b,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point p);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 public static object Describe(IntPtr h) {uint p;GetWindowThreadProcessId(h,out p);Rect r;GetWindowRect(h,out r);var t=new StringBuilder(512);var c=new StringBuilder(256);GetWindowText(h,t,512);GetClassName(h,c,256);return new {hwnd=h.ToInt64(),pid=p,root=GetAncestor(h,2).ToInt64(),owner=GetWindow(h,4).ToInt64(),visible=IsWindowVisible(h),title=t.ToString(),className=c.ToString(),rect=r};}
 public static object[] Owned(uint pid) { var a=new List<object>();EnumProc f=(h,p)=>{uint n;GetWindowThreadProcessId(h,out n);if(n==pid){a.Add(Describe(h));EnumChildWindows(h,(ch,cp)=>{a.Add(Describe(ch));return true;},IntPtr.Zero);}return true;};EnumWindows(f,IntPtr.Zero);return a.ToArray(); }
}
"@
$target=[IntPtr]$WindowHandle
[void][Stage15Window]::SetProcessDPIAware()
[uint32]$owner=0
[void][Stage15Window]::GetWindowThreadProcessId($target,[ref]$owner)
if($owner -ne $TargetProcessId){throw 'Target ownership mismatch'}
$before=[Stage15Window]::Describe([Stage15Window]::GetForegroundWindow())
$activation=$null
if($Activate){[void][Stage15Window]::ShowWindow($target,9);$activation=[Stage15Window]::SetForegroundWindow($target)}
function Assert-OwnedForeground {
 $fg=[Stage15Window]::GetForegroundWindow()
 [uint32]$fp=0
 [void][Stage15Window]::GetWindowThreadProcessId($fg,[ref]$fp)
 if($fp -ne $TargetProcessId -or ($fg -ne $target -and [Stage15Window]::GetWindow($fg,4) -ne $target -and [Stage15Window]::GetWindow($target,4) -ne $fg)){throw 'Foreground is not the expected player host/controls pair'}
}
function Move-Owned([double]$px,[double]$py){
 if($px -lt 0 -or $px -gt 1 -or $py -lt 0 -or $py -gt 1){throw 'Coordinates outside target'}
 $r=New-Object Stage15Window+Rect
 [void][Stage15Window]::GetClientRect($target,[ref]$r)
 $p=New-Object Stage15Window+Point
 $p.X=[int](($r.R-$r.L)*$px);$p.Y=[int](($r.B-$r.T)*$py)
 [void][Stage15Window]::ClientToScreen($target,[ref]$p)
 $hit=[Stage15Window]::GetAncestor([Stage15Window]::WindowFromPoint($p),2)
 if($hit -ne $target -and [Stage15Window]::GetWindow($hit,4) -ne $target -and [Stage15Window]::GetWindow($target,4) -ne $hit){throw 'Pointer target is occluded by another window'}
 Assert-OwnedForeground
 [void][Stage15Window]::SetCursorPos($p.X,$p.Y)
 [Stage15Window]::Mouse(1)
}
if($Action -ne 'none'){
 Assert-OwnedForeground
 if($Action -eq 'key'){[Stage15Window]::keybd_event([byte]$Key,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 100;[Stage15Window]::keybd_event([byte]$Key,0,2,[UIntPtr]::Zero)}
 else {
  Move-Owned $X $Y
  if($Action -in @('click','drag')){
   [Stage15Window]::Mouse(2)
   try{if($Action -eq 'drag'){for($i=1;$i -le 8;$i++){Move-Owned ($X+($EndX-$X)*$i/8) $Y;Start-Sleep -Milliseconds 35}}else{Start-Sleep -Milliseconds 100}}finally{[Stage15Window]::Mouse(4)}
  }
 }
}
@{before=$before;activationReturned=$activation;after=[Stage15Window]::Describe([Stage15Window]::GetForegroundWindow());target=[Stage15Window]::Describe($target);owned=[Stage15Window]::Owned($TargetProcessId)} | ConvertTo-Json -Depth 7 -Compress
