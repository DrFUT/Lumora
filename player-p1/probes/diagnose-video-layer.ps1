# Reversible layer experiment on the isolated harness only.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$folder=Join-Path $root ('evidence\local\video-layer-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff'))
[IO.Directory]::CreateDirectory($folder)|Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class P1Layer {
 public delegate bool EnumProc(IntPtr h, IntPtr l);
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L,T,R,B; }
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int X,Y; }
 public class Row { public long hwnd,parent; public string cls; public uint pid; public bool visible; public Rect rect; public long style; }
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h,EnumProc p,IntPtr l);
 [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 public static bool Foreground(IntPtr window) {
  uint pid;uint other=GetWindowThreadProcessId(GetForegroundWindow(),out pid);uint current=GetCurrentThreadId();
  bool attached=other!=current && AttachThreadInput(current,other,true);
  try {return SetForegroundWindow(window);}finally{if(attached)AttachThreadInput(current,other,false);}
 }
 public static Row[] Rows(IntPtr root) {
  var rows=new List<Row>();
  EnumChildWindows(root,(h,l)=>{var s=new StringBuilder(256);GetClassName(h,s,256);uint pid;GetWindowThreadProcessId(h,out pid);Rect r;GetWindowRect(h,out r);rows.Add(new Row{hwnd=h.ToInt64(),parent=GetParent(h).ToInt64(),cls=s.ToString(),pid=pid,visible=IsWindowVisible(h),rect=r,style=GetWindowLongPtr(h,-16).ToInt64()});return true;},IntPtr.Zero);
  return rows.ToArray();
 }
}
'@
[P1Layer]::SetProcessDPIAware()|Out-Null
$known=Get-Content -LiteralPath (Join-Path $root 'evidence\local\local-capabilities-20261025T064725\result.json') -Raw -Encoding UTF8|ConvertFrom-Json
$env:LUMORA_P1_MEDIA=($known.samples|Where-Object sample -eq 'hdr-multi-track').path
$env:LUMORA_P1_RUN_POINTER=Join-Path $folder 'run.pointer'
$env:PYTHONIOENCODING='utf-8'
Remove-Item Env:LUMORA_P1_PLAYBACK_URI -ErrorAction SilentlyContinue
$runner=Join-Path $root 'probes\run-tauri-bridge.py'
$proc=Start-Process -FilePath (Get-Command python).Source -ArgumentList @($runner,'--scenario','capabilities') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $folder 'runner.stdout.log') -RedirectStandardError (Join-Path $folder 'runner.stderr.log')
$processHandle=$proc.Handle
function Capture([IntPtr]$window,[string]$name) {
 [P1Layer]::Foreground($window)|Out-Null;Start-Sleep -Milliseconds 150
 if ([P1Layer]::GetForegroundWindow() -ne $window) {return}
 $r=New-Object P1Layer+Rect;$p=New-Object P1Layer+Point
 [P1Layer]::GetClientRect($window,[ref]$r)|Out-Null;[P1Layer]::ClientToScreen($window,[ref]$p)|Out-Null
 $bitmap=New-Object Drawing.Bitmap(($r.R-$r.L),($r.B-$r.T));$g=[Drawing.Graphics]::FromImage($bitmap)
 try {$g.CopyFromScreen($p.X,$p.Y,0,0,$bitmap.Size);$bitmap.Save((Join-Path $folder ($name+'.png')),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bitmap.Dispose()}
}
$hidden=@();$record=@{schemaVersion=1;experiment='Hide only WebView child temporarily, then restore; unchanged libmpv/decoder/target';stages=@()}
try {
 $deadline=[DateTime]::UtcNow.AddSeconds(14);$window=[IntPtr]::Zero
 while([DateTime]::UtcNow -lt $deadline -and -not $proc.HasExited) {
  if(Test-Path -LiteralPath $env:LUMORA_P1_RUN_POINTER){
   $runFolder=[IO.File]::ReadAllText($env:LUMORA_P1_RUN_POINTER);$frontend=Join-Path $runFolder 'frontend-result.json'
   if(Test-Path -LiteralPath $frontend){$front=Get-Content -LiteralPath $frontend -Raw -Encoding UTF8|ConvertFrom-Json;$window=[IntPtr][long]$front.hwnd;break}
  };Start-Sleep -Milliseconds 100
 }
 if($window -eq [IntPtr]::Zero){throw 'FRONTEND_NOT_READY'}
 [P1Layer]::SetForegroundWindow($window)|Out-Null;Start-Sleep -Seconds 3
 $rows=[P1Layer]::Rows($window)
 $record.stages+=@{stage='before';at_utc=[DateTime]::UtcNow.ToString('o');rows=$rows};Capture $window 'before'
 $targets=@($rows|Where-Object {$_.parent -eq $window.ToInt64() -and $_.cls -match 'Chrome|WebView' -and $_.visible})
 $record.hidden_hwnds=@($targets|ForEach-Object {$_.hwnd})
 if($targets.Count -eq 0){throw 'NO_IDENTIFIED_WEBVIEW_CHILD'}
 foreach($row in $targets){[P1Layer]::ShowWindow([IntPtr]$row.hwnd,0)|Out-Null;$hidden+=$row.hwnd}
 Start-Sleep -Seconds 2
 $record.stages+=@{stage='webview_hidden';at_utc=[DateTime]::UtcNow.ToString('o');rows=[P1Layer]::Rows($window)};Capture $window 'webview-hidden'
 foreach($h in $hidden){[P1Layer]::ShowWindow([IntPtr]$h,5)|Out-Null};$hidden=@()
 Start-Sleep -Seconds 2
 $record.stages+=@{stage='restored';at_utc=[DateTime]::UtcNow.ToString('o');rows=[P1Layer]::Rows($window)};Capture $window 'restored'
 $record.harness_directory=$runFolder
}catch{$record.diagnostic_error=$_.Exception.Message}finally{
 foreach($h in $hidden){[P1Layer]::ShowWindow([IntPtr]$h,5)|Out-Null}
 $record|ConvertTo-Json -Depth 10|Set-Content -LiteralPath (Join-Path $folder 'layer-result.json') -Encoding UTF8
}
$proc.WaitForExit(35000)|Out-Null
@{evidence_directory=$folder;diagnostic_error=$record.diagnostic_error}|ConvertTo-Json
