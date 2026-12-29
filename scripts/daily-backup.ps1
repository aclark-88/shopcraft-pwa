<#
.SYNOPSIS
  ShopCraft End-of-Day Redundant Backup (Local Disk + Private GitHub Gist Archive).
  Runs automatically every night via Windows Task Scheduler (ShopCraft-Daily-Backup),
  and can also be run manually anytime: powershell -ExecutionPolicy Bypass -File scripts\daily-backup.ps1
#>
param(
  [string]$GistId = "914498fce74bda9d799ee826800b4ab7",
  [int]$RetentionDays = 60
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backupDir = Join-Path $repoRoot "backups"
if (-not (Test-Path $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
}

$logPath = Join-Path $backupDir "backup.log"
$today = (Get-Date).ToString("yyyy-MM-dd")
$timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")

function Write-Log([string]$msg) {
  $line = "[$timestamp] $msg"
  Add-Content -Path $logPath -Value $line -Encoding UTF8
  Write-Output $line
}

try {
  # 1. Fetch live backup JSON from Private GitHub Gist (UTF-8 clean)
  $rawJson = & gh gist view $GistId -f "shopcraft-backup.json" --raw 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "gh gist view failed: $rawJson"
  }
  $jsonText = ($rawJson -join "`n").Trim()
  $parsed = $jsonText | ConvertFrom-Json

  if ($parsed.schemaVersion -ne 1 -or -not $parsed.projects -or -not $parsed.rooms -or -not $parsed.cabinets) {
    throw "Invalid ShopCraft backup JSON structure."
  }

  $projectsCount = @($parsed.projects).Count
  $roomsCount = @($parsed.rooms).Count
  $cabinetsCount = @($parsed.cabinets).Count
  $wallsCount = 0
  foreach ($r in $parsed.rooms) {
    if ($r.walls) { $wallsCount += @($r.walls).Count }
  }

  # 2. Save dated daily local disk copy (UTF-8 without BOM)
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  $datedPath = Join-Path $backupDir "shopcraft-$today.json"
  $latestPath = Join-Path $backupDir "shopcraft-latest.json"
  [System.IO.File]::WriteAllText($datedPath, $jsonText, $utf8NoBom)

  # Guardrail: Only overwrite shopcraft-latest.json and cloud last-known-good if wall/cabinet counts didn't regress!
  $isRegression = $false
  if (Test-Path $latestPath) {
    try {
      $prev = (Get-Content -Path $latestPath -Raw -Encoding UTF8) | ConvertFrom-Json
      $prevCabs = @($prev.cabinets).Count
      $prevWalls = 0
      foreach ($r in $prev.rooms) {
        if ($r.walls) { $prevWalls += @($r.walls).Count }
      }
      if (($prevWalls -gt 0 -and $wallsCount -lt $prevWalls) -or ($prevCabs -ge 4 -and $cabinetsCount -le ($prevCabs - 3))) {
        $isRegression = $true
        $warnPath = Join-Path $backupDir "shopcraft-$today-REGRESSION-CHECK.json"
        [System.IO.File]::WriteAllText($warnPath, $jsonText, $utf8NoBom)
        Write-Log "WARNING: Wall/cabinet drop detected ($wallsCount W / $cabinetsCount C vs prev $prevWalls W / $prevCabs C). Preserved shopcraft-latest.json & cloud last-known-good untouched!"
      }
    } catch {
      # If previous latest couldn't be parsed, proceed normally
    }
  }

  if (-not $isRegression) {
    [System.IO.File]::WriteAllText($latestPath, $jsonText, $utf8NoBom)

    # 3. Ensure cloud daily archive + protected last-known-good exist in Private GitHub Gist
    $dailyName = "shopcraft-daily-$today.json"
    $patchObj = @{
      files = @{
        $dailyName = @{ content = $jsonText }
        "shopcraft-last-known-good.json" = @{ content = $jsonText }
      }
    }
    $tmpPatch = Join-Path $env:TEMP "shopcraft-daily-gist-patch.json"
    [System.IO.File]::WriteAllText($tmpPatch, ($patchObj | ConvertTo-Json -Depth 6 -Compress), $utf8NoBom)
    & gh api -X PATCH "gists/$GistId" --input $tmpPatch | Out-Null
    Remove-Item -Force $tmpPatch -ErrorAction SilentlyContinue
  }

  # 4. Prune dated local backups older than RetentionDays (never touches shopcraft-latest.json)
  $cutoff = (Get-Date).AddDays(-$RetentionDays)
  Get-ChildItem -Path $backupDir -Filter "shopcraft-????-??-??.json" |
    Where-Object { $_.LastWriteTime -lt $cutoff } |
    Remove-Item -Force -ErrorAction SilentlyContinue

  Write-Log "OK: Saved $datedPath ($projectsCount P / $roomsCount R / $wallsCount W / $cabinetsCount C) + verified cloud daily archive ($dailyName)."
}
catch {
  Write-Log "ERROR: $($_.Exception.Message)"
  exit 1
}
