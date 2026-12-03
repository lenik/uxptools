# Remove per-tier Windows Services (+ router) for this uxplocal instance.
# Also clears legacy Scheduled Task if present.
param(
  [Parameter(Position = 0)][string]$Root = (Split-Path -Parent $PSScriptRoot),
  [switch]$KeepRunning,
  [switch]$Elevate,
  [switch]$NoElevate
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path $Root).Path
$name = Split-Path -Leaf $Root
$instKey = ($name -replace '\.', '-')
$prefix = "uxptools-$instKey"
$supervisor = Join-Path $PSScriptRoot 'supervisor.ps1'

function Step([string]$Msg) { Write-Output ">> $Msg" }

function Test-IsAdmin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-IsAdmin)) {
  if ($NoElevate) {
    throw "Administrator required to remove Windows Services. Re-run without -NoElevate."
  }
  Step "Requesting Administrator elevation (one UAC)..."
  $keep = if ($KeepRunning) { '-KeepRunning' } else { '' }
  $arg = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Root `"$Root`" -Elevate $keep"
  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $arg -Wait -PassThru
  if ($null -eq $p) { throw "elevation cancelled" }
  exit $p.ExitCode
}

function Remove-One([string]$SvcName) {
  $s = Get-Service -Name $SvcName -ErrorAction SilentlyContinue
  if (-not $s) { return $false }
  Step "removing $SvcName..."
  if ($s.Status -eq 'Running') {
    Stop-Service -Name $SvcName -Force -ErrorAction SilentlyContinue
  }
  sc.exe delete $SvcName | Out-Null
  return $true
}

$removed = 0
Get-Service -Name "$prefix-*" -ErrorAction SilentlyContinue | ForEach-Object {
  if (Remove-One $_.Name) { $removed++ }
}
# Explicit tier + router names (in case Get-Service wildcard misses)
foreach ($tag in @('t01','t02','t03','t04','t05','t06','t07','t08','t09','t10','router')) {
  if (Remove-One "$prefix-$tag") { $removed++ }
}

# Legacy scheduled task
$oldTask = "uxptools-$name"
if (Get-ScheduledTask -TaskName $oldTask -ErrorAction SilentlyContinue) {
  Step "removing legacy Scheduled Task $oldTask..."
  Unregister-ScheduledTask -TaskName $oldTask -Confirm:$false -ErrorAction SilentlyContinue
  $removed++
}

if (-not $KeepRunning) {
  if (Test-Path $supervisor) {
    Step "stopping supervisor-managed processes..."
    & $supervisor -Action down -Root $Root
  }
}

if ($removed -eq 0) {
  Write-Output "no Windows Services for $prefix (already removed)"
} else {
  Write-Output "removed Windows Services for $name (count≈$removed)"
}
Write-Output "OK $prefix"
