# Append directories to User or Machine PATH (low priority = end of PATH).
# Usage: path-append.ps1 -Paths @('C:\...\make','C:\...\bin') [-Scope User|Machine]
param(
  [Parameter(Mandatory = $true)][string[]]$Paths,
  [ValidateSet('User', 'Machine')][string]$Scope = 'User'
)
$ErrorActionPreference = 'Stop'
$target = if ($Scope -eq 'Machine') {
  [EnvironmentVariableTarget]::Machine
} else {
  [EnvironmentVariableTarget]::User
}
$cur = [Environment]::GetEnvironmentVariable('Path', $target)
if (-not $cur) { $cur = '' }
$parts = @($cur -split ';' | Where-Object { $_ -and $_.Trim() -ne '' })
foreach ($p in $Paths) {
  $full = [IO.Path]::GetFullPath($p)
  $hit = $false
  foreach ($e in $parts) {
    if ([string]::Equals($e, $full, [StringComparison]::OrdinalIgnoreCase)) { $hit = $true; break }
  }
  if (-not $hit) { $parts += $full }
}
$new = ($parts -join ';')
[Environment]::SetEnvironmentVariable('Path', $new, $target)
Write-Output "PATH($Scope) updated (appended): $($Paths -join ', ')"
