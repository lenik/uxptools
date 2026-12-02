# Install 10 per-tier Windows Services (+ router) for one uxplocal instance.
# Appears in services.msc. Requires Administrator once (UAC); all services in that session.
# Invoked by: make install / uxp-web "Install service"
param(
  [Parameter(Position = 0)][string]$Root = (Split-Path -Parent $PSScriptRoot),
  [switch]$Elevate,
  [switch]$NoElevate
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'Continue'
$Root = (Resolve-Path $Root).Path
$name = Split-Path -Leaf $Root
# Service name cannot use '.'; use dash form of instance name.
$instKey = ($name -replace '\.', '-')
$prefix = "uxptools-$instKey"
$svcHost = Join-Path $PSScriptRoot 'uxp-svc.exe'
$supervisor = Join-Path $PSScriptRoot 'supervisor.ps1'

function Step([string]$Msg) { Write-Output ">> $Msg" }

function Test-IsAdmin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-IsAdmin)) {
  if ($NoElevate) {
    throw "Administrator required to install Windows Services (services.msc). Re-run without -NoElevate or: make -C `"$Root`" install"
  }
  Step "Requesting Administrator elevation (one UAC for all 10 tier services)..."
  $arg = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Root `"$Root`" -Elevate"
  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $arg -Wait -PassThru
  if ($null -eq $p) { throw "elevation cancelled" }
  exit $p.ExitCode
}

if (-not (Test-Path $svcHost)) {
  throw "missing $svcHost — rebuild/deploy win32 helpers (uxp-svc.exe)"
}

function Get-DotEnv([string]$Path) {
  $h = @{}
  if (-not (Test-Path $Path)) { return $h }
  Get-Content $Path | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -notmatch '=') { return }
    $k, $v = $_.Split('=', 2)
    $h[$k.Trim()] = $v.Trim().Trim('"').Trim("'")
  }
  return $h
}

function Get-Win32Ports($envMap) {
  $cands = @(
    $envMap['UXP_RUNTIME'], $env:UXP_RUNTIME,
    $envMap['WIN32PORTS'], $env:WIN32PORTS,
    'C:\Program Files\uxptools\runtime\win32'
  )
  foreach ($c in $cands) {
    if ($c -and (Test-Path (Join-Path $c 'bin'))) { return (Resolve-Path $c).Path }
  }
  throw 'UXP_RUNTIME / runtime\win32 not found'
}

function Ensure-EventSource([string]$SvcName) {
  try {
    if (-not [System.Diagnostics.EventLog]::SourceExists($SvcName)) {
      New-EventLog -LogName Application -Source $SvcName -ErrorAction SilentlyContinue
    }
  } catch {}
}

