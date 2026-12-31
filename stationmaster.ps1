# Starts the server if it is not running and opens the page in its own window.
$url = 'http://127.0.0.1:4820/'
function Test-Server { try { (Invoke-WebRequest "${url}icon.svg" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $false } }
if (-not (Test-Server)) {
    $node = (Get-Command node -ErrorAction Stop).Source
    Start-Process conhost.exe -ArgumentList "--headless `"$node`" `"$PSScriptRoot\server\index.mjs`"" -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
    for ($i = 0; $i -lt 40 -and -not (Test-Server); $i++) { Start-Sleep -Milliseconds 250 }
}
Start-Process msedge.exe -ArgumentList "--app=http://stationmaster.localhost:4820/ --window-size=1500,1000"
