# herdr-winterm

**Herdr를 Windows Terminal처럼.**

여러 AI 에이전트와 터미널을 한 화면에서 다루는 [Herdr](https://github.com/herdrdev/herdr-app) 데스크톱 앱에,
Windows 사용자에게 익숙한 창 모양과 조작을 입히는 레이아웃·테마·mod 묶음입니다.

> Herdr 공식 배포물이 아닙니다. Herdr를 바탕으로 만든 개인 프로젝트입니다.

![밝은 테마 화면](docs/images/main-light.png)

## 주요 기능

**익숙한 창 다루기**
- 상단 탭 바, 창 제목줄, 하단 상태표시줄
- 창을 끌어서 이동·교환, 최소화와 다시 꺼내기
- 한 탭에 최대 4개 창(설정에서 변경), 넘으면 새 탭

**에이전트를 한눈에**
- 상태(작업 중·완료·대기·확인 필요)를 보여 주는 에이전트 카드
- 카드 위치는 상단·하단·왼쪽·오른쪽 (상태표시줄 버튼 우클릭으로 변경)
- 하위 에이전트는 부모 카드 안에 표시

**놓치지 않는 알림**
- 작업 완료·확인 필요를 색 줄로 구분
- 보고 있는 창의 알림도 표시
- 새 알림이 들어오면 먼저 온 알림이 밀려남, 클릭하면 해당 창으로 이동

**내 방식대로 설정**
- 단축키를 직접 눌러 지정 (기본·보조 2개, 중복 안내)
- 알림창 위치·표시 시간·미리보기
- 알림음 선택, MP3 파일 지정
- 밝은 테마와 어두운 테마
- 한국어 / English

## 화면

### 어두운 테마
![어두운 테마 화면](docs/images/main-dark.png)

### 알림
<img src="docs/images/notifications.png" width="420" alt="작업 완료, 확인 필요, 안내 알림">

### 설정창

| 모양 | 화면 |
|---|---|
| ![설정 - 모양](docs/images/settings-look.png) | ![설정 - 화면](docs/images/settings-screen.png) |

| 알림 | 단축키 |
|---|---|
| ![설정 - 알림](docs/images/settings-alerts.png) | ![설정 - 단축키](docs/images/settings-keys.png) |

> 화면의 터미널과 에이전트는 예시입니다.

## 준비물

- Windows 10 이상
- [Herdr](https://github.com/herdrdev/herdr-app) 데스크톱 앱 설치 후 한 번 이상 실행 (0.1.21에서 확인)

## 설치

1. 이 저장소를 내려받아 압축을 풉니다. (`Code` → `Download ZIP`)
2. `install.bat`을 더블클릭합니다.
3. Herdr 설정에서 레이아웃 `Windows Terminal`을 고릅니다. (**Look** 화면)

> **주의:** 설치하면 `keys.json`(단축키)이 통째로 바뀝니다. 원래 파일은 `keys.json.bak-날짜`로 남습니다.

## 기본 단축키

| 기능 | 키 |
|---|---|
| 새 창 | `Alt+Enter` |
| 창 이동 | `Alt+방향키` |
| 창 닫기 | `Alt+W` 또는 `Alt+Q` |
| 창 확대 | `Alt+Z` |
| 검색 | `Ctrl+Shift+P` |

## 구성

| 폴더 · 파일 | 역할 |
|---|---|
| `layouts/` | 화면 구조 |
| `themes/` | 색 테마 (`winterm-black`, `winterm-white`) |
| `mods/` | 탭 바, 창, 설정창, 알림 등을 그리는 코드와 알림음 |
| `keys.json` | 단축키 |
| `install.bat`, `install.ps1` | 설치 |

자세한 설명, 문제 해결, 되돌리기는 `manual.html`을 내려받아 브라우저로 여세요.

## 라이선스

Apache License 2.0 (`LICENSE`). Herdr에서 가져와 고친 파일은 `NOTICE.md`에, 아이콘 라이선스는 `LICENSE-Lucide.txt`에 있습니다.
