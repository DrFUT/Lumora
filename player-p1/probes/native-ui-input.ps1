param([int]$TargetProcessId,[string]$EvidenceDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;using System.Text;using System.Runtime.InteropServices;using System.Collections.Generic;
public static class P1Input {
 public delegate bool EnumProc(IntPtr h,IntPtr l);
 [StructLayout(LayoutKind.Sequential)]public struct Rect{public int L,T,R,B;}
 [StructLayout(LayoutKind.Sequential)]public struct Point{public int X,Y;}
 public class Child{public long hwnd,parent;public string cls;public Rect rect;public bool visible;public uint pid;}
 [DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
 [DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool c);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int command);
 [DllImport("user32.dll")]public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]public static extern bool EnumWindows(EnumProc proc,IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [DllImport("user32.dll")]public static extern IntPtr GetParent(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern bool EnumChildWindows(IntPtr h,EnumProc p,IntPtr l);
 [DllImport("user32.dll")]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 [DllImport("user32.dll")]public static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 [DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int ht,uint f);
 [DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint message,IntPtr w,IntPtr l);
 public static IntPtr PlayerWindow(uint pid){IntPtr found=IntPtr.Zero;EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid){var title=new StringBuilder(512);GetWindowText(h,title,512);if(title.ToString()=="Lumora Player P1"){found=h;return false;}}return true;},IntPtr.Zero);return found;}
 public static bool Foreground(IntPtr window){uint p;uint other=GetWindowThreadProcessId(GetForegroundWindow(),out p);uint current=GetCurrentThreadId();bool attached=other!=current&&AttachThreadInput(current,other,true);try{ShowWindow(window,9);BringWindowToTop(window);return SetForegroundWindow(window);}finally{if(attached)AttachThreadInput(current,other,false);}}
 public static Child[] Children(IntPtr window){var rows=new List<Child>();EnumChildWindows(window,(h,l)=>{var s=new StringBuilder(256);GetClassName(h,s,256);Rect r;GetWindowRect(h,out r);uint p;GetWindowThreadProcessId(h,out p);rows.Add(new Child{hwnd=h.ToInt64(),parent=GetParent(h).ToInt64(),cls=s.ToString(),rect=r,visible=IsWindowVisible(h),pid=p});return true;},IntPtr.Zero);return rows.ToArray();}
}
'@
[P1Input]::SetProcessDPIAware()|Out-Null
while($line=[Console]::ReadLine()){
 try{
  $request=$line|ConvertFrom-Json
  if($request.action -eq 'exit'){break}
  $window=[P1Input]::PlayerWindow([uint32]$TargetProcessId)
  if($window -eq [IntPtr]::Zero){throw 'WINDOW_NOT_READY'}
  if($request.action -notin @('inspect','metrics','minimize','hide','close-window','capture-observe')){
   [P1Input]::Foreground($window)|Out-Null;Start-Sleep -Milliseconds 80
   if([P1Input]::GetAncestor([P1Input]::GetForegroundWindow(),2) -ne $window){throw "TARGET_NOT_FOREGROUND target=$window actual=$([P1Input]::GetForegroundWindow())"}
  }
  $children=[P1Input]::Children($window)
  $metrics=@()
  switch($request.action){
   'minimize'{[P1Input]::ShowWindow($window,6)|Out-Null;Start-Sleep -Milliseconds 200}
   'hide'{[P1Input]::ShowWindow($window,0)|Out-Null;Start-Sleep -Milliseconds 100}
   'restore'{[P1Input]::ShowWindow($window,9)|Out-Null;[P1Input]::BringWindowToTop($window)|Out-Null;Start-Sleep -Milliseconds 200}
   'inspect'{}
   'metrics'{foreach($ownedProcessId in $request.pids){try{$owned=Get-Process -Id ([int]$ownedProcessId) -ErrorAction Stop;$metrics+=@{pid=$owned.Id;working_set=$owned.WorkingSet64;private_bytes=$owned.PrivateMemorySize64;cpu_seconds=$owned.CPU;handles=$owned.HandleCount;threads=$owned.Threads.Count}}catch{$metrics+=@{pid=$ownedProcessId;exited=$true}}}}
   'click'{[P1Input]::SetCursorPos([int]$request.x,[int]$request.y)|Out-Null;Start-Sleep -Milliseconds 80;[P1Input]::mouse_event(2,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 40;[P1Input]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}
   'key'{[P1Input]::keybd_event([byte]$request.key,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 40;[P1Input]::keybd_event([byte]$request.key,0,2,[UIntPtr]::Zero)}
   'resize'{[P1Input]::SetWindowPos($window,[IntPtr]::Zero,0,0,[int]$request.width,[int]$request.height,0x0016)|Out-Null}
   {$_ -in @('capture','capture-observe')}{
    if($request.name -notmatch '^[a-zA-Z0-9_-]+$'){throw 'INVALID_CAPTURE_NAME'}
    $rect=New-Object P1Input+Rect;$point=New-Object P1Input+Point
    [P1Input]::GetClientRect($window,[ref]$rect)|Out-Null;[P1Input]::ClientToScreen($window,[ref]$point)|Out-Null
    $bitmap=New-Object Drawing.Bitmap(($rect.R-$rect.L),($rect.B-$rect.T));$graphics=[Drawing.Graphics]::FromImage($bitmap)
    try{$graphics.CopyFromScreen($point.X,$point.Y,0,0,$bitmap.Size);$bitmap.Save((Join-Path $EvidenceDirectory ($request.name+'.png')),[Drawing.Imaging.ImageFormat]::Png)}finally{$graphics.Dispose();$bitmap.Dispose()}
   }
   'bounds'{}
   'close-window'{[P1Input]::PostMessage($window,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null;Start-Sleep -Milliseconds 200}
   default{throw 'ACTION_REJECTED'}
  }
  @{ok=$true;hwnd=$window.ToInt64();visible=[P1Input]::IsWindowVisible($window);iconic=[P1Input]::IsIconic($window);children=$children;metrics=$metrics}|ConvertTo-Json -Depth 7 -Compress|ForEach-Object {[Console]::WriteLine($_)}
 }catch{@{ok=$false;error=$_.Exception.Message}|ConvertTo-Json -Compress|ForEach-Object {[Console]::WriteLine($_)}}
}
