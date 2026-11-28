param([switch]$DryRun, [switch]$Apply)
$ErrorActionPreference = 'Stop'
if ($DryRun -and $Apply) { throw 'Use either -DryRun or -Apply.' }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $projectRoot
try {
  if ($Apply) { & node (Join-Path $PSScriptRoot 'clean.mjs') --apply }
  else { & node (Join-Path $PSScriptRoot 'clean.mjs') }
  if ($LASTEXITCODE -ne 0) { throw 'Cleanup failed; inspect the saved manifest.' }
}
finally { Pop-Location }
