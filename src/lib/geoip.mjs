import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  buildLocationParts,
  countryCodeToFlag,
  DEFAULT_API_URL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TTL_SECONDS,
  ERROR_BACKOFF_MS,
  fetchGeoIp as fetchGeoIpCore,
  REFRESH_LOCK_MS,
} from './geoip-core.mjs';

export {
  buildLocationParts,
  countryCodeToFlag,
  DEFAULT_API_URL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TTL_SECONDS,
};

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
  return fetchGeoIpCore(apiUrl, timeoutMs, fetchImpl, {
    userAgent: 'agy-ipchecker/1.0',
  });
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
