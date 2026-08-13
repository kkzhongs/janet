[CmdletBinding()]
param(
  [int]$StartupTimeoutSeconds = 90,
  [switch]$UseExisting
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$logDirectory = Join-Path $projectRoot ".smoke-logs"
$stdoutLog = Join-Path $logDirectory "tauri-stdout.log"
$stderrLog = Join-Path $logDirectory "tauri-stderr.log"

function Get-ListeningProcessIds([int]$Port) {
  @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique)
}

function Stop-ProcessTree([int]$ProcessId) {
  if ($ProcessId -gt 0 -and (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) {
    & taskkill /PID $ProcessId /T /F | Out-Null
  }
}

function Test-ViteFrontend {
  try {
    # Vite may bind localhost on IPv6 only; use the host it advertises rather
    # than assuming the IPv4 loopback address is available.
    $index = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://localhost:1420/"
    if ($index.StatusCode -ne 200 -or $index.Content -notmatch 'src="/src/main\.tsx"') {
      throw "Vite did not return the expected React entry document."
    }

    $entry = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://localhost:1420/src/main.tsx"
    if ($entry.StatusCode -ne 200 -or $entry.Content -notmatch 'ReactDOM') {
      throw "Vite did not return the React bootstrap module."
    }

    $app = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://localhost:1420/src/App.tsx"
    if ($app.StatusCode -ne 200 -or $app.Content -notmatch 'agent-tasks' -or $app.Content -notmatch 'workflows') {
      throw "Vite did not return the expected Janet task routes."
    }
    return $true
  } catch {
    Write-Verbose "Frontend smoke check failed: $($_.Exception.Message)"
    return $false
  }
}

New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null
Remove-Item -Force -ErrorAction SilentlyContinue $stdoutLog, $stderrLog

$occupiedPorts = @(1420, 18764 | ForEach-Object {
  $ids = Get-ListeningProcessIds $_
  if ($ids) { "$_ (PID: $($ids -join ', '))" }
})
if ($occupiedPorts -and -not $UseExisting) {
  throw "Smoke test requires ports 1420 and 18764 to be free. Occupied: $($occupiedPorts -join '; ')"
}

function Test-RunningJanet {
  $viteReady = (Get-ListeningProcessIds 1420).Count -gt 0
  $frontendReady = if ($viteReady) { Test-ViteFrontend } else { $false }
  $bridgeReady = $false
  if ((Get-ListeningProcessIds 18764).Count -gt 0) {
    try {
      $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:18764/ping" -Headers @{ "X-Agent-Token" = "invalid-smoke-token" }
      $bridgeReady = $false
    } catch {
      # Actix returns 404 when its authorization guard hides a protected
      # route. 401/403 are equally valid denials for other bridge versions.
      $statusCode = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
      $bridgeReady = $statusCode -in 401, 403, 404
    }
  }
  if (-not $viteReady -or -not $frontendReady -or -not $bridgeReady) {
    throw "Running Janet smoke check failed. Vite ready: $viteReady; frontend ready: $frontendReady; protected bridge ready: $bridgeReady."
  }
  Write-Output "PASS: Running Janet smoke check succeeded. Vite serves the React entry and task routes; Agent Bridge is running on 18764 with token protection."
}

if ($UseExisting) {
  Test-RunningJanet
  exit 0
}

$tauriProcess = $null
try {
  $tauriProcess = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "tauri-dev" -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
  $deadline = (Get-Date).AddSeconds($StartupTimeoutSeconds)
  $viteReady = $false
  $frontendReady = $false
  $bridgeReady = $false

  while ((Get-Date) -lt $deadline) {
    if ($tauriProcess.HasExited) {
      $details = ((Get-Content $stdoutLog -Raw -ErrorAction SilentlyContinue) + "`n" + (Get-Content $stderrLog -Raw -ErrorAction SilentlyContinue)).Trim()
      throw "tauri dev exited early with code $($tauriProcess.ExitCode).`n$details"
    }

    $viteReady = (Get-ListeningProcessIds 1420).Count -gt 0
    if ((Get-ListeningProcessIds 18764).Count -gt 0) {
      try {
        $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:18764/ping" -Headers @{ "X-Agent-Token" = "invalid-smoke-token" }
        $bridgeReady = $false
      } catch {
        $statusCode = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
        $bridgeReady = $statusCode -in 401, 403, 404
      }
    }

    if ($viteReady) { $frontendReady = Test-ViteFrontend }

    if ($viteReady -and $frontendReady -and $bridgeReady) { break }
    Start-Sleep -Milliseconds 500
  }

  if (-not $viteReady -or -not $frontendReady -or -not $bridgeReady) {
    throw "Timed out waiting for desktop startup. Vite ready: $viteReady; frontend ready: $frontendReady; protected bridge ready: $bridgeReady. Logs: $logDirectory"
  }

  Write-Output "PASS: Tauri desktop smoke check succeeded. Vite serves the React entry and task routes; Agent Bridge is running on 18764 with token protection."
} finally {
  if ($tauriProcess) { Stop-ProcessTree $tauriProcess.Id }
}
