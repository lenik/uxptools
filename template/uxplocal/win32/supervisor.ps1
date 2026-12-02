# Native Windows supervisor for uxplocal (hidden console; survives OpenSSH via detached start).
param(
  [Parameter(Mandatory = $true)][ValidateSet('up', 'down', 'status')][string]$Action,
  [Parameter(Position = 0)][string]$Root = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path $Root).Path
$envFile = Join-Path $Root '.env'
$runDir = Join-Path $Root '.run'
$logDir = Join-Path $Root 'log'
$confDir = Join-Path $Root 'conf'
New-Item -ItemType Directory -Force -Path $runDir, $logDir, (Join-Path $logDir 'proxy-router') | Out-Null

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
    $envMap['UXP_RUNTIME'],
    $env:UXP_RUNTIME,
    $envMap['WIN32PORTS'],
    $env:WIN32PORTS,
    'C:\Program Files\uxptools\runtime\win32',
    'C:\uxp\runtime\win32',
    'C:\uxp\win32ports'
  )
  foreach ($c in $cands) {
    if ($c -and (Test-Path (Join-Path $c 'bin'))) { return (Resolve-Path $c).Path }
  }
  throw 'UXP_RUNTIME / runtime\win32 not found (install win32\setup.exe + packages\)'
}

function Write-PidFile([string]$Name, [int]$ProcId) {
  Set-Content -Path (Join-Path $runDir "$Name.pid") -Value $ProcId -Encoding ascii
}

function Read-PidFile([string]$Name) {
  $p = Join-Path $runDir "$Name.pid"
  if (-not (Test-Path $p)) { return $null }
  return [int](Get-Content $p -Raw).Trim()
}

function Test-Alive([int]$ProcId) {
  if ($ProcId -le 0) { return $false }
  return $null -ne (Get-Process -Id $ProcId -ErrorAction SilentlyContinue)
}

function Stop-PidTree([int]$ProcId) {
  if ($ProcId -le 0) { return }
  # taskkill writes "not found" to stderr; with $ErrorActionPreference=Stop that
  # becomes a terminating NativeCommandError — swallow via cmd.
  cmd.exe /c "taskkill /PID $ProcId /T /F >nul 2>&1" | Out-Null
}

function Stop-Named([string]$Name, [string]$Marker = $null) {
  $procId = Read-PidFile $Name
  if ($procId -and (Test-Alive $procId)) {
    # If pidfile points at payload, also kill parent cmd.exe so redirects release.
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
    if ($proc -and $proc.ParentProcessId) {
      $par = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
      if ($par -and $par.Name -eq 'cmd.exe') { Stop-PidTree ([int]$par.ProcessId) }
    }
    Stop-PidTree $procId
  }
  # Also kill orphans matching config path / name (stale .pid after crash).
  if ($Marker) {
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$Marker*") } |
      ForEach-Object {
        Stop-PidTree ([int]$_.ProcessId)
      }
  }
  $pf = Join-Path $runDir "$Name.pid"
  if (Test-Path $pf) { Remove-Item $pf -Force -ErrorAction SilentlyContinue }
}

function Clear-LogFile([string]$Log) {
  $dir = Split-Path -Parent $Log
  if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  foreach ($i in 1..8) {
    try {
      if (Test-Path $Log) {
        # Prefer delete so a stuck share-mode handle cannot keep appending forever.
        Remove-Item -LiteralPath $Log -Force -ErrorAction Stop
      }
      [IO.File]::WriteAllText($Log, "")
      return
    } catch {
      try {
        $fs = [IO.File]::Open($Log, [IO.FileMode]::Truncate, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite)
        $fs.Close()
        return
      } catch {
        Start-Sleep -Milliseconds 250
      }
    }
  }
  try { [IO.File]::AppendAllText($Log, "`n---- restart $(Get-Date -Format o) ----`n") } catch {}
}

function Write-Step([string]$Msg) {
  # Write-Host so progress is not swallowed when callers do `$null = Start-Hidden ...`
  Write-Host $Msg
}

