#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';

import {
  formatPlainSummary,
  getDefaultPrefsFile,
  getDefaultServerCacheFile,
  queryGeoIpWithCache,
  readPrefs,
  writePrefs,
} from '../src/lib/prefs.mjs';
import { startNativeIpUiHost } from '../src/native/cdp-host.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

export const APP_RESOURCE_URI = 'ui://ip-checker/panel.html';
const DEFAULT_API_URL = 'https://api.ip.sb/geoip';
const DEFAULT_TTL_SECONDS = 60;
const DEFAULT_TIMEOUT_MS = 3500;

export function resolvePanelHtmlPath(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.IP_CHECKER_APP_HTML,
    path.join(PLUGIN_ROOT, 'dist', 'panel.html'),
    path.join(PLUGIN_ROOT, 'panel.html'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export function createGeoIpMcpServer(deps = {}) {
  const apiUrl = deps.apiUrl || process.env.IP_CHECKER_API_URL || DEFAULT_API_URL;
  const cacheFile = deps.cacheFile || process.env.IP_CHECKER_CACHE_FILE || getDefaultServerCacheFile();
  const prefsFile = deps.prefsFile || getDefaultPrefsFile();
  const ttlSeconds = deps.ttlSeconds || DEFAULT_TTL_SECONDS;
  const timeoutMs = deps.timeoutMs || DEFAULT_TIMEOUT_MS;
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const htmlPath = resolvePanelHtmlPath(deps.htmlPath);
  const onStateChange = typeof deps.onStateChange === 'function' ? deps.onStateChange : null;

  const server = new McpServer(
    {
      name: 'ip-checker-geoip',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  registerAppResource(
    server,
    'IP 所在地视图',
    APP_RESOURCE_URI,
    {
      description: 'Interactive ip.sb GeoIP status panel for Antigravity Desktop 2.0',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => {
      const text = fs.readFileSync(htmlPath, 'utf8');
      return {
        contents: [
          {
            uri: APP_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text,
            _meta: {
              ui: {
                prefersBorder: false,
              },
            },
          },
        ],
      };
    },
  );

  const handleQuery = async ({ refresh = false } = {}) => {
    const prefs = readPrefs(prefsFile);
    try {
      const result = await queryGeoIpWithCache({
        refresh: Boolean(refresh),
        cacheFile,
        apiUrl,
        timeoutMs,
        ttlSeconds,
        fetchImpl,
      });
      const structured = {
        geo: result.geo,
        fetchedAt: result.fetchedAt,
        cached: result.cached,
        hideIp: prefs.hideIp,
        showTitlebarBadge: prefs.showTitlebarBadge,
        showComposerBadge: prefs.showComposerBadge,
        error: result.error,
      };
      onStateChange?.({
        geo: result.geo,
        fetchedAt: result.fetchedAt,
        cached: result.cached,
        loading: false,
        error: result.error,
        prefs,
      });
      return {
        content: [
          {
            type: 'text',
            text: formatPlainSummary(result.geo, prefs),
          },
        ],
        structuredContent: structured,
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `查询 ip.sb 失败: ${err.message}`,
          },
        ],
      };
    }
  };

  registerAppTool(
    server,
    'open_ip_panel',
    {
      title: 'IP 所在地',
      description: 'Open the ip.sb GeoIP panel in the Antigravity side panel or full-page view to inspect current public IP and location.',
      inputSchema: z.object({
        refresh: z.boolean().optional().describe('Bypass local cache and query api.ip.sb/geoip immediately.'),
      }),
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'IP 所在地' },
            { type: 'global', title: 'IP 所在地' },
          ],
        },
      },
    },
    handleQuery,
  );

  registerAppTool(
    server,
    'check_ip',
    {
      title: '查询当前 IP 所在地',
      description: 'Query current public IP geolocation using ip.sb and render an inline card in the conversation.',
      inputSchema: z.object({
        refresh: z.boolean().optional().describe('Bypass local cache and query api.ip.sb/geoip immediately.'),
      }),
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
        },
      },
    },
    handleQuery,
  );

  registerAppTool(
    server,
    'refresh_ip',
    {
      title: '刷新 IP 所在地',
      description: 'App-only tool for refreshing GeoIP data from the UI.',
      inputSchema: z.object({
        refresh: z.boolean().optional(),
      }),
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
          visibility: ['app'],
        },
      },
    },
    handleQuery,
  );

  registerAppTool(
    server,
    'set_preferences',
    {
      title: '保存显示偏好',
      description: 'App-only tool to persist UI preferences (such as hiding the IP address or toggling Desktop IDE badges).',
      inputSchema: z.object({
        hideIp: z.boolean().optional(),
        showTitlebarBadge: z.boolean().optional(),
        showComposerBadge: z.boolean().optional(),
      }),
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
          visibility: ['app'],
        },
      },
    },
    async (patch) => {
      writePrefs(prefsFile, patch);
      return handleQuery({ refresh: false });
    },
  );

  return server;
}

