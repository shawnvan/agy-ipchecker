export const DEFAULT_API_URL = 'https://api.ip.sb/geoip';
export const DEFAULT_TTL_SECONDS = 60;
export const DEFAULT_TIMEOUT_MS = 2500;
export const ERROR_BACKOFF_MS = 15_000;
export const REFRESH_LOCK_MS = 10_000;

/** Convert an ISO 3166-1 alpha-2 country code into a flag emoji. */
export function countryCodeToFlag(countryCode) {
  if (typeof countryCode !== 'string') return '🌐';
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  const offset = 0x1f1e6 - 65;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}

/** Build deduplicated location parts from a GeoIP record. */
export function buildLocationParts(geo, { includeCity = true, includeRegion = true } = {}) {
  if (!geo || typeof geo !== 'object') return [];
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

/** Format a human-readable location string from a GeoIP payload. */
export function formatLocation(geo, fallback = '未知位置') {
  if (!geo) return fallback;
  return buildLocationParts(geo).join(', ') || geo.country_code || fallback;
}

/** Format a compact city/country string for narrow badges. */
export function formatShortLocation(geo) {
  if (!geo) return 'IP';
  const city = geo.city ? String(geo.city).trim() : '';
  const country = geo.country_code
    ? String(geo.country_code).trim().toUpperCase()
    : (geo.country ? String(geo.country).trim() : '');
  if (city && country) return `${city}, ${country}`;
  return city || country || 'IP';
}

/** Fetch public GeoIP JSON from ip.sb (safe for both Node.js and browser runtimes). */
export async function fetchGeoIp(apiUrl, timeoutMs, fetchImpl = globalThis.fetch, options = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available in this runtime');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`请求超时 (${timeoutMs}ms)`)), timeoutMs);
  timer.unref?.();

  const headers = {
    Accept: 'application/json',
  };
  if (options.userAgent) {
    headers['User-Agent'] = options.userAgent;
  }

  try {
    const response = await fetchImpl(apiUrl, {
      method: 'GET',
      headers,
      cache: 'no-store',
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
  } catch (err) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason;
      throw reason instanceof Error ? reason : new Error(`请求超时 (${timeoutMs}ms)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
