# Changes one scheduled task. The caller has checked that it belongs to an agent. Values come in as JSON on stdin.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
$in = [Console]::In.ReadToEnd() | ConvertFrom-Json
try {
    switch ($in.do) {
        'start' { Start-ScheduledTask -TaskPath $in.path -TaskName $in.name }
        'pause' { Disable-ScheduledTask -TaskPath $in.path -TaskName $in.name | Out-Null }
        'resume' { Enable-ScheduledTask -TaskPath $in.path -TaskName $in.name | Out-Null }
        'remove' { Unregister-ScheduledTask -TaskPath $in.path -TaskName $in.name -Confirm:$false }
        'register' {
            $action = New-ScheduledTaskAction -Execute 'C:\windows\System32\conhost.exe' -Argument $in.argument -WorkingDirectory $in.folder
            $s = $in.schedule
            $hours = if ($in.hours) { [int]$in.hours } else { 1 }
            $trigger = switch ($s.kind) {
                'daily' { New-ScheduledTaskTrigger -Daily -At $s.time }
                'weekly' { New-ScheduledTaskTrigger -Weekly -DaysOfWeek ([DayOfWeek[]]@($s.days)) -At $s.time }
                'every' { New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(7) -RepetitionInterval (New-TimeSpan -Minutes $s.minutes) }
                default { $null }
            }
            $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours $hours)
            $more = @{}; if ($trigger) { $more.Trigger = $trigger }
            $was = Get-ScheduledTask -TaskName $in.name -TaskPath '\' -ErrorAction SilentlyContinue
            Register-ScheduledTask -TaskName $in.name -Action $action -Settings $settings -Force @more | Out-Null
            if ($was -and "$($was.State)" -eq 'Disabled') { Disable-ScheduledTask -TaskName $in.name | Out-Null }
        }
        default { throw 'unknown' }
    }
    'ok'
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
