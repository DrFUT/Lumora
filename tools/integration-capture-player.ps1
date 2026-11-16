param([int]$TargetProcessId,[long]$WindowHandle,[string]$OutputPath,[switch]$FocusOnly)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public class IntegrationCapture {
 [StructLayout(LayoutKind.Sequential)] public struct Rect {public int L,T,R,B;}
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
}
"@
[void][IntegrationCapture]::SetProcessDPIAware()
$window=[IntPtr]$WindowHandle
[uint32]$ownerPid=0
[void][IntegrationCapture]::GetWindowThreadProcessId($window,[ref]$ownerPid)
if($ownerPid -ne $TargetProcessId){throw 'Window ownership mismatch'}
if($FocusOnly){
 [uint32]$foregroundPid=0
 $other=[IntegrationCapture]::GetWindowThreadProcessId([IntegrationCapture]::GetForegroundWindow(),[ref]$foregroundPid)
 $current=[IntegrationCapture]::GetCurrentThreadId()
 $attached=($current -ne $other) -and [IntegrationCapture]::AttachThreadInput($current,$other,$true)
 try{[void][IntegrationCapture]::ShowWindow($window,9);[void][IntegrationCapture]::SetForegroundWindow($window)}finally{if($attached){[void][IntegrationCapture]::AttachThreadInput($current,$other,$false)}}
 if([IntegrationCapture]::GetForegroundWindow() -ne $window){throw 'App-owned HWND foreground blocked'}
 return
}


$rect=New-Object IntegrationCapture+Rect
[void][IntegrationCapture]::GetWindowRect($window,[ref]$rect)
$bitmap=New-Object Drawing.Bitmap(($rect.R-$rect.L),($rect.B-$rect.T))
$g=[Drawing.Graphics]::FromImage($bitmap)
try{$dc=$g.GetHdc();try{$captured=[IntegrationCapture]::PrintWindow($window,$dc,2);if(-not $captured){throw "Owned HWND capture failed"}}finally{$g.ReleaseHdc($dc)};$bitmap.Save($OutputPath,[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bitmap.Dispose()}
@{pid=$ownerPid;hwnd=$WindowHandle;width=$rect.R-$rect.L;height=$rect.B-$rect.T}|ConvertTo-Json -Compress
