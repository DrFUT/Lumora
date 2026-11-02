# Lab observation only: reuse the existing Tauri harness, capture its client
# rectangle only while it is foreground. No microphone or desktop-wide capture.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff')
$folder = Join-Path $root "evidence\local\av-observation-$stamp"
[IO.Directory]::CreateDirectory($folder) | Out-Null
$known = Get-Content -LiteralPath (Join-Path $root 'evidence\local\local-capabilities-20261025T064725\result.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$sample = $known.samples | Where-Object sample -eq 'hdr-multi-track'
if (-not (Test-Path -LiteralPath $sample.path -PathType Leaf)) { throw 'KNOWN_LOCAL_SAMPLE_MISSING' }
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class P1ObservationWindow {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int X,Y; }
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out Rect r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref Point p);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 public static bool Foreground(IntPtr window) {
  uint pid;uint other=GetWindowThreadProcessId(GetForegroundWindow(),out pid);uint current=GetCurrentThreadId();
  bool attached=other!=current && AttachThreadInput(current,other,true);
  try{return SetForegroundWindow(window);}finally{if(attached)AttachThreadInput(current,other,false);}
 }
}
'@
[P1ObservationWindow]::SetProcessDPIAware() | Out-Null
$env:LUMORA_P1_MEDIA = $sample.path
$env:LUMORA_P1_RUN_POINTER = Join-Path $folder 'run.pointer'
$env:PYTHONIOENCODING = 'utf-8'
Remove-Item Env:LUMORA_P1_PLAYBACK_URI -ErrorAction SilentlyContinue
Remove-Item Env:LUMORA_P1_CONTEXT_JSON -ErrorAction SilentlyContinue
$python = (Get-Command python).Source
$runner = Join-Path $root 'probes\run-tauri-bridge.py'
$process = Start-Process -FilePath $python -ArgumentList @($runner,'--scenario','capabilities') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $folder 'runner.stdout.log') -RedirectStandardError (Join-Path $folder 'runner.stderr.log')
$processHandle = $process.Handle
$frames = @(); $nextCapture = [DateTime]::UtcNow; $deadline = [DateTime]::UtcNow.AddSeconds(48); $attemptedForeground = $false
$runFolder = $null
while (-not $process.HasExited -and [DateTime]::UtcNow -lt $deadline) {
 if (Test-Path -LiteralPath $env:LUMORA_P1_RUN_POINTER) {
  $runFolder = [IO.File]::ReadAllText($env:LUMORA_P1_RUN_POINTER)
  $frontPath = Join-Path $runFolder 'frontend-result.json'
  if ((Test-Path -LiteralPath $frontPath) -and [DateTime]::UtcNow -ge $nextCapture) {
   $frontend = Get-Content -LiteralPath $frontPath -Raw -Encoding UTF8 | ConvertFrom-Json
   $window = [IntPtr][long]$frontend.hwnd
   if (-not $attemptedForeground) { [P1ObservationWindow]::Foreground($window) | Out-Null; Start-Sleep -Milliseconds 150; $attemptedForeground = $true }
   if ([P1ObservationWindow]::IsWindow($window) -and [P1ObservationWindow]::GetForegroundWindow() -eq $window) {
    $rect = New-Object P1ObservationWindow+Rect
    $origin = New-Object P1ObservationWindow+Point
    if ([P1ObservationWindow]::GetClientRect($window,[ref]$rect) -and [P1ObservationWindow]::ClientToScreen($window,[ref]$origin)) {
     $width = $rect.Right-$rect.Left; $height = $rect.Bottom-$rect.Top
     if ($width -gt 0 -and $height -gt 0 -and $width -le 7680 -and $height -le 4320) {
      $bitmap = New-Object Drawing.Bitmap($width,$height)
      $graphics = [Drawing.Graphics]::FromImage($bitmap)
      $path = Join-Path $folder ('frame-{0:D2}.png' -f $frames.Count)
      try {
       $graphics.CopyFromScreen($origin.X,$origin.Y,0,0,$bitmap.Size)
       $bitmap.Save($path,[Drawing.Imaging.ImageFormat]::Png)
       $frames += @{ at_utc=[DateTime]::UtcNow.ToString('o'); file=[IO.Path]::GetFileName($path); sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash; width=$width; height=$height; foreground_verified=$true }
      } finally { $graphics.Dispose(); $bitmap.Dispose() }
     }
    }
   }
   $nextCapture = [DateTime]::UtcNow.AddSeconds(2)
  }
 }
 Start-Sleep -Milliseconds 200
 $process.Refresh()
}
if (-not $process.HasExited) { throw 'OBSERVATION_RUNNER_DID_NOT_FINISH_WITHIN_BOUND' }
$process.WaitForExit()
$monitors = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue | ForEach-Object {
 @{active=$_.Active; manufacturer=(-join ($_.ManufacturerName | Where-Object {$_ -ne 0} | ForEach-Object {[char]$_})); friendly_name=(-join ($_.UserFriendlyName | Where-Object {$_ -ne 0} | ForEach-Object {[char]$_})); product_code=(-join ($_.ProductCodeID | Where-Object {$_ -ne 0} | ForEach-Object {[char]$_}))}
})
$record = @{ schemaVersion=1; at_utc=[DateTime]::UtcNow.ToString('o'); sample='hdr-multi-track'; sample_sha256=$sample.sha256; sample_bytes=$sample.bytes; evidence_directory=$folder; harness_directory=$runFolder; runner_exit_code=$process.ExitCode; capture_method='GDI CopyFromScreen, foreground Tauri client rectangle only; not HDR photometric evidence'; frames=$frames; monitor_edid=$monitors; actual_audibility='AWAITING_USER_CONFIRMATION'; subtitle_visibility='AWAITING_IMAGE_REVIEW_AND_USER_CONFIRMATION'; hdr_actual_display='NOT VERIFIED'; microphone_capture=$false }
$record | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $folder 'result.json') -Encoding UTF8
@{ evidence_directory=$folder; frames=$frames.Count; runner_exit_code=$process.ExitCode } | ConvertTo-Json
