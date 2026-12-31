# Lets the person at this computer pick a folder in the usual Windows dialog and writes its path as JSON. Nothing comes in.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
$owner.Show(); $owner.Activate()
$pick = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Mit welchem Ordner soll der Agent arbeiten?'; ShowNewFolderButton = $false }
$ok = $pick.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK
$owner.Dispose()
@{ folder = $(if ($ok) { $pick.SelectedPath } else { $null }) } | ConvertTo-Json -Compress
