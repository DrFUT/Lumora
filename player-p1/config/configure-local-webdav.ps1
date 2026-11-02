# Run in the user's own PowerShell. Secrets are entered securely, never on CLI.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$base = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../evidence/local'))
$secretPath = Join-Path $base 'webdav-secrets.dpapi.json'
$configPath = Join-Path $base 'webdav-local.json'
if ((Test-Path -LiteralPath $secretPath) -or (Test-Path -LiteralPath $configPath)) { throw 'Existing config retained; choose/update it manually. Nothing was overwritten.' }
New-Item -ItemType Directory -Force -Path $base | Out-Null
$userName = Read-Host 'WebDAV user name'
$securePassword = Read-Host 'WebDAV password (hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $payload = @{schemaVersion=1;username=$userName;password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)} | ConvertTo-Json -Compress
    $plain = [Text.Encoding]::UTF8.GetBytes($payload)
    $encrypted = [Security.Cryptography.ProtectedData]::Protect($plain,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $envelope = @{schemaVersion=1;protection='dpapi-current-user';protectedPayload=[Convert]::ToBase64String($encrypted)} | ConvertTo-Json
    [IO.File]::WriteAllText($secretPath,$envelope,(New-Object Text.UTF8Encoding($false)))
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = New-Object Security.AccessControl.FileSecurity
    $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false)
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','Allow')
    $acl.AddAccessRule($rule); Set-Acl -LiteralPath $secretPath -AclObject $acl
    # 0 IDs and blank media path are deliberately incomplete; not invented
    # production source/library IDs. Auth discovery does not require them.
    $config = @{schemaVersion=1;endpoint='http://127.0.0.1:5244/dav/';source_id=0;library_id=0;media_path='';auth=@{mode='basic';secret_file_env='LUMORA_P1_SECRET_FILE'};allow_insecure_http=$true;service_identity=@{kind='alist';version='v3.63.0';verified_real_service=$true};range=@{required=$true;seek_offsets=@(0,1048576,8388608)}}
    [IO.File]::WriteAllText($configPath,($config | ConvertTo-Json -Depth 6),(New-Object Text.UTF8Encoding($false)))
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    if ($plain) { [Array]::Clear($plain,0,$plain.Length) }
    $payload=$null; $securePassword.Dispose()
}
Write-Output 'Local DPAPI credentials created. No secret was printed.'
Write-Output "Config: $configPath"
Write-Output "Secret: $secretPath"
