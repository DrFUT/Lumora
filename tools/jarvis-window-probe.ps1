param([Parameter(Mandatory=$true)][int]$TargetProcessId,[string]$OutputPath,[switch]$DragCompanion,[switch]$ExpandAssistant,[switch]$CompactAssistant)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class JarvisProbe {
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int command);
 public delegate bool EnumProc(IntPtr h,IntPtr p);
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f,IntPtr p);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder b,int n);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point p);
 [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr extra);
 public static List<IntPtr> Windows(uint pid) {
  var list=new List<IntPtr>();EnumWindows((h,p)=>{uint found;GetWindowThreadProcessId(h,out found);if(found==pid)list.Add(h);return true;},IntPtr.Zero);return list;
 }
 public static string Title(IntPtr h){var b=new StringBuilder(512);GetWindowText(h,b,b.Capacity);return b.ToString();}
}
'@
[void][JarvisProbe]::SetProcessDpiAwarenessContext([IntPtr](-4))
[void][JarvisProbe]::SetThreadDpiAwarenessContext([IntPtr](-4))
$windows=@()
foreach($handle in [JarvisProbe]::Windows($TargetProcessId)){
 $title=[JarvisProbe]::Title($handle)
 if([string]::IsNullOrEmpty($title)){continue}
 if($CompactAssistant -and $title -like 'Lumora · Jarvis Assistant*'){
  $dpi=[JarvisProbe]::GetDpiForWindow($handle)
  [void][JarvisProbe]::SetWindowPos($handle,[IntPtr]::Zero,80,80,[int](755*$dpi/96),[int](620*$dpi/96),16)
 }
 if($ExpandAssistant -and $title -like 'Lumora · Jarvis Assistant*'){
  $dpi=[JarvisProbe]::GetDpiForWindow($handle)
  [void][JarvisProbe]::ShowWindow($handle,4)
  [void][JarvisProbe]::SetWindowPos($handle,[IntPtr]::Zero,80,80,[int](1395*$dpi/96),[int](895*$dpi/96),16)
 }
 $rect=New-Object JarvisProbe+Rect
 [void][JarvisProbe]::GetWindowRect($handle,[ref]$rect)
 if($title -eq 'Jarvis Companion' -and $DragCompanion){
  $cursor=New-Object JarvisProbe+Point
  [void][JarvisProbe]::GetCursorPos([ref]$cursor)
  [void][JarvisProbe]::SetCursorPos($rect.left+100,$rect.top+105)
  [JarvisProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
  Start-Sleep -Milliseconds 100
  [void][JarvisProbe]::SetCursorPos($rect.left+115,$rect.top+115)
  Start-Sleep -Milliseconds 150
  [void][JarvisProbe]::SetCursorPos($rect.left+180,$rect.top+165)
  Start-Sleep -Milliseconds 150
  [JarvisProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
  Start-Sleep -Milliseconds 150
  [void][JarvisProbe]::SetCursorPos($cursor.x,$cursor.y)
  [void][JarvisProbe]::GetWindowRect($handle,[ref]$rect)
 }
 $client=New-Object JarvisProbe+Rect
 [void][JarvisProbe]::GetClientRect($handle,[ref]$client)
 $style=[JarvisProbe]::GetWindowLongPtr($handle,-16).ToInt64()
 $extended=[JarvisProbe]::GetWindowLongPtr($handle,-20).ToInt64()
 $windows+=@{title=$title;visible=[JarvisProbe]::IsWindowVisible($handle);topmost=(($extended -band 8) -ne 0);caption=(($style -band 0x00c00000) -ne 0);x=$rect.left;y=$rect.top;width=$rect.right-$rect.left;height=$rect.bottom-$rect.top;clientWidth=$client.right;clientHeight=$client.bottom;dpi=[JarvisProbe]::GetDpiForWindow($handle)}
 if($OutputPath -and $title -eq 'Jarvis Companion' -and [JarvisProbe]::IsWindowVisible($handle)){
  # Back the crop with our own assistant, then compare hidden/shown pixels.
  $assistantHandle=[JarvisProbe]::Windows($TargetProcessId) | Where-Object {[JarvisProbe]::Title($_) -like 'Lumora · Jarvis Assistant*'} | Select-Object -First 1
  if(-not $assistantHandle){throw 'assistant backdrop unavailable'}
  [void][JarvisProbe]::ShowWindow($assistantHandle,4)
  [void][JarvisProbe]::SetWindowPos($assistantHandle,[IntPtr](-1),($rect.left-25),($rect.top-60),900,700,16)
  [void][JarvisProbe]::ShowWindow($handle,0)
  Start-Sleep -Milliseconds 250
  $before=New-Object System.Drawing.Bitmap(($rect.right-$rect.left),($rect.bottom-$rect.top))
  $graphics=[System.Drawing.Graphics]::FromImage($before)
  $graphics.CopyFromScreen($rect.left,$rect.top,0,0,$before.Size)
  $graphics.Dispose()
  [void][JarvisProbe]::ShowWindow($handle,4)
  [void][JarvisProbe]::SetWindowPos($handle,[IntPtr](-1),0,0,0,0,19)
  Start-Sleep -Milliseconds 250
  $bitmap=New-Object System.Drawing.Bitmap(($rect.right-$rect.left),($rect.bottom-$rect.top))
  $graphics=[System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($rect.left,$rect.top,0,0,$bitmap.Size)
  $bitmap.Save($OutputPath,[System.Drawing.Imaging.ImageFormat]::Png)
  $corner=$bitmap.GetPixel(1,1)
  $script:transparentCorner=($corner.ToArgb() -eq $before.GetPixel(1,1).ToArgb())
  $script:spriteVisible=($bitmap.GetPixel([int]($bitmap.Width/2),[int]($bitmap.Height/4)).ToArgb() -ne $before.GetPixel([int]($bitmap.Width/2),[int]($bitmap.Height/4)).ToArgb())
  $graphics.Dispose();$bitmap.Dispose();$before.Dispose()
  [void][JarvisProbe]::SetWindowPos($assistantHandle,[IntPtr](-2),0,0,0,0,19)
 }
}
$process=Get-Process -Id $TargetProcessId
$allProcesses=Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId
$treeIds=@($TargetProcessId)
do{$next=@($allProcesses | Where-Object {$_.ParentProcessId -in $treeIds -and $_.ProcessId -notin $treeIds} | ForEach-Object {$_.ProcessId});$treeIds+=$next}while($next.Count -gt 0)
$tree=Get-Process -Id $treeIds -ErrorAction SilentlyContinue
$treeWorkingSet=($tree | Measure-Object -Property WorkingSet64 -Sum).Sum
@{processTreeCount=$tree.Count;treeWorkingSet=$treeWorkingSet;spriteVisible=$script:spriteVisible;transparentCorner=$script:transparentCorner;cornerColor=if($corner){$corner.ToString()}else{""};windows=$windows;workingSet=$process.WorkingSet64;privateBytes=$process.PrivateMemorySize64;handles=$process.HandleCount;threads=$process.Threads.Count}|ConvertTo-Json -Depth 5 -Compress
