### herdr-winterm

**Herdr with the feel of Windows Terminal.**

A set of layouts, themes and mods for the [Herdr](https://github.com/herdrdev/herdr-app) desktop app. It gives the screen where you run your AI agents and terminals the window style and controls that Windows users already know.

> This is not an official Herdr release. It is a personal project built on top of Herdr.

![Light theme](docs/images/main-light.png)

#### Features

**Familiar windows**
- Top tab bar, window title bars and a bottom status bar
- Drag windows to move or swap them, minimize them and bring them back
- Up to 8 windows per tab (configurable), side by side; the next one opens in a new tab
- Drag a title bar onto a tab to move the window there, or onto **+** for a new tab

**Agents at a glance**
- Agent cards that show the state: working, done, idle or needs you
- Cards at the top, bottom, left or right (right-click the status bar button)
- Sub-agents hang under their parent card as a tree: drag to reorder, click the eye to open or hide
- The helper tree can grow to the right of its agent or below it (Settings > Screen)
- One helper opens beside its agent, split half and half (can be turned off)
- Right-click an agent on the status bar to start a new helper under it

**Notifications you will not miss**
- A color strip tells "finished" apart from "needs you"
- Notifications also show for the window you are looking at
- A new notification pushes the older ones along; click one to jump to its window

**Settings your way**
- Set shortcuts by pressing the keys (primary and secondary, with duplicate warnings)
- Notification position, duration and preview
- Built-in alert sounds, or your own MP3 file
- Light and dark themes
- Korean and English. **Korean is the default**; switch in **Settings → General → Language**.

#### Screenshots

**Dark theme**

![Dark theme](docs/images/main-dark.png)

**Notifications**

<img src="docs/images/notifications.png" width="420" alt="Finished, needs you and notice notifications">

**Settings**

| Appearance | Screen |
|---|---|
| ![Settings - Appearance](docs/images/settings-look.png) | ![Settings - Screen](docs/images/settings-screen.png) |

| Alerts | Shortcuts |
|---|---|
| ![Settings - Alerts](docs/images/settings-alerts.png) | ![Settings - Shortcuts](docs/images/settings-keys.png) |

> The terminals and agents in the screenshots are examples.

#### Requirements

- Windows 10 or later
- The [Herdr](https://github.com/herdrdev/herdr-app) desktop app, installed and started at least once (tested with 0.1.21)

#### Install

1. Download this repository and unzip it (`Code` → `Download ZIP`).
2. Double-click `install.bat`.
3. In Herdr settings, choose the layout `Windows Terminal` (on the **Look** page).

> **Warning:** the installer replaces `keys.json` (your shortcuts). The original is kept as `keys.json.bak-<date>`.

#### Default shortcuts

| Action | Keys |
|---|---|
| New window | `Alt+Enter` |
| Switch window | `Alt+Arrow keys` |
| Close window | `Alt+W` or `Alt+Q` |
| Maximize window | `Alt+Z` |
| Search | `Ctrl+Shift+P` |

#### What is inside

| Folder or file | Purpose |
|---|---|
| `layouts/` | Screen structure |
| `themes/` | Color themes (`winterm-black`, `winterm-white`) |
| `mods/` | Code that draws the tab bar, windows, settings and notifications, plus alert sounds |
| `keys.json` | Shortcuts |
| `install.bat`, `install.ps1` | Installer |

For details, troubleshooting and how to undo the install, download `manual.html` and open it in a browser.

#### License

Apache License 2.0 (`LICENSE`). Files taken from Herdr and modified are listed in `NOTICE.md`. Icon licenses are in `LICENSE-Lucide.txt` and `mods/winterm-side/LICENSE-LobeHub.txt`.
