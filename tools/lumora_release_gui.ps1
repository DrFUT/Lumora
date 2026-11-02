param([int]$InstallerPid,[string]$Evidence)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class LumoraInstallerUi {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h,int id);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder b,int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,IntPtr l,uint f,uint t,out IntPtr result);
}
'@
Add-Type -AssemblyName System.Drawing
$events=[System.Collections.Generic.List[object]]::new()
$end=(Get-Date).AddSeconds(120)
while((Get-Date) -lt $end){
  $p=Get-Process -Id $InstallerPid -ErrorAction SilentlyContinue
  if(!$p){$events | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Evidence; exit 0}
  $h=$p.MainWindowHandle
  if($h -ne [IntPtr]::Zero){
    $button=[LumoraInstallerUi]::GetDlgItem($h,1)
    if($button -ne [IntPtr]::Zero -and [LumoraInstallerUi]::IsWindowEnabled($button)){
      $text=[Text.StringBuilder]::new(256)
      [void][LumoraInstallerUi]::GetWindowText($button,$text,256)
      $events.Add(@{at=(Get-Date).ToUniversalTime().ToString('o');pid=$InstallerPid;buttonId=1;text=$text.ToString();method='WM_COMMAND BN_CLICKED'})
      $events | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Evidence
      if($text.ToString() -like '*Finish*' -and !(Test-Path -LiteralPath ($Evidence+'.png'))){
        $rect=[LumoraInstallerUi+Rect]::new()
        [void][LumoraInstallerUi]::GetWindowRect($h,[ref]$rect)
        $bmp=[Drawing.Bitmap]::new(($rect.Right-$rect.Left),($rect.Bottom-$rect.Top))
        $g=[Drawing.Graphics]::FromImage($bmp)
        $dc=$g.GetHdc()
        try{[void][LumoraInstallerUi]::PrintWindow($h,$dc,0)}finally{$g.ReleaseHdc($dc)}
        $bmp.Save(($Evidence+'.png'));$g.Dispose();$bmp.Dispose()
      }
      [void][LumoraInstallerUi]::SetForegroundWindow($h)
      $answer=[IntPtr]::Zero
      [void][LumoraInstallerUi]::SendMessageTimeout($h,0x111,[IntPtr]1,$button,2,2000,[ref]$answer)
      Start-Sleep -Milliseconds 1000
    }
  }
  Start-Sleep -Milliseconds 200
}
throw 'Isolated NSIS GUI did not finish within 120 seconds'
