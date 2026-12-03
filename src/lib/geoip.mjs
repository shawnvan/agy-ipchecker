import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_API_URL = 'https://api.ip.sb/geoip';
export const DEFAULT_TTL_SECONDS = 60;
export const DEFAULT_TIMEOUT_MS = 2500;
const ERROR_BACKOFF_MS = 15_000;
const REFRESH_LOCK_MS = 10_000;

export const ANSI = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
};

export function getDefaultCacheFile() {
  return path.join(os.homedir(), '.cache', 'agy-ipchecker', 'geoip-cache.json');
}

export function countryCodeToFlag(countryCode) {
  if (typeof countryCode !== 'string') return '🌐';
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  const offset = 0x1f1e6 - 65;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}

export function buildLocationParts(geo, { includeCity = true, includeRegion = true } = {}) {
  const rawParts = [];
  if (includeCity && geo.city) rawParts.push(String(geo.city).trim());
  if (includeRegion && geo.region) rawParts.push(String(geo.region).trim());
  if (geo.country) rawParts.push(String(geo.country).trim());
  else if (geo.country_code) rawParts.push(String(geo.country_code).trim().toUpperCase());

  const deduped = [];
  for (const part of rawParts) {
    if (!part) continue;
    const prev = deduped[deduped.length - 1];
    if (!prev || prev.toLowerCase() !== part.toLowerCase()) {
      deduped.push(part);
    }
  }
  return deduped;
}

export function readCache(cacheFile) {
  try {
    const content = fs.readFileSync(cacheFile, 'utf8');
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeCacheAtomic(cacheFile, payload) {
  try {
    const dir = path.dirname(cacheFile);
    fs.mkdirSync(dir, { recursive: true });
    const tmpFile = path.join(dir, `.${path.basename(cacheFile)}.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, cacheFile);
  } catch {
    // Cache writes are best-effort; never fail callers.
  }
}

export async function fetchGeoIp(apiUrl, timeoutMs, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available in this Node.js runtime');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();

  try {
    const response = await fetchImpl(apiUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'agy-ipchecker/1.0',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!data || typeof data !== 'object' || (!data.ip && !data.country && !data.country_code)) {
      throw new Error('Unexpected GeoIP response payload');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function spawnBackgroundRefresh(scriptPath, options) {
  const args = [
    scriptPath,
    '--refresh-worker',
    '--cache-file',
    options.cacheFile,
    '--api-url',
    options.apiUrl,
    '--timeout',
    String(options.timeoutMs),
  ];

  try {
    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } catch {
    // Ignore spawn errors; next foreground check will retry.
  }
}

export async function resolveGeoIp(options, deps = {}) {
  const now = (deps.now || Date.now)();
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const triggerBackgroundRefresh = deps.spawnRefresh || ((opts) => {
    if (deps.scriptPath) {
      spawnBackgroundRefresh(deps.scriptPath, opts);
    }
  });

  const cache = readCache(options.cacheFile);
  const ttlMs = options.ttlSeconds * 1000;
  const hasData = Boolean(cache.data && typeof cache.data === 'object');
  const isFresh = hasData && typeof cache.fetchedAt === 'number' && now - cache.fetchedAt < ttlMs;

  if (options.refreshWorker) {
    try {
      const data = await fetchGeoIp(options.apiUrl, options.timeoutMs, fetchImpl);
      writeCacheAtomic(options.cacheFile, {
        fetchedAt: now,
        errorAt: 0,
        refreshingAt: 0,
        data,
      });
    } catch {
      writeCacheAtomic(options.cacheFile, {
        ...cache,
        errorAt: now,
        refreshingAt: 0,
      });
    }
    return { status: 'worker', data: null };
  }

  if (!options.refresh && isFresh) {
    return { status: 'fresh', data: cache.data };
  }

  if (!options.refresh && hasData) {
    const lockActive = typeof cache.refreshingAt === 'number' && now - cache.refreshingAt < REFRESH_LOCK_MS;
    const inBackoff = typeof cache.errorAt === 'number' && now - cache.errorAt < ERROR_BACKOFF_MS;
    if (!lockActive && !inBackoff) {
      writeCacheAtomic(options.cacheFile, { ...cache, refreshingAt: now });
      triggerBackgroundRefresh(options);
    }
    return { status: 'stale', data: cache.data };
  }

  if (!options.refresh && typeof cache.errorAt === 'number' && now - cache.errorAt < ERROR_BACKOFF_MS) {
    return { status: 'backoff', data: null };
  }

  try {
    const data = await fetchGeoIp(options.apiUrl, options.timeoutMs, fetchImpl);
    writeCacheAtomic(options.cacheFile, {
      fetchedAt: now,
      errorAt: 0,
      refreshingAt: 0,
      data,
    });
    return { status: 'fetched', data };
  } catch {
    writeCacheAtomic(options.cacheFile, {
      ...cache,
      errorAt: now,
      refreshingAt: 0,
    });
    return { status: 'error', data: hasData ? cache.data : null };
  }
}
