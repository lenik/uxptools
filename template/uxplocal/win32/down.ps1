param(
  [Parameter(Position = 0)]
  [string]$Root = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'supervisor.ps1') -Action down -Root $Root
exit $LASTEXITCODE
