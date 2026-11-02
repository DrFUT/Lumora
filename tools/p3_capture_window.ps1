param([int]$TargetProcessId,[string]$OutputPath,[switch]$Close)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public class P3Window {
 [StructLayout(LayoutKind.Sequential)] public struct Rect{public int L,T,R,B;}
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
 public static bool Foreground(IntPtr window){uint p;uint other=GetWindowThreadProcessId(GetForegroundWindow(),out p);uint current=GetCurrentThreadId();bool attached=other!=current&&AttachThreadInput(current,other,true);try{ShowWindow(window,9);BringWindowToTop(window);return SetForegroundWindow(window);}finally{if(attached)AttachThreadInput(current,other,false);}}

}
'@
[P3Window]::SetProcessDPIAware()|Out-Null
$target=Get-Process -Id $TargetProcessId
$window=$target.MainWindowHandle
if($window -eq [IntPtr]::Zero){throw 'Owned window missing'}
if($Close){[P3Window]::PostMessage($window,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null;return}
[P3Window]::ShowWindow($window,9)|Out-Null
[P3Window]::Foreground($window)|Out-Null
if([P3Window]::GetForegroundWindow() -ne $window){
 [P3Window]::SetWindowPos($window,[IntPtr](-1),0,0,0,0,0x0003)|Out-Null
 [P3Window]::Foreground($window)|Out-Null
}
if([P3Window]::GetForegroundWindow() -ne $window){throw 'Owned player window could not be brought to foreground'}
Start-Sleep -Milliseconds 300
$rect=New-Object P3Window+Rect
[P3Window]::GetWindowRect($window,[ref]$rect)|Out-Null
$bitmap=New-Object Drawing.Bitmap(($rect.R-$rect.L),($rect.B-$rect.T))
$graphics=[Drawing.Graphics]::FromImage($bitmap)
try{$graphics.CopyFromScreen($rect.L,$rect.T,0,0,$bitmap.Size);$bitmap.Save($OutputPath,[Drawing.Imaging.ImageFormat]::Png)}finally{$graphics.Dispose();$bitmap.Dispose()}

[P3Window]::SetWindowPos($window,[IntPtr](-2),0,0,0,0,0x0003)|Out-Null
