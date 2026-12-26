# herdr-winterm installer: copies layouts, themes, mods and keys.json from this folder into the Herdr settings folder.
# Only winterm-* files with the same name are overwritten. keys.json is backed up, then replaced. Other settings are left alone.
$ErrorActionPreference = "Stop"
$dst = Join-Path $env:USERPROFILE ".config\herdr-app"
if (-not (Test-Path $dst)) { Write-Host "Herdr settings folder not found: $dst (start Herdr once, then run this again)"; exit 1 }
foreach ($d in "layouts", "themes", "mods") {
  New-Item -ItemType Directory -Force -Path (Join-Path $dst $d) | Out-Null
  Copy-Item -Recurse -Force -Path (Join-Path $PSScriptRoot "$d\*") -Destination (Join-Path $dst $d)
}
# Shortcuts: the old keys.json is kept with a date suffix before it is replaced.
$keys = Join-Path $dst "keys.json"
if (Test-Path $keys) { Copy-Item -Force $keys ("$keys.bak-" + (Get-Date -Format "yyyyMMdd-HHmmss")) }
Copy-Item -Force (Join-Path $PSScriptRoot "keys.json") $keys
Write-Host "Files copied to: $dst"
Write-Host "Next: in Herdr Settings > Look, choose the layout 'Windows Terminal'."
