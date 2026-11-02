# This helper writes decrypted JSON only to its parent process pipe. Never
# invoke it interactively or redirect its stdout to a log.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$stage = 'PATH'
try {
    $p = [IO.Path]::GetFullPath($env:LUMORA_P1_SECRET_FILE)
    $workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')).TrimEnd('\') + '\'
    if ((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'secret_is_reparse_point' }
    $stage = 'ACL'
    $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $stage = 'ACL_READ'
    # The subprocess uses Windows PowerShell/.NET Framework. Read the ACL
    # directly instead of depending on Security-module cmdlet autoload.
    $acl = [IO.File]::GetAccessControl($p)
    foreach ($entry in $acl.Access) {
        $stage = 'ACL_RULE'
        if ($entry.AccessControlType -ne 'Allow') { continue }
        $stage = 'ACL_TRANSLATE'
        $sid = $entry.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        $stage = 'ACL_VALIDATE'
        if ($sid -notin @($currentSid, 'S-1-5-18', 'S-1-5-32-544')) { throw 'secret_acl_too_broad' }
    }
    $stage = 'READ_CONFIG'
    $doc = Get-Content -LiteralPath $p -Raw -Encoding UTF8 | ConvertFrom-Json
    $p1Local = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../evidence/local')).TrimEnd('\') + '\'
    if ($p.StartsWith($workspace,[StringComparison]::OrdinalIgnoreCase) -and -not ($p.StartsWith($p1Local,[StringComparison]::OrdinalIgnoreCase) -and $doc.protection -eq 'dpapi-current-user')) { throw 'plaintext_secret_in_workspace' }
    if ($doc.protection -eq 'dpapi-current-user') {
        $stage = 'DPAPI'
        Add-Type -AssemblyName System.Security
        $bytes = [Convert]::FromBase64String($doc.protectedPayload)
        $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
        [Console]::Out.Write([Text.Encoding]::UTF8.GetString($plain))
        [Array]::Clear($plain,0,$plain.Length)
    } elseif ($doc.schemaVersion -eq 1) {
        # Compatibility for an ACL-protected local JSON credential file.
        [Console]::Out.Write(($doc | ConvertTo-Json -Compress))
    } else { throw 'secret_schema_invalid' }
} catch {
    # Do not expose JSON parsing errors, file contents, user names or tokens.
    [Console]::Error.Write("LOCAL_SECRET_UNAVAILABLE_OR_UNSAFE:$stage;CLASS=$($_.Exception.GetType().Name)")
    exit 2
}
