# Keeps the next 30 days of holes scheduled. Days that already have a hole
# are never changed. Windows Task Scheduler runs this every week (see README).

Set-Location (Split-Path $PSScriptRoot -Parent)
$log = Join-Path $PSScriptRoot 'auto-generate.log'

"`n=== $(Get-Date -Format 'yyyy-MM-dd HH:mm') ===" | Out-File $log -Append -Encoding utf8
npm run generate -- 30 *>&1 | Out-File $log -Append -Encoding utf8
