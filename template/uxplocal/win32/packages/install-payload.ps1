# Install flat packages/ (+ optional sibling win32/, uxp-web.exe) into Program Files\uxptools.
# Canonical install path — run by setup.msi / setup.exe (admin):
#   powershell -File packages\install-payload.ps1 -InstallRoot 'C:\Program Files\uxptools'
#
# Layout written:
#   {app}\runtime\win32\{bin,lib}
#   {app}\win32\          shared supervisor / service scripts
#   {app}\uxp-web.exe     Electron console (if present next to packages)
#   {app}\.env            defaults for uxp-web
#   C:\Windows\System32\make.exe
param(
  [string]$InstallRoot = 'C:\Program Files\uxptools',
  [ValidateSet('User', 'Machine')][string]$PathScope = 'Machine',
  [string]$PackageRoot = '',
  [string]$HelpersRoot = '',
  [switch]$SkipSystem32Make
)
$ErrorActionPreference = 'Stop'
if (-not $PackageRoot) {
  $PackageRoot = $PSScriptRoot
}
$PackageRoot = (Resolve-Path $PackageRoot).Path
if (-not $HelpersRoot) {
  # sibling win32/ next to packages/, or parent of packages when scripts live inside packages/
  $cand = Join-Path (Split-Path $PackageRoot -Parent) 'win32'
  if (Test-Path (Join-Path $cand 'supervisor.ps1')) {
    $HelpersRoot = $cand
  } elseif (Test-Path (Join-Path $PackageRoot 'win32\supervisor.ps1')) {
    $HelpersRoot = Join-Path $PackageRoot 'win32'
  } else {
    $HelpersRoot = Split-Path $PackageRoot -Parent
  }
}

$InstallRoot = [IO.Path]::GetFullPath($InstallRoot)
New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null

$makeSrc = Join-Path $PackageRoot 'make.exe'
$probe = Join-Path $PackageRoot 'sslocal.exe'
if (-not (Test-Path $probe)) { $probe = Join-Path $PackageRoot 'ss-local.exe' }
if (-not (Test-Path $probe)) {
  throw "missing packages bins (sslocal.exe): $PackageRoot"
}
if (-not (Test-Path $makeSrc)) {
  throw "missing packages\make.exe"
}

$binDst = Join-Path $InstallRoot 'runtime\win32\bin'
$libDst = Join-Path $InstallRoot 'runtime\win32\lib'
$runtimeDst = Join-Path $InstallRoot 'runtime\win32'
$win32Dst = Join-Path $InstallRoot 'win32'
New-Item -ItemType Directory -Force -Path $binDst, $libDst, $win32Dst | Out-Null

Write-Output "→ $PackageRoot\*.exe → $binDst"
Get-ChildItem -Path $PackageRoot -Filter '*.exe' -File | ForEach-Object {
  if ($_.Name -ieq 'make.exe') { return }
  if ($_.Name -ieq 'uxp-web.exe') { return }
  Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $binDst $_.Name) -Force
}

foreach ($libName in @('proxy-router', 'split-proxy', 'split-dns', 'split-data')) {
  $libSrc = Join-Path $PackageRoot $libName
  if (Test-Path $libSrc) {
    $libDest = Join-Path $libDst $libName
    Write-Output "→ $libSrc → $libDest"
    if (Test-Path $libDest) { Remove-Item -LiteralPath $libDest -Recurse -Force }
    Copy-Item -Path $libSrc -Destination $libDest -Recurse -Force
  }
}

# Shared instance helpers (supervisor / install-service / uxp-svc …)
$helperNames = @(
  'supervisor.ps1', 'install-service.ps1', 'remove-service.ps1',
  'up.ps1', 'down.ps1', 'status.ps1', 'uxp-svc.exe'
)
Write-Output "→ helpers → $win32Dst"
foreach ($n in $helperNames) {
  foreach ($base in @($HelpersRoot, (Join-Path $HelpersRoot 'win32'), $PackageRoot)) {
    $src = Join-Path $base $n
    if (Test-Path -LiteralPath $src) {
      Copy-Item -LiteralPath $src -Destination (Join-Path $win32Dst $n) -Force
      break
    }
  }
}
if (-not (Test-Path (Join-Path $win32Dst 'supervisor.ps1'))) {
  Write-Warning "supervisor.ps1 not found under $HelpersRoot — instances need Program Files\uxptools\win32"
}
if (-not (Test-Path (Join-Path $win32Dst 'uxp-svc.exe'))) {
  Write-Warning "uxp-svc.exe missing — make install (Windows Services) will fail until helpers are redeployed"
}

# GNU make → System32 (always on PATH)
$sysMake = Join-Path $env:WINDIR 'System32\make.exe'
if (-not $SkipSystem32Make) {
  Write-Output "→ make.exe → $sysMake"
  Copy-Item -LiteralPath $makeSrc -Destination $sysMake -Force
  # keep a copy under {app} for reference / repair
  $makeKeep = Join-Path $InstallRoot 'make'
  New-Item -ItemType Directory -Force -Path $makeKeep | Out-Null
  Copy-Item -LiteralPath $makeSrc -Destination (Join-Path $makeKeep 'make.exe') -Force
}

# Electron console beside tools (not under home\instance\uxpsetup.1)
foreach ($webCand in @(
    (Join-Path $PackageRoot 'uxp-web.exe'),
    (Join-Path (Split-Path $PackageRoot -Parent) 'uxp-web.exe')
  )) {
  if (Test-Path -LiteralPath $webCand) {
    $webDst = Join-Path $InstallRoot 'uxp-web.exe'
    Write-Output "→ $webCand → $webDst"
    Copy-Item -LiteralPath $webCand -Destination $webDst -Force
    break
  }
}

$envFile = Join-Path $InstallRoot '.env'
@"
# uxp-web / uxptools (written by install-payload)
UXP_INSTANCE_ROOT=C:/home/instance
UXP_REPO=$($InstallRoot -replace '\\','/')
UXP_RUNTIME=$($runtimeDst -replace '\\','/')
UXP_PYTHON=python
UXP_BACKEND_PORT=2499
"@ | Set-Content -LiteralPath $envFile -Encoding UTF8

[Environment]::SetEnvironmentVariable('UXP_RUNTIME', $runtimeDst, $PathScope)
[Environment]::SetEnvironmentVariable('UXP_REPO', $InstallRoot, $PathScope)
[Environment]::SetEnvironmentVariable('WIN32PORTS', $runtimeDst, $PathScope) # compat

$append = Join-Path $PSScriptRoot 'path-append.ps1'
if (-not (Test-Path $append)) {
  $append = Join-Path $InstallRoot 'install-scripts\path-append.ps1'
}
if (Test-Path $append) {
  # make is in System32 — only append runtime bin (low priority)
  & $append -Paths @($binDst) -Scope $PathScope
}

$env:Path = $env:Path + ';' + $binDst
$env:UXP_RUNTIME = $runtimeDst
$env:UXP_REPO = $InstallRoot

Write-Output "UXP_RUNTIME=$runtimeDst"
Write-Output "UXP_REPO=$InstallRoot"
& $sysMake --version | Select-Object -First 1
Write-Output 'install-payload OK'
