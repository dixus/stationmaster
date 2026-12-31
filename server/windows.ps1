# Reads scheduled tasks and their run events. Changes nothing.
param([string]$Names = '', [long]$SinceRecord = 0, [int]$Days = 7)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$known = $Names -split '\|'
function Format-Time($d) { if ($d -and $d.Year -gt 2000) { $d.ToUniversalTime().ToString('o') } else { $null } }

$tasks = @(Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } | Where-Object {
    $line = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' '
    ($known -contains $_.TaskName) -or ($line -match '\\Repos\\|node\.exe|claude|python')
} | ForEach-Object {
    $info = $_ | Get-ScheduledTaskInfo
    @{
        name = $_.TaskName; path = "$($_.TaskPath)$($_.TaskName)"; state = "$($_.State)"
        last = Format-Time $info.LastRunTime; result = $info.LastTaskResult; next = Format-Time $info.NextRunTime
        action = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' | '
        triggers = @($_.Triggers | Where-Object { $_ } | ForEach-Object {
            @{ kind = $_.CimClass.CimClassName; enabled = $_.Enabled; start = $_.StartBoundary; end = $_.EndBoundary; every = $_.Repetition.Interval; during = $_.Repetition.Duration; days = $_.DaysInterval; weekdays = $_.DaysOfWeek; weeks = $_.WeeksInterval }
        })
    }
})

$paths = @{}; foreach ($t in $tasks) { $paths[$t.path] = $true }
$ids = '(EventID=100 or EventID=101 or EventID=102 or EventID=103 or EventID=111 or EventID=201 or EventID=203 or EventID=329)'
$span = if ($SinceRecord) { "EventRecordID>$SinceRecord" } else { "TimeCreated[timediff(@SystemTime) <= $($Days * 86400000)]" }
$last = $SinceRecord; $logError = $null; $events = New-Object System.Collections.Generic.List[object]
try {
    # (Get-WinEvent also renders every message, which takes minutes)
    $query = New-Object System.Diagnostics.Eventing.Reader.EventLogQuery 'Microsoft-Windows-TaskScheduler/Operational', 'LogName', "*[System[$ids and $span]]"
    $reader = New-Object System.Diagnostics.Eventing.Reader.EventLogReader $query
    while ($e = $reader.ReadEvent()) {
        if ($e.RecordId -gt $last) { $last = $e.RecordId }
        $name = "$($e.Properties[0].Value)"
        if ($paths.ContainsKey($name)) {
            $code = if ($e.Id -eq 201) { [long]$e.Properties[3].Value } else { $null }
            $events.Add(@{ id = $e.Id; t = Format-Time $e.TimeCreated; run = "$($e.ActivityId)"; path = $name; code = $code })
        }
        $e.Dispose()
    }
} catch { $logError = $_.Exception.Message }
@{ tasks = $tasks; events = $events.ToArray(); last = $last; logError = $logError } | ConvertTo-Json -Depth 6 -Compress
