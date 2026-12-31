# Starts the server (without a window) at every Windows logon.
$node = (Get-Command node -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute 'C:\windows\System32\conhost.exe' -Argument "--headless `"$node`" `"$PSScriptRoot\server\index.mjs`"" -WorkingDirectory $PSScriptRoot
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
if (Get-ScheduledTask -TaskName 'Agent-Zentrale' -ErrorAction SilentlyContinue) { 'Es gibt schon die Aufgabe Agent-Zentrale. Bitte zuerst autostart-aus.ps1 ausfuehren.'; exit 1 }
Register-ScheduledTask -TaskName 'Stationmaster' -Action $action -Trigger $logon -Settings $settings -Force -ErrorAction Stop | Out-Null
'Stationmaster startet ab jetzt bei jeder Windows-Anmeldung.'
