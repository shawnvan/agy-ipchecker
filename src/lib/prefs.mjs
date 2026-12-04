import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_API_URL,
  DEFAULT_TTL_SECONDS,
  fetchGeoIp,
  readCache,
  writeCacheAtomic,
} from './geoip.mjs';
import {
  DEFAULT_PREFS,
  formatPlainSummary,
  normalizePrefs,
} from './prefs-core.mjs';

export {
  DEFAULT_PREFS,
  formatPlainSummary,
  normalizePrefs,
};

export function getDefaultDataDir() {
  return process.env.PLUGIN_DATA || path.join(os.homedir(), '.cache', 'agy-ipchecker');
}

export function getDefaultPrefsFile() {
  return path.join(getDefaultDataDir(), 'prefs.json');
}

export function getDefaultServerCacheFile() {
  return path.join(getDefaultDataDir(), 'geoip-cache.json');
}

export function readPrefs(prefsFile) {
  try {
    const raw = fs.readFileSync(prefsFile, 'utf8');
    const parsed = JSON.parse(raw);
    return normalizePrefs(parsed);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writePrefs(prefsFile, patch = {}) {
  const current = readPrefs(prefsFile);
  const next = normalizePrefs({
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {}),
  });
  try {
    fs.mkdirSync(path.dirname(prefsFile), { recursive: true });
    const tmpFile = path.join(path.dirname(prefsFile), `.${path.basename(prefsFile)}.${process.pid}.tmp`);
    fs.writeFileSync(tmpFile, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpFile, prefsFile);
  } catch {
    // Ignore preference persistence errors.
  }
  return next;
}

export async function queryGeoIpWithCache({
  refresh = false,
  cacheFile = getDefaultServerCacheFile(),
  apiUrl = process.env.IP_CHECKER_API_URL || DEFAULT_API_URL,
  timeoutMs = 3500,
  ttlSeconds = DEFAULT_TTL_SECONDS,
  fetchImpl = globalThis.fetch,
} = {}) {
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
