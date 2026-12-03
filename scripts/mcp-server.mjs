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
  buildLocationParts,
  countryCodeToFlag,
  fetchGeoIp,
  readCache,
  writeCacheAtomic,
} from '../src/lib/geoip.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

export const APP_RESOURCE_URI = 'ui://ip-checker/panel.html';
const DEFAULT_API_URL = 'https://api.ip.sb/geoip';
const DEFAULT_TTL_SECONDS = 60;
const DEFAULT_TIMEOUT_MS = 3500;

function getDefaultPrefsFile() {
  const base = process.env.PLUGIN_DATA || path.join(os.homedir(), '.cache', 'agy-ipchecker');
  return path.join(base, 'prefs.json');
}

function getDefaultCacheFile() {
  const base = process.env.PLUGIN_DATA || path.join(os.homedir(), '.cache', 'agy-ipchecker');
  return path.join(base, 'geoip-cache.json');
}

function readPrefs(prefsFile) {
  try {
    const raw = fs.readFileSync(prefsFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      hideIp: Boolean(parsed?.hideIp),
    };
  } catch {
    return { hideIp: false };
  }
}

function writePrefs(prefsFile, prefs) {
  try {
    fs.mkdirSync(path.dirname(prefsFile), { recursive: true });
    fs.writeFileSync(prefsFile, JSON.stringify({ hideIp: Boolean(prefs.hideIp) }, null, 2), 'utf8');
  } catch {
    // Ignore preference persistence errors.
  }
}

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

function formatPlainSummary(geo, prefs) {
  if (!geo) return 'Unable to query IP geolocation from ip.sb.';
  const flag = countryCodeToFlag(geo.country_code);
  const location = buildLocationParts(geo).join(', ') || geo.country_code || 'Unknown';
  const isp = geo.isp || geo.organization || '';
  const ipPart = prefs.hideIp ? '[IP hidden]' : (geo.ip || 'unknown IP');
  const details = [ipPart, isp, geo.timezone].filter(Boolean).join(' | ');
  return `${flag} ${location} (${details})`;
}

async function queryGeoIp({ refresh = false, cacheFile, apiUrl, timeoutMs, ttlSeconds, fetchImpl }) {
  const now = Date.now();
  const cache = readCache(cacheFile);
  const ttlMs = ttlSeconds * 1000;
  const hasData = Boolean(cache.data && typeof cache.data === 'object');
  const isFresh = hasData && typeof cache.fetchedAt === 'number' && now - cache.fetchedAt < ttlMs;

  if (!refresh && isFresh) {
    return {
      geo: cache.data,
      fetchedAt: cache.fetchedAt,
      cached: true,
      error: null,
    };
  }

  try {
    const data = await fetchGeoIp(apiUrl, timeoutMs, fetchImpl);
    writeCacheAtomic(cacheFile, {
      fetchedAt: now,
      errorAt: 0,
      refreshingAt: 0,
      data,
    });
    return {
      geo: data,
      fetchedAt: now,
      cached: false,
      error: null,
    };
  } catch (err) {
    if (hasData) {
      return {
        geo: cache.data,
        fetchedAt: cache.fetchedAt || 0,
        cached: true,
        error: `刷新失败（使用缓存）：${err.message}`,
      };
    }
    throw err;
  }
}

export function createGeoIpMcpServer(deps = {}) {
  const apiUrl = deps.apiUrl || process.env.IP_CHECKER_API_URL || DEFAULT_API_URL;
  const cacheFile = deps.cacheFile || process.env.IP_CHECKER_CACHE_FILE || getDefaultCacheFile();
  const prefsFile = deps.prefsFile || getDefaultPrefsFile();
  const ttlSeconds = deps.ttlSeconds || DEFAULT_TTL_SECONDS;
  const timeoutMs = deps.timeoutMs || DEFAULT_TIMEOUT_MS;
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const htmlPath = resolvePanelHtmlPath(deps.htmlPath);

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
      const result = await queryGeoIp({
        refresh: Boolean(refresh),
        cacheFile,
        apiUrl,
        timeoutMs,
        ttlSeconds,
        fetchImpl,
      });
      return {
        content: [
          {
            type: 'text',
            text: formatPlainSummary(result.geo, prefs),
          },
        ],
        structuredContent: {
          geo: result.geo,
          fetchedAt: result.fetchedAt,
          cached: result.cached,
          hideIp: prefs.hideIp,
          error: result.error,
        },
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
      description: 'App-only tool to persist UI preferences (such as hiding the IP address).',
      inputSchema: z.object({
        hideIp: z.boolean(),
      }),
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
          visibility: ['app'],
        },
      },
    },
    async ({ hideIp }) => {
      writePrefs(prefsFile, { hideIp });
      return handleQuery({ refresh: false });
    },
  );

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const server = createGeoIpMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
