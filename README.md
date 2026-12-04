# IP Checker (`ip-checker`)

An Antigravity plugin that displays your current public IP geolocation using the free [`ip.sb`](https://ip.sb/api/) GeoIP API (`https://api.ip.sb/geoip`).

## Supported Surfaces

- **Antigravity Desktop 2.0 (`MCP App`)**:
  - **Right Side Panel (`aux_pane`)** & **Full Page (`global`)**: `open_ip_panel` opens **IP 所在地** in the side panel (auto-opens when invoked, or launchable anytime from **Overview > Plugins**, side panel **`+`**, or **Plugins** in the left sidebar).
  - **Inline Conversation Card**: `check_ip` renders an interactive GeoIP card directly in chat.
  - Supports light/dark host theming, one-click refresh, IP masking (`hideIp` persisted in `${PLUGIN_DATA}/prefs.json`), copy IP, and attaching GeoIP context to the next prompt.
- **Antigravity Desktop 2.0 Native Badges (CDP Opt-in / Auto-attach)**:
  - **Top Titlebar Badge**: Displays current flag, location, and IP in the top-right titlebar with a floating details popover (`标题栏显示`).
  - **Composer Bar Badge**: Displays a compact location/IP badge next to the model selector in the chat composer (`输入框显示`), with one-click insert into the prompt box.
  - Automatically activates when Antigravity runs with `--remote-debugging-port` (e.g. alongside `agy-powertools`); set `IP_CHECKER_NATIVE_UI=0` to disable.
- **Antigravity CLI (`agy` `statusLine`)**:
  - Renders below the CLI prompt box via `~/.gemini/antigravity-cli/settings.json` (`stack_with_default: true`).
  - Uses a non-blocking Stale-While-Revalidate cache (`~/.cache/agy-ipchecker/geoip-cache.json`) and always exits `0` on offline/timeout errors.
- **Chrome & Microsoft Edge Extension (Manifest V3)**:
  - **Toolbar Badge & Popup**: Displays current 2-letter country code in the toolbar badge, full location/IP tooltip, and interactive popup card (`popup.html`).
  - **Browser Side Panel (`chrome.sidePanel`)**: Supports docking the GeoIP panel in Chrome 114+ / Edge 114+ side panel (`sidepanel.html`).
  - **Auto-Refresh & Privacy**: Configurable `chrome.alarms` refresh interval, IP masking (`hideIp`), and copy IP / summary actions.

## Build, Test & Install

```bash
npm install
npm run build
npm run build:ext
npm run pack:ext
npm test

# Install both the Desktop 2.0 plugin (~/.gemini/config/plugins/ip-checker) and CLI statusLine
node scripts/install.mjs --plugin

# Load the Chrome / Microsoft Edge extension:
# 1) Unpacked: open chrome://extensions or edge://extensions -> enable Developer Mode -> Load unpacked -> select dist/extension (or unzip release/agy-ipchecker-extension-v*.zip)
# 2) CRX3: drag release/agy-ipchecker-extension-v*.crx into edge://extensions with Developer Mode enabled
```
