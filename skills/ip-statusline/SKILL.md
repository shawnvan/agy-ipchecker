---
name: ip-statusline
description: >-
  Inspect current IP geolocation via ip.sb in the Antigravity Desktop side
  panel (MCP App) or configure the Antigravity CLI status line below the prompt
  box. Use when the user asks to open the IP side panel, check their current
  GeoIP, toggle IP visibility, or install/configure the CLI status line.
---

# IP Checker (`ip-checker`)

Provides IP geolocation powered by the free `https://api.ip.sb/geoip` API across two official Antigravity surfaces:

1. **Antigravity Desktop 2.0 (MCP App)**:
   - Call `ip-checker_geoip`'s `open_ip_panel` tool to open **IP 所在地** in the right-hand side panel (`aux_pane`).
   - Users can also open **IP 所在地** manually from **Overview > Plugins**, the side panel **`+`** button, or **Plugins** in the left sidebar (`global` full-page view).
   - Call `check_ip` to render an inline GeoIP card inside the conversation.
2. **Antigravity CLI (`agy`)**:
   - Uses Antigravity CLI's official [`statusLine`](https://antigravity.google/docs/cli/statusline) setting below the prompt box.

## Preview or configure the CLI status line

Run from the plugin root directory:

```bash
# Preview output directly
node ../../dist/statusline.mjs --refresh

# Install CLI statusLine (stacked below the built-in status line)
node ../../scripts/install.mjs

# Privacy mode: show country/city without the raw IP address
node ../../scripts/install.mjs --hide-ip

# Include ISP / organization name and set 120s cache TTL
node ../../scripts/install.mjs --show-isp --ttl 120
```

## Uninstall CLI status line

```bash
node ../../scripts/install.mjs --uninstall
```
