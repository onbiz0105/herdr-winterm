# herdr-winterm 설치: 이 폴더의 layouts, themes, mods, keys.json을 Herdr 설정 폴더에 복사한다.
# 같은 이름의 winterm-* 파일만 덮어쓴다. keys.json은 백업한 뒤 통째로 바꾼다. 다른 설정은 건드리지 않는다.
$ErrorActionPreference = "Stop"
$dst = Join-Path $env:USERPROFILE ".config\herdr-app"
if (-not (Test-Path $dst)) { Write-Host "Herdr 설정 폴더가 없습니다: $dst (Herdr를 한 번 실행한 뒤 다시 하세요)"; exit 1 }
foreach ($d in "layouts", "themes", "mods") {
  New-Item -ItemType Directory -Force -Path (Join-Path $dst $d) | Out-Null
  Copy-Item -Recurse -Force -Path (Join-Path $PSScriptRoot "$d\*") -Destination (Join-Path $dst $d)
}
# 단축키: 기존 keys.json 은 날짜를 붙여 남겨 두고 바꾼다.
$keys = Join-Path $dst "keys.json"
if (Test-Path $keys) { Copy-Item -Force $keys ("$keys.bak-" + (Get-Date -Format "yyyyMMdd-HHmmss")) }
Copy-Item -Force (Join-Path $PSScriptRoot "keys.json") $keys
Write-Host "복사 완료: $dst"
Write-Host "다음: Herdr 설정(Settings) > Look 에서 레이아웃 'Windows Terminal'을 고르세요."
