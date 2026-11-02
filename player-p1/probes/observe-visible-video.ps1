param([int]$TargetProcessId,[string]$EvidenceDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class P1Visual {
 public delegate bool EnumProc(IntPtr h,IntPtr l);
 [StructLayout(LayoutKind.Sequential)]public struct Rect{public int L,T,R,B;}
 [StructLayout(LayoutKind.Sequential)]public struct Point{public int X,Y;public Point(int x,int y){X=x;Y=y;}}
 [DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")]public static extern bool EnumWindows(EnumProc p,IntPtr l);
 [DllImport("user32.dll")]public static extern bool EnumChildWindows(IntPtr h,EnumProc p,IntPtr l);
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref Point p);
 [DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsChild(IntPtr parent,IntPtr child);
 [DllImport("user32.dll")]public static extern IntPtr GetParent(IntPtr h);
 [DllImport("user32.dll")]public static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(Point p);
 [DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")]public static extern long GetWindowLongPtr(IntPtr h,int index);
 [DllImport("user32.dll",SetLastError=true)]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int ht,uint f);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int command);
 [DllImport("user32.dll")]public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("dwmapi.dll")]public static extern int DwmGetWindowAttribute(IntPtr h,int a,out int v,int n);
 public static string Class(IntPtr h){var s=new StringBuilder(256);GetClassName(h,s,256);return s.ToString();}
 public static uint Pid(IntPtr h){uint p;GetWindowThreadProcessId(h,out p);return p;}
 public static IntPtr Player(uint pid){IntPtr found=IntPtr.Zero;EnumWindows((h,l)=>{var s=new StringBuilder(256);GetWindowText(h,s,256);if(Pid(h)==pid&&s.ToString()=="Lumora Player P1"){found=h;return false;}return true;},IntPtr.Zero);return found;}
 public static IntPtr Video(IntPtr h){IntPtr found=IntPtr.Zero;EnumChildWindows(h,(c,l)=>{if(Class(c)=="mpv"){found=c;return false;}return true;},IntPtr.Zero);return found;}
}
'@
[P1Visual]::SetProcessDPIAware()|Out-Null
$folder=[IO.Path]::GetFullPath($EvidenceDirectory)
$allowed=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../evidence/local'))+[IO.Path]::DirectorySeparatorChar
if(-not $folder.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase)){throw 'P1_EVIDENCE_REQUIRED'}
$frames=Join-Path $folder 'visible-frames';New-Item -ItemType Directory -Path $frames -ErrorAction Stop|Out-Null
$writer=New-Object IO.StreamWriter((Join-Path $folder 'visible-samples.ndjson'),$false,(New-Object Text.UTF8Encoding($false)))
$writer.AutoFlush=$true
function Save-Json($name,$data){[IO.File]::WriteAllText((Join-Path $folder $name),($data|ConvertTo-Json -Depth 8),(New-Object Text.UTF8Encoding($false)))}
function Rect($h){$r=New-Object P1Visual+Rect;if(-not [P1Visual]::GetWindowRect($h,[ref]$r)){throw 'WINDOW_RECT_FAILED'};return $r}
function Hits($video,$rect){
 $surface=[P1Visual]::GetParent($video)
 $bad=@();for($y=1;$y -le 5;$y++){for($x=1;$x -le 9;$x++){
  $px=[int]($rect.L+($rect.R-$rect.L)*$x/10);$py=[int]($rect.T+($rect.B-$rect.T)*$y/6)
  $h=[P1Visual]::WindowFromPoint((New-Object P1Visual+Point($px,$py)))
  $surfaceHit=$h -eq $surface -and [P1Visual]::Class($surface) -eq 'Static'
  if($h -ne $video -and -not [P1Visual]::IsChild($video,$h) -and -not $surfaceHit){$bad+=@{x=$px;y=$py;hwnd=$h.ToInt64();root=[P1Visual]::GetAncestor($h,2).ToInt64();pid=[P1Visual]::Pid($h);class=[P1Visual]::Class($h)}}
 }};return ,$bad
}
function Capture($rect,$path,$width){
 $w=$rect.R-$rect.L;$h=$rect.B-$rect.T;if($w -le 0 -or $h -le 0){throw 'EMPTY_CAPTURE_RECT'}
 $raw=New-Object Drawing.Bitmap($w,$h);$g=[Drawing.Graphics]::FromImage($raw)
 try{$g.CopyFromScreen($rect.L,$rect.T,0,0,$raw.Size);$small=New-Object Drawing.Bitmap($width,[int]($h*$width/$w));$sg=[Drawing.Graphics]::FromImage($small)
  try{$sg.DrawImage($raw,0,0,$small.Width,$small.Height);$small.Save($path,[Drawing.Imaging.ImageFormat]::Jpeg)
   $gray=New-Object Drawing.Bitmap(32,18);$gg=[Drawing.Graphics]::FromImage($gray)
   try{$gg.DrawImage($small,0,0,32,18);$values=New-Object 'System.Collections.Generic.List[byte]';$sum=0.0;$sum2=0.0
    for($yy=0;$yy -lt 18;$yy++){for($xx=0;$xx -lt 32;$xx++){$c=$gray.GetPixel($xx,$yy);$v=[byte](($c.R+$c.G+$c.B)/3);$values.Add($v);$sum+=$v;$sum2+=$v*$v}}
    $sha=[Security.Cryptography.SHA256]::Create();try{$hash=[BitConverter]::ToString($sha.ComputeHash($values.ToArray())).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
    return @{gray_sha256=$hash;mean=$sum/576;stddev=[Math]::Sqrt([Math]::Max(0,$sum2/576-[Math]::Pow($sum/576,2)));width=$small.Width;height=$small.Height}
   }finally{$gg.Dispose();$gray.Dispose()}
  }finally{$sg.Dispose();$small.Dispose()}
 }finally{$g.Dispose();$raw.Dispose()}
}
$window=[IntPtr]::Zero;$originalTopmost=$false;$failures=@();$count=0;$maxGap=0.0;$elapsed=0.0;$timer=$null;$overlay=$null;$lastHash='';$sameSince=0.0;$blackSince=$null;$sheets=@()
try{
 $window=[P1Visual]::Player([uint32]$TargetProcessId);$video=[P1Visual]::Video($window)
 if($window -eq [IntPtr]::Zero -or $video -eq [IntPtr]::Zero){throw 'TARGET_NOT_READY'}
 $originalTopmost=([P1Visual]::GetWindowLongPtr($window,-20) -band 8) -ne 0
 $before=Rect $window
 [P1Visual]::ShowWindow($window,9)|Out-Null
 $positioned=[P1Visual]::SetWindowPos($window,[IntPtr](-1),30,30,0,0,0x0041)
 $positionError=[Runtime.InteropServices.Marshal]::GetLastWin32Error()
 [P1Visual]::BringWindowToTop($window)|Out-Null
 $foregroundSet=[P1Visual]::SetForegroundWindow($window)
 Start-Sleep -Milliseconds 400
 $vr=Rect $video;$normal=Hits $video $vr
 $preflight=@{status=$(if($normal.Count){'FAIL'}else{'PASS'});reason='initial-visibility-check';window=$window.ToInt64();video=$video.ToInt64();surface=[P1Visual]::GetParent($video).ToInt64();mpv_enabled=[P1Visual]::IsWindowEnabled($video);set_window_pos=$positioned;set_window_pos_error=$(if($positioned){$null}else{$positionError});foreground_set=$foregroundSet;actual_topmost=(([P1Visual]::GetWindowLongPtr($window,-20) -band 8) -ne 0);target_rect=(Rect $window);bad=$normal}
 Save-Json 'visible-preflight.json' $preflight
 if($normal.Count){throw 'INITIAL_OCCLUSION'}
 $overlay=New-Object Windows.Forms.Form;$overlay.Text='P1 observer calibration';$overlay.FormBorderStyle='None';$overlay.ShowInTaskbar=$false;$overlay.StartPosition='Manual';$overlay.TopMost=$true;$overlay.BackColor=[Drawing.Color]::Magenta
 $overlay.SetBounds([int](($vr.L+$vr.R)/2-80),[int](($vr.T+$vr.B)/2-60),160,120);$overlay.Show();[Windows.Forms.Application]::DoEvents();Start-Sleep -Milliseconds 1500
 $negative=Hits $video $vr;$overlay.Close();$overlay.Dispose();$overlay=$null;Start-Sleep -Milliseconds 400;$restored=Hits $video $vr
 $calibration=@{status=$(if($negative.Count -gt 0 -and $restored.Count -eq 0){'PASS'}else{'FAIL'});original_topmost=$originalTopmost;original_rect=$before;topmost_test_condition=$true;negative_occlusions=$negative;restored_occlusions=$restored;at_utc=[DateTime]::UtcNow.ToString('o')}
 Save-Json 'visible-calibration.json' $calibration
 if($calibration.status -ne 'PASS'){throw 'CALIBRATION_FAILED'}
 $timer=[Diagnostics.Stopwatch]::StartNew();$last=0.0
 Save-Json 'visible-ready.json' @{pid=$PID;target_pid=$TargetProcessId;at_utc=[DateTime]::UtcNow.ToString('o');mode='1Hz screen and 45-point mpv ownership; no CDP';frame_directory='visible-frames'}
 while($timer.Elapsed.TotalSeconds -lt 1900){
  $elapsed=$timer.Elapsed.TotalSeconds
  if(Test-Path -LiteralPath (Join-Path $folder 'visible-stop.json')){break}
  if(-not [P1Visual]::IsWindow($window)){throw 'TARGET_EXIT_BEFORE_OBSERVER_STOP'}
  if(-not [P1Visual]::IsWindowVisible($window) -or [P1Visual]::IsIconic($window)){throw 'TARGET_HIDDEN_OR_MINIMIZED'}
  $cloaked=0;$dwmResult=[P1Visual]::DwmGetWindowAttribute($window,14,[ref]$cloaked,4);if($dwmResult -ne 0 -or $cloaked -ne 0){throw 'TARGET_CLOAKED_OR_DWM_FAILURE'}
  $vr=Rect $video;$screen=[Windows.Forms.SystemInformation]::VirtualScreen
  if($vr.L -lt $screen.Left -or $vr.T -lt $screen.Top -or $vr.R -gt $screen.Right -or $vr.B -gt $screen.Bottom){throw 'VIDEO_OUTSIDE_VIRTUAL_SCREEN'}
  $bad=Hits $video $vr;$foreground=[P1Visual]::GetForegroundWindow()
  $name=('{0:D5}.jpg' -f $count);$stats=Capture $vr (Join-Path $frames $name) 640
  $gap=$elapsed-$last;$maxGap=[Math]::Max($maxGap,$gap)
  $row=@{at_utc=[DateTime]::UtcNow.ToString('o');elapsed_sec=$elapsed;index=$count;gap_sec=$gap;window=$window.ToInt64();video=$video.ToInt64();video_rect=$vr;cloaked=$cloaked;grid_points=45;occlusions=$bad;foreground_root=[P1Visual]::GetAncestor($foreground,2).ToInt64();foreground_pid=[P1Visual]::Pid($foreground);foreground_class=[P1Visual]::Class($foreground);frame=('visible-frames/'+$name);image=$stats}
  $writer.WriteLine(($row|ConvertTo-Json -Depth 7 -Compress));$count++;$last=$elapsed
  if($bad.Count){throw 'VIDEO_OCCLUDED'}
  if($gap -gt 3){throw 'VISIBLE_OBSERVATION_GAP'}
  if($stats.gray_sha256 -ne $lastHash){$lastHash=$stats.gray_sha256;$sameSince=$elapsed}elseif($elapsed-$sameSince -ge 30){throw 'VIDEO_STATIC_30_SECONDS'}
  if($stats.mean -lt 3 -and $stats.stddev -lt 1){if($null -eq $blackSince){$blackSince=$elapsed}elseif($elapsed-$blackSince -ge 30){throw 'VIDEO_BLACK_30_SECONDS'}}else{$blackSince=$null}
  if(($count-1)%10 -eq 0){$cr=New-Object P1Visual+Rect;$pt=New-Object P1Visual+Point;[P1Visual]::GetClientRect($window,[ref]$cr)|Out-Null;[P1Visual]::ClientToScreen($window,[ref]$pt)|Out-Null;$cr.R+=$pt.X;$cr.B+=$pt.Y;$cr.L=$pt.X;$cr.T=$pt.Y;Capture $cr (Join-Path $frames ('client-'+$name)) 960|Out-Null}
  Save-Json 'visible-live.json' @{elapsed_sec=$elapsed;sample_count=$count;max_gap_sec=$maxGap;status='RUNNING';occlusions=$bad.Count;latest_frame=('visible-frames/'+$name)}
  $next=$count*1.0-$timer.Elapsed.TotalSeconds;if($next -gt 0){Start-Sleep -Milliseconds ([int]($next*1000))}
 }
 $elapsed=$timer.Elapsed.TotalSeconds
 if($elapsed -ge 1900){throw 'VISIBLE_OBSERVER_DEADLINE'}
 if($elapsed -lt 1800){throw 'VISIBLE_DURATION_SHORT'}
}catch{$failures+=@{at_utc=[DateTime]::UtcNow.ToString('o');elapsed_sec=$elapsed;error=$_.Exception.Message};Save-Json 'visible-failure.json' @{failures=$failures}}
finally{
 if($overlay){$overlay.Close();$overlay.Dispose()}
 $writer.Dispose()
 if($window -ne [IntPtr]::Zero -and [P1Visual]::IsWindow($window)){[P1Visual]::SetWindowPos($window,$(if($originalTopmost){[IntPtr](-1)}else{[IntPtr](-2)}),0,0,0,0,0x0013)|Out-Null}
 Save-Json 'visible-result.json' @{status=$(if($failures.Count -eq 0){'PASS'}else{'FAIL'});elapsed_sec=$elapsed;sample_count=$count;max_gap_sec=$maxGap;failures=$failures;topmost_test_condition=$true;topmost_restore_attempted=$true;scope='1Hz sampled visibility and image evidence; contact-sheet visual review still required; not per-frame or HDR'}
}
exit $(if($failures.Count){2}else{0})