function Install-TierService {
  param(
    [string]$SvcName,
    [string]$DisplayName,
    [string]$Exe,
    [string[]]$ArgList,
    [string]$Stdout,
    [string]$Stderr,
    [string]$BinDir,
    [string]$ConfigPath,
    [bool]$StartNow = $true
  )
  $cfgDir = Split-Path -Parent $ConfigPath
  New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
  $obj = [ordered]@{
    exe          = $Exe
    args         = @($ArgList)
    workdir      = $Root
    stdout       = $Stdout
    stderr       = $Stderr
    path_prepend = $BinDir
  }
  # UTF-8 *without* BOM — Go's encoding/json rejects BOM ('ï').
  $json = ($obj | ConvertTo-Json -Compress)
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($ConfigPath, $json, $utf8)

  $binPath = "`"$svcHost`" -name $SvcName -config `"$ConfigPath`""
  $existing = Get-Service -Name $SvcName -ErrorAction SilentlyContinue
  if ($existing) {
    Step "updating service $SvcName..."
    if ($existing.Status -eq 'Running') {
      Stop-Service -Name $SvcName -Force -ErrorAction SilentlyContinue
    }
    # sc.exe parses: binPath= <value including spaces>
    & sc.exe config $SvcName binPath= $binPath DisplayName= $DisplayName | Out-Null
  } else {
    Step "creating service $SvcName..."
    New-Service -Name $SvcName -BinaryPathName $binPath -DisplayName $DisplayName `
      -Description "uxptools $name — $DisplayName" -StartupType Automatic | Out-Null
  }
  # Delayed auto-start after boot (LocalSystem — instance path must be readable).
  & sc.exe config $SvcName start= delayed-auto | Out-Null
  Ensure-EventSource $SvcName
  if ($StartNow) {
    try {
      Start-Service -Name $SvcName
      Step "started $SvcName"
    } catch {
      Step "WARN start $SvcName failed: $($_.Exception.Message)"
    }
  } else {
    Step "created $SvcName (not started)"
  }
}

# --- migrate away from old Scheduled Task ---
$oldTask = "uxptools-$name"
$t = Get-ScheduledTask -TaskName $oldTask -ErrorAction SilentlyContinue
if ($t) {
  Step "removing legacy Scheduled Task $oldTask..."
  Unregister-ScheduledTask -TaskName $oldTask -Confirm:$false -ErrorAction SilentlyContinue
}

$envMap = Get-DotEnv (Join-Path $Root '.env')
$ports = Get-Win32Ports $envMap
$bin = Join-Path $ports 'bin'
$sslocal = Join-Path $bin 'sslocal.exe'
if (-not (Test-Path $sslocal)) { $sslocal = Join-Path $bin 'ss-local.exe' }
$xray = Join-Path $bin 'xray.exe'
$confDir = Join-Path $Root 'conf'
$logDir = Join-Path $Root 'log'
$svcCfgDir = Join-Path $Root '.run\svc'
New-Item -ItemType Directory -Force -Path $logDir, $svcCfgDir | Out-Null

Step "instance root: $Root"
Step "installing Windows Services under prefix $prefix (services.msc)"
Step "service host: $svcHost"

# Tier 1-4: sslocal; 5: reality; 6-10: xray-tN
$tierSpecs = @()
foreach ($t in 1..4) {
  $cfg = Join-Path $confDir ("ssl{0}.json" -f $t)
  if (-not (Test-Path $cfg)) { continue }
  $tierSpecs += [pscustomobject]@{
    Tier = $t; Tag = ('t{0:d2}' -f $t); Kind = 'ss'
    Exe = $sslocal; Args = @('-c', $cfg); SkipStart = $false
    Log = Join-Path $logDir ("ssl{0}.log" -f $t)
  }
}
$rc = Join-Path $confDir 'reality-client.json'
if (Test-Path $rc) {
  $tierSpecs += [pscustomobject]@{
    Tier = 5; Tag = 't05'; Kind = 'xray'
    Exe = $xray; Args = @('run', '-config', $rc); SkipStart = $false
    Log = Join-Path $logDir 'reality-client.log'
  }
}
foreach ($t in 6..10) {
  $cfg = Join-Path $confDir ("xray-t{0}.json" -f $t)
  if (-not (Test-Path $cfg)) { continue }
  $tierSpecs += [pscustomobject]@{
    Tier = $t; Tag = ('t{0:d2}' -f $t); Kind = 'xray'
    Exe = $xray; Args = @('run', '-config', $cfg); SkipStart = $false
    Log = Join-Path $logDir ("xray-t{0}.log" -f $t)
  }
}

$created = @()
foreach ($spec in $tierSpecs) {
  $svcName = "$prefix-$($spec.Tag)"
  $disp = "uxptools $name tier $($spec.Tier)"
  Install-TierService -SvcName $svcName -DisplayName $disp `
    -Exe $spec.Exe -ArgList $spec.Args `
    -Stdout $spec.Log -Stderr ($spec.Log + '.err') `
    -BinDir $bin -ConfigPath (Join-Path $svcCfgDir ($spec.Tag + '.json')) `
    -StartNow (-not $spec.SkipStart)
  $created += $svcName
}

# Router (not a tier; still part of the instance stack)
$routerEnable = $envMap['UXP_ROUTER_ENABLE']
if (-not $routerEnable) { $routerEnable = '1' }
if ($routerEnable -notin @('0', 'false', 'no')) {
  $portBase = $envMap['PORT_BASE']
  if (-not $portBase) { throw 'PORT_BASE missing' }
  $routerPort = $envMap['UXP_ROUTER_PORT']
  if (-not $routerPort) { $routerPort = [string]([int]$portBase * 10) }
  $backends = @()
  foreach ($t in 1..10) {
    if ($t -in 1, 2) { $pri = 'low' }
    elseif ($t -in 3, 6, 7) { $pri = 'medium' }
    else { $pri = 'high' }
    $lp = [int]$portBase * 10 + $t
    $backends += ($pri + ':127.0.0.1:' + $lp)
  }
  $py = $env:UXP_PYTHON
  if (-not $py) { $py = 'python' }
  $pyCmd = Get-Command $py -ErrorAction SilentlyContinue
  if ($pyCmd) { $py = $pyCmd.Source }
  $pr = Join-Path $ports 'lib\proxy-router\proxy_router.py'
  $prLogDir = Join-Path $logDir 'proxy-router'
  New-Item -ItemType Directory -Force -Path $prLogDir | Out-Null
  $svcName = "$prefix-router"
  Install-TierService -SvcName $svcName -DisplayName ("uxptools $name router") `
    -Exe $py -ArgList @($pr, '--listen', ('0.0.0.0:' + $routerPort), '--backends', ($backends -join ','), '--log-dir', $prLogDir) `
    -Stdout (Join-Path $logDir 'proxy-router-main.log') `
    -Stderr (Join-Path $logDir 'proxy-router-main.log.err') `
    -BinDir $bin -ConfigPath (Join-Path $svcCfgDir 'router.json') `
    -StartNow $true
  $created += $svcName
}

Step "installed $($created.Count) Windows Services for $name"
Step "inspect in services.msc (filter: $prefix)"
Write-Output ("OK " + ($created -join ' '))
