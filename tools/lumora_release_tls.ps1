param([switch]$Cleanup)
$ErrorActionPreference='Stop'
$root=Join-Path (Split-Path $PSScriptRoot) '.rc-runtime\release-acceptance'
$record=Join-Path $root 'tls-certificate.json'
if($Cleanup){
  if(Test-Path -LiteralPath $record){
    $thumb=(Get-Content -LiteralPath $record -Raw | ConvertFrom-Json).thumbprint
    if($thumb -notmatch '^[A-Fa-f0-9]{40}$'){throw 'Invalid test certificate record'}
    foreach($store in @('Cert:\CurrentUser\Root','Cert:\CurrentUser\My')){
      $path=Join-Path $store $thumb
      if(Test-Path -LiteralPath $path){
        $cert=Get-Item -LiteralPath $path
        if($cert.Subject -ne 'CN=Lumora Release Acceptance localhost'){throw 'Not the isolated TLS test certificate'}
        Remove-Item -LiteralPath $path
      }
    }
    Write-Output 'Removed exact acceptance TLS certificate from CurrentUser Root/My.'
  }
  exit
}
if(Test-Path -LiteralPath $record){throw 'Clean up prior recorded TLS certificate first'}
$cert=New-SelfSignedCertificate -Subject 'CN=Lumora Release Acceptance localhost' -DnsName 'localhost' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(2) -Type SSLServerAuthentication -TextExtension @('2.5.29.19={critical}{text}ca=true')
@{thumbprint=$cert.Thumbprint;subject=$cert.Subject;expires=$cert.NotAfter.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $record
Export-PfxCertificate -Cert $cert -FilePath (Join-Path $root 'localhost-test.pfx') -Password (ConvertTo-SecureString 'lumora-local-acceptance-only' -AsPlainText -Force) | Out-Null
Export-Certificate -Cert $cert -FilePath (Join-Path $root 'localhost-test.cer') | Out-Null
Import-Certificate -FilePath (Join-Path $root 'localhost-test.cer') -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
Write-Output "Installed short-lived localhost TEST TLS certificate: $($cert.Thumbprint). No updater signing keys generated."
