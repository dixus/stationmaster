# Encrypts or decrypts a short text for this Windows user (DPAPI). Base64 comes in on stdin and goes out on stdout. ASCII only.
param([Parameter(Mandatory)][ValidateSet('zu', 'auf')][string]$Mode)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
$scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
if ($Mode -eq 'zu') { $out = [System.Security.Cryptography.ProtectedData]::Protect($data, $null, $scope) } else { $out = [System.Security.Cryptography.ProtectedData]::Unprotect($data, $null, $scope) }
[Console]::Out.Write([Convert]::ToBase64String($out))
