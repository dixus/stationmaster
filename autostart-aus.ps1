# 'Agent-Zentrale': the name of the task before the project had its own
Get-ScheduledTask -TaskName 'Stationmaster', 'Agent-Zentrale' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