function createSharedNativeStateController() {
  const apiUrl = process.env.IP_CHECKER_API_URL || DEFAULT_API_URL;
  const cacheFile = process.env.IP_CHECKER_CACHE_FILE || getDefaultServerCacheFile();
  const prefsFile = getDefaultPrefsFile();
  let lastSnapshot = null;

  const buildSnapshotFromCache = () => {
    const prefs = readPrefs(prefsFile);
    if (lastSnapshot?.geo) {
      return {
        ...lastSnapshot,
        prefs,
      };
    }
    try {
      const raw = fs.readFileSync(cacheFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.data) {
        return {
          geo: parsed.data,
          fetchedAt: parsed.fetchedAt || 0,
          cached: true,
          loading: false,
          error: null,
          prefs,
        };
      }
    } catch {
      // Ignore missing cache file.
    }
    return {
      geo: null,
      fetchedAt: 0,
      cached: false,
      loading: false,
      error: null,
      prefs,
    };
  };

  return {
    setSnapshot(snapshot) {
      lastSnapshot = snapshot;
    },
    async getState() {
      return buildSnapshotFromCache();
    },
    async refreshState({ refresh = false } = {}) {
      const prefs = readPrefs(prefsFile);
      try {
        const res = await queryGeoIpWithCache({
          refresh,
          cacheFile,
          apiUrl,
          timeoutMs: DEFAULT_TIMEOUT_MS,
          ttlSeconds: DEFAULT_TTL_SECONDS,
        });
        lastSnapshot = {
          geo: res.geo,
          fetchedAt: res.fetchedAt,
          cached: res.cached,
          loading: false,
          error: res.error,
          prefs,
        };
        return lastSnapshot;
      } catch (err) {
        const current = buildSnapshotFromCache();
        return {
          ...current,
          loading: false,
          error: err?.message || '查询失败',
        };
      }
    },
    async updatePrefs(patch) {
      const prefs = writePrefs(prefsFile, patch);
      const current = buildSnapshotFromCache();
      lastSnapshot = {
        ...current,
        prefs,
      };
      return lastSnapshot;
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const nativeOnly = process.argv.includes('--native-only');
  const nativeEnabled = process.env.IP_CHECKER_NATIVE_UI !== '0';
  const controller = createSharedNativeStateController();

  const nativeHost = nativeEnabled
    ? startNativeIpUiHost({
        pluginRoot: PLUGIN_ROOT,
        getState: () => controller.getState(),
        refreshState: (opts) => controller.refreshState(opts),
        updatePrefs: (patch) => controller.updatePrefs(patch),
      })
    : null;

  if (!nativeOnly) {
    const server = createGeoIpMcpServer({
      onStateChange(snapshot) {
        controller.setSnapshot(snapshot);
        void nativeHost?.pushState(snapshot);
      },
    });
    const transport = new StdioServerTransport();
    await server.connect(transport);
  }

  const shutdown = () => {
    nativeHost?.stop();
    if (nativeOnly) process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  if (!nativeOnly) {
    process.stdin.on('close', () => {
      nativeHost?.stop();
    });
  }
}