# Quiet detached start via Win32_Process.Create (WMI). Start-Process with
# RedirectStandard* stays in the OpenSSH/make Job and dies when supervisor exits —
# same for redirected Process objects. WMI Create breaks out of that job.
function Start-Hidden([string]$Name, [string]$Exe, [string[]]$ArgList, [string]$Log, [string]$BinDir) {
  $marker = $null
  foreach ($a in $ArgList) {
    if ($a -match '[\\/]' -or $a -match '\.json$') { $marker = $a; break }
  }
  Stop-Named $Name $marker
  if (-not (Test-Path $Exe)) { throw "missing exe: $Exe" }

  Clear-LogFile $Log
  $errLog = "$Log.err"
  Clear-LogFile $errLog

  function Quote-CmdArg([string]$s) {
    if (-not $s -or $s -match '[ \t"&<>|^()]') {
      return '"' + ($s -replace '"', '\"') + '"'
    }
    return $s
  }

  $argS = (@($ArgList | ForEach-Object { Quote-CmdArg ([string]$_) })) -join ' '
  # PATH=bindir only (same as uxp.lifecycle.win32): must see v2ray-plugin.exe for ssl3/4.
  # Do not use `%PATH%` here — nested expansion under WMI Create is unreliable.
  # Use `>` (not `>>`) after Clear-LogFile so a fresh handle always truncates.
  $cmdline = 'cmd.exe /c set "PATH={0}"&& {1} {2} > {3} 2> {4}' -f `
    $BinDir, (Quote-CmdArg $Exe), $argS, (Quote-CmdArg $Log), (Quote-CmdArg $errLog)

  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine      = $cmdline
    CurrentDirectory = $Root
  }
  if ($null -eq $r -or [int]$r.ReturnValue -ne 0) {
    throw "Win32_Process.Create failed for ${Name}: ReturnValue=$($r.ReturnValue)"
  }
  # Plugin tiers (ssl3/4) need a bit longer before the payload shows up.
  Start-Sleep -Milliseconds 700
  $cmdPid = [int]$r.ProcessId
  $wantName = [IO.Path]::GetFileName($Exe)
  $children = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ParentProcessId -eq $cmdPid })
  # cmd.exe also spawns conhost.exe — prefer the real payload exe.
  $child = $children | Where-Object { $_.Name -eq $wantName } | Select-Object -First 1
  if (-not $child) {
    $child = $children | Where-Object { $_.Name -ne 'conhost.exe' } | Select-Object -First 1
  }
  $procId = if ($child) { [int]$child.ProcessId } else { $cmdPid }
  if (-not (Test-Alive $procId)) {
    Write-Step "WARN $Name exited immediately - see $Log / $errLog"
  }
  Write-PidFile $Name $procId
  Write-Step "started $Name pid=$procId"
  return $procId
}

$envMap = Get-DotEnv $envFile
$ports = Get-Win32Ports $envMap
$bin = Join-Path $ports 'bin'
$portBase = $envMap['PORT_BASE']
if (-not $portBase) { throw 'PORT_BASE missing' }

if ($Action -eq 'down') {
  Write-Step "stopping processes under $Root"
  Get-ChildItem $runDir -Filter '*.pid' -ErrorAction SilentlyContinue | ForEach-Object { Stop-Named $_.BaseName $null }
  Write-Output "down $Root"
  exit 0
}

if ($Action -eq 'status') {
  Write-Output "$([IO.Path]::GetFileName($Root)) MODE=win32 PORT_BASE=$portBase"
  Write-Output "UXP_RUNTIME=$ports"
  Get-ChildItem $runDir -Filter '*.pid' -ErrorAction SilentlyContinue | Sort-Object Name | ForEach-Object {
    $procId = Read-PidFile $_.BaseName
    $st = if ($procId -and (Test-Alive $procId)) { 'UP' } else { 'DOWN' }
    Write-Output ("  {0}: pid={1} {2}" -f $_.BaseName, $procId, $st)
  }
  exit 0
}

# --- up ---
Write-Step "up $Root PORT_BASE=$portBase"
Get-ChildItem $runDir -Filter '*.pid' -ErrorAction SilentlyContinue | ForEach-Object { Stop-Named $_.BaseName $null }

$sslocal = Join-Path $bin 'sslocal.exe'
$xray = Join-Path $bin 'xray.exe'
foreach ($t in 1, 2, 3, 4) {
  $cfg = Join-Path $confDir ("ssl{0}.json" -f $t)
  if (-not (Test-Path $cfg)) { continue }
  Write-Step ("starting ssl{0}..." -f $t)
  $null = Start-Hidden ("ssl{0}" -f $t) $sslocal @('-c', $cfg) (Join-Path $logDir ("ssl{0}.log" -f $t)) $bin
}
$rc = Join-Path $confDir 'reality-client.json'
if (Test-Path $rc) {
  Write-Step "starting reality-client..."
  $null = Start-Hidden 'reality-client' $xray @('run', '-config', $rc) (Join-Path $logDir 'reality-client.log') $bin
}
Get-ChildItem $confDir -Filter 'xray-t*.json' | ForEach-Object {
  Write-Step ("starting {0}..." -f $_.BaseName)
  $null = Start-Hidden $_.BaseName $xray @('run', '-config', $_.FullName) (Join-Path $logDir ($_.BaseName + '.log')) $bin
}

$routerEnable = $envMap['UXP_ROUTER_ENABLE']
if (-not $routerEnable) { $routerEnable = '1' }
if ($routerEnable -notin @('0', 'false', 'no')) {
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
  $backendStr = $backends -join ','
  $py = $env:UXP_PYTHON
  if (-not $py) { $py = 'python' }
  $pyCmd = Get-Command $py -ErrorAction SilentlyContinue
  if ($pyCmd) { $py = $pyCmd.Source }
  $pr = Join-Path $ports 'lib\proxy-router\proxy_router.py'
  $prLogDir = Join-Path $logDir 'proxy-router'
  Write-Step ("starting proxy-router on :{0}..." -f $routerPort)
  $null = Start-Hidden 'proxy-router' $py @(
    $pr, '--listen', ('0.0.0.0:' + $routerPort), '--backends', $backendStr, '--log-dir', $prLogDir
  ) (Join-Path $logDir 'proxy-router-main.log') $bin
}

Write-Step "status:"
& $PSCommandPath -Action status -Root $Root
