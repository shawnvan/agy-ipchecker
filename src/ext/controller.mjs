import {
  countryCodeToFlag,
  DEFAULT_API_URL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TTL_SECONDS,
  ERROR_BACKOFF_MS,
  fetchGeoIp,
  formatLocation,
} from '../lib/geoip-core.mjs';
import {
  DEFAULT_EXT_PREFS,
  normalizeExtPrefs,
} from '../lib/prefs-core.mjs';

export const CACHE_STORAGE_KEY = 'ipCheckerCache';
export const PREFS_STORAGE_KEY = 'ipCheckerPrefs';
export const REFRESH_ALARM_NAME = 'ip-checker-auto-refresh';

/** Create a storage-backed extension controller shared by the MV3 service worker and tests. */
export function createExtensionController({
  storage,
  action,
  alarms,
  apiUrl = DEFAULT_API_URL,
  ttlSeconds = DEFAULT_TTL_SECONDS,
  timeoutMs = 8000,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  onStateUpdated = null,
} = {}) {
  let inFlight = null;

  async function readStore() {
    const raw = await storage.get([CACHE_STORAGE_KEY, PREFS_STORAGE_KEY]);
    const cache = raw?.[CACHE_STORAGE_KEY] && typeof raw[CACHE_STORAGE_KEY] === 'object'
      ? raw[CACHE_STORAGE_KEY]
      : {};
    const prefs = normalizeExtPrefs(raw?.[PREFS_STORAGE_KEY] || DEFAULT_EXT_PREFS);
    return { cache, prefs };
  }

  function buildSnapshot({ cache, prefs, cached, error = null, loading = false }) {
    const hasGeo = Boolean(cache?.data && typeof cache.data === 'object');
    return {
      geo: hasGeo ? cache.data : null,
      fetchedAt: typeof cache?.fetchedAt === 'number' ? cache.fetchedAt : 0,
      cached: Boolean(cached && hasGeo),
      loading: Boolean(loading),
      error: error || null,
      prefs,
    };
  }

  async function syncBrowserAction(snapshot) {
    if (!action) return;
    const { geo, cached, error, prefs } = snapshot;

    let badgeText = '';
    if (prefs.showBadge) {
      if (geo?.country_code) {
        badgeText = String(geo.country_code).trim().toUpperCase().slice(0, 4);
      } else if (error) {
        badgeText = 'ERR';
      }
    }

    let badgeColor = '#64748b';
    if (error) badgeColor = '#d97706';
    else if (cached) badgeColor = '#2563eb';
    else if (geo) badgeColor = '#16a34a';

    let title = 'IP Checker · 点击查询当前公网 IP';
    if (geo) {
      const flag = countryCodeToFlag(geo.country_code);
      const location = formatLocation(geo, 'Unknown');
      const ipSegment = prefs.hideIp || !geo.ip ? '' : ` (${geo.ip})`;
      const statusLabel = error ? '缓存/刷新失败' : (cached ? '缓存' : '实时');
      title = `${flag} ${location}${ipSegment} · ${statusLabel}`;
    } else if (error) {
      title = `IP Checker · 查询失败: ${error}`;
    }

    try {
      await action.setBadgeText({ text: badgeText });
      await action.setBadgeBackgroundColor({ color: badgeColor });
      if (typeof action.setBadgeTextColor === 'function') {
        await action.setBadgeTextColor({ color: '#ffffff' });
      }
      await action.setTitle({ title });
    } catch {
      // Ignore transient toolbar API errors during browser shutdown/startup.
    }
  }

  async function syncAlarm(autoRefreshMinutes) {
    if (!alarms) return;
    try {
      await alarms.clear(REFRESH_ALARM_NAME);
      if (autoRefreshMinutes > 0) {
        alarms.create(REFRESH_ALARM_NAME, { periodInMinutes: autoRefreshMinutes });
      }
    } catch {
      // Ignore alarm errors in restricted environments.
    }
  }

  function emitSnapshot(snapshot) {
    if (typeof onStateUpdated === 'function') {
      try {
        onStateUpdated(snapshot);
      } catch {
        // Ignore broadcast listener failures.
      }
    }
  }

  async function getState() {
    const { cache, prefs } = await readStore();
    const snapshot = buildSnapshot({ cache, prefs, cached: true });
    await syncBrowserAction(snapshot);
    return snapshot;
  }

  async function refreshState({ refresh = false, respectBackoff = false } = {}) {
    const currentNow = now();
    const { cache, prefs } = await readStore();
    const hasGeo = Boolean(cache.data && typeof cache.data === 'object');
    const ttlMs = ttlSeconds * 1000;
    const isFresh = hasGeo && typeof cache.fetchedAt === 'number' && currentNow - cache.fetchedAt < ttlMs;

    if (!refresh && isFresh) {
      const snapshot = buildSnapshot({ cache, prefs, cached: true });
      await syncBrowserAction(snapshot);
      return snapshot;
    }

    // Only suppress background/cached retries during backoff; interactive opens with no cached data always attempt a fetch.
    const shouldBackoff = !refresh && (respectBackoff || hasGeo);
    const inBackoff = shouldBackoff && typeof cache.errorAt === 'number' && currentNow - cache.errorAt < ERROR_BACKOFF_MS;
    if (inBackoff) {
      const snapshot = buildSnapshot({
        cache,
        prefs,
        cached: true,
        error: hasGeo ? '刷新失败（使用缓存）' : (cache.lastError || '查询失败，请稍后重试'),
      });
      await syncBrowserAction(snapshot);
      return snapshot;
    }

    if (inFlight) {
      return inFlight;
    }

    inFlight = (async () => {
      const fetchNow = now();
      try {
        const data = await fetchGeoIp(apiUrl, timeoutMs || DEFAULT_TIMEOUT_MS, fetchImpl);
        const nextCache = {
          data,
          fetchedAt: fetchNow,
          errorAt: 0,
          lastError: null,
        };
        await storage.set({ [CACHE_STORAGE_KEY]: nextCache });
        const latest = await readStore();
        const snapshot = buildSnapshot({ cache: nextCache, prefs: latest.prefs, cached: false });
        await syncBrowserAction(snapshot);
        emitSnapshot(snapshot);
        return snapshot;
      } catch (err) {
        const latest = await readStore();
        const prevCache = latest.cache;
        const msg = err?.message || '网络请求失败';
        const nextCache = {
          ...prevCache,
          errorAt: fetchNow,
          lastError: msg,
        };
        await storage.set({ [CACHE_STORAGE_KEY]: nextCache });
        const snapshot = buildSnapshot({
          cache: nextCache,
          prefs: latest.prefs,
          cached: Boolean(prevCache?.data),
          error: prevCache?.data ? `刷新失败（使用缓存）：${msg}` : `查询 ip.sb 失败: ${msg}`,
        });
        await syncBrowserAction(snapshot);
        emitSnapshot(snapshot);
        return snapshot;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  async function updatePrefs(patch = {}) {
    const { cache, prefs: current } = await readStore();
    const nextPrefs = normalizeExtPrefs({
      ...current,
      ...(patch && typeof patch === 'object' ? patch : {}),
    });
    await storage.set({ [PREFS_STORAGE_KEY]: nextPrefs });

    if (nextPrefs.autoRefreshMinutes !== current.autoRefreshMinutes) {
      await syncAlarm(nextPrefs.autoRefreshMinutes);
    }

    const snapshot = buildSnapshot({ cache, prefs: nextPrefs, cached: Boolean(cache?.data) });
    await syncBrowserAction(snapshot);
    emitSnapshot(snapshot);
    return snapshot;
  }

  async function initialize() {
    const { prefs } = await readStore();
    await syncAlarm(prefs.autoRefreshMinutes);
    return refreshState({ refresh: false, respectBackoff: true });
  }

  async function handleMessage(message) {
    if (!message || typeof message !== 'object') {
      return { error: 'Invalid message' };
    }
    if (message.type === 'geo.get') {
      return refreshState({ refresh: false });
    }
    if (message.type === 'geo.refresh') {
      return refreshState({ refresh: true });
    }
    if (message.type === 'prefs.set') {
      return updatePrefs(message.patch || {});
    }
    if (message.type === 'state.snapshot') {
      return getState();
    }
    return { error: `Unknown message type: ${message.type}` };
  }

  return {
    getState,
    refreshState,
    updatePrefs,
    initialize,
    handleMessage,
    syncBrowserAction,
  };
}
