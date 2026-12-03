# IP Checker (`ip-checker`)

An Antigravity plugin that displays your current public IP geolocation using the free [`ip.sb`](https://ip.sb/api/) GeoIP API (`https://api.ip.sb/geoip`).

## Supported Official Surfaces

- **Antigravity Desktop 2.0 (`MCP App`)**:
  - **Right Side Panel (`aux_pane`)** & **Full Page (`global`)**: `open_ip_panel` opens **IP 所在地** in the side panel (auto-opens when invoked, or launchable anytime from **Overview > Plugins**, side panel **`+`**, or **Plugins** in the left sidebar).
  - **Inline Conversation Card**: `check_ip` renders an interactive GeoIP card directly in chat.
  - Supports light/dark host theming, one-click refresh, IP masking (`hideIp` persisted in `${PLUGIN_DATA}/prefs.json`), copy IP, and attaching GeoIP context to the next prompt.
- **Antigravity CLI (`agy` `statusLine`)**:
  - Renders below the CLI prompt box via `~/.gemini/antigravity-cli/settings.json` (`stack_with_default: true`).
  - Uses a non-blocking Stale-While-Revalidate cache (`~/.cache/agy-ipchecker/geoip-cache.json`) and always exits `0` on offline/timeout errors.

> Note: Antigravity's official plugin & MCP Apps specifications do not provide an API for plugins to inject custom UI below the Desktop 2.0 chat composer box. The official Desktop UI surfaces are the side panel (`aux_pane`), full-page (`global`), inline chat cards, and file viewers.

## Build, Test & Install

```bash
npm install
npm run build
npm test

# Install both the Desktop 2.0 plugin (~/.gemini/config/plugins/ip-checker) and CLI statusLine
node scripts/install.mjs --plugin
```
