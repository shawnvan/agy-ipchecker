import { buildLocationParts, countryCodeToFlag } from './geoip-core.mjs';

export const DEFAULT_PREFS = {
  hideIp: false,
  showTitlebarBadge: true,
  showComposerBadge: true,
};

export const DEFAULT_EXT_PREFS = {
  hideIp: false,
  showBadge: true,
  autoRefreshMinutes: 5,
};

const VALID_REFRESH_MINUTES = new Set([0, 1, 5, 15, 30]);

export function normalizePrefs(raw) {
  return {
    hideIp: Boolean(raw?.hideIp),
    showTitlebarBadge: raw?.showTitlebarBadge !== false,
    showComposerBadge: raw?.showComposerBadge !== false,
  };
}

/** Normalize Chrome/Edge extension preferences with safe defaults. */
export function normalizeExtPrefs(raw) {
  const minutesNum = Number(raw?.autoRefreshMinutes);
  const autoRefreshMinutes = VALID_REFRESH_MINUTES.has(minutesNum)
    ? minutesNum
    : DEFAULT_EXT_PREFS.autoRefreshMinutes;
  return {
    hideIp: Boolean(raw?.hideIp),
    showBadge: raw?.showBadge !== false,
    autoRefreshMinutes,
  };
}

export function formatPlainSummary(geo, prefs = {}) {
  if (!geo) return 'Unable to query IP geolocation from ip.sb.';
  const flag = countryCodeToFlag(geo.country_code);
  const location = buildLocationParts(geo).join(', ') || geo.country_code || 'Unknown';
  const isp = geo.isp || geo.organization || '';
  const ipPart = prefs.hideIp ? '[IP hidden]' : (geo.ip || 'unknown IP');
  const details = [ipPart, isp, geo.timezone].filter(Boolean).join(' | ');
  return `${flag} ${location} (${details})`;
}
