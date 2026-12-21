# herdr-winterm

Herdr(터미널과 AI 에이전트를 한 화면에서 쓰는 앱)를 Windows Terminal 같은 모양으로 바꾸는 설정 묶음입니다.

## 준비물

- Windows 10 이상
- Herdr 설치 후 한 번 이상 실행

## 설치

1. 이 저장소를 내려받아 압축을 풉니다. (`Code` → `Download ZIP`)
2. `install.bat`을 더블클릭합니다.
3. Herdr 설정 > **Look**에서 레이아웃 `Windows Terminal`을 고릅니다.
4. 같은 화면에서 색을 고릅니다.

> **주의:** 설치하면 `keys.json`(단축키)이 통째로 바뀝니다. 원래 파일은 `keys.json.bak-날짜`로 남습니다.

## 테마

| 이름 | 색 |
|---|---|
| `winterm-black` | 어두운 색 |
| `winterm-white` | 밝은 색 |

## 들어 있는 것

| 폴더 · 파일 | 역할 |
|---|---|
| `layouts/` | 화면 구조 |
| `themes/` | 색 테마 |
| `mods/` | 제목줄, 탭바, 목록, 메뉴를 그리는 코드 |
| `keys.json` | 단축키 |
| `install.bat`, `install.ps1` | 설치 |

## 자세한 설명

단축키, 문제 해결, 되돌리기는 `manual.html`을 내려받아 브라우저로 여세요.

## 라이선스

Apache License 2.0 (`LICENSE`). Herdr에서 가져와 고친 파일은 `NOTICE.md`에 있습니다.
