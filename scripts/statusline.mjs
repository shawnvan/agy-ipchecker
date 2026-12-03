#!/usr/bin/env node

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ANSI,
  buildLocationParts,
  countryCodeToFlag,
  DEFAULT_API_URL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TTL_SECONDS,
  fetchGeoIp,
  getDefaultCacheFile,
  readCache,
  resolveGeoIp as resolveGeoIpBase,
  writeCacheAtomic,
} from '../src/lib/geoip.mjs';

export {
  buildLocationParts,
  countryCodeToFlag,
  fetchGeoIp,
  getDefaultCacheFile,
  readCache,
  writeCacheAtomic,
};

const STDIN_READ_TIMEOUT_MS = 80;

export function parseArgs(argv = process.argv.slice(2), env = process.env) {
  const options = {
    apiUrl: env.IP_CHECKER_API_URL || DEFAULT_API_URL,
    cacheFile: env.IP_CHECKER_CACHE_FILE || getDefaultCacheFile(),
    ttlSeconds: parsePositiveNumber(env.IP_CHECKER_TTL, DEFAULT_TTL_SECONDS),
    timeoutMs: parsePositiveNumber(env.IP_CHECKER_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    hideIp: env.IP_CHECKER_HIDE_IP === '1' || env.IP_CHECKER_HIDE_IP === 'true',
    showIsp: env.IP_CHECKER_SHOW_ISP === '1' || env.IP_CHECKER_SHOW_ISP === 'true',
    noColor: Boolean(env.NO_COLOR),
    refresh: false,
    refreshWorker: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--hide-ip' || arg === '--no-ip') {
      options.hideIp = true;
    } else if (arg === '--show-ip') {
      options.hideIp = false;
    } else if (arg === '--show-isp') {
      options.showIsp = true;
    } else if (arg === '--no-color') {
      options.noColor = true;
    } else if (arg === '--refresh') {
      options.refresh = true;
    } else if (arg === '--refresh-worker') {
      options.refreshWorker = true;
    } else if (arg === '--ttl' && i + 1 < argv.length) {
      options.ttlSeconds = parsePositiveNumber(argv[++i], options.ttlSeconds);
    } else if (arg.startsWith('--ttl=')) {
      options.ttlSeconds = parsePositiveNumber(arg.slice(6), options.ttlSeconds);
    } else if (arg === '--timeout' && i + 1 < argv.length) {
      options.timeoutMs = parsePositiveNumber(argv[++i], options.timeoutMs);
    } else if (arg.startsWith('--timeout=')) {
      options.timeoutMs = parsePositiveNumber(arg.slice(10), options.timeoutMs);
    } else if (arg === '--cache-file' && i + 1 < argv.length) {
      options.cacheFile = argv[++i];
    } else if (arg.startsWith('--cache-file=')) {
      options.cacheFile = arg.slice(13);
    } else if (arg === '--api-url' && i + 1 < argv.length) {
      options.apiUrl = argv[++i];
    } else if (arg.startsWith('--api-url=')) {
      options.apiUrl = arg.slice(10);
    }
  }

  return options;
}

function parsePositiveNumber(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function truncatePlain(str, maxWidth) {
  if (!maxWidth || maxWidth <= 0) return str;
  const chars = Array.from(str);
  if (chars.length <= maxWidth) return str;
  if (maxWidth <= 1) return chars.slice(0, maxWidth).join('');
  return `${chars.slice(0, maxWidth - 1).join('')}…`;
}

export function formatStatusLine(geo, options = {}, terminalWidth = 0) {
  const { hideIp = false, showIsp = false, noColor = false } = options;
  if (!geo || typeof geo !== 'object') {
    const text = '🌐 IP: unavailable';
    return noColor ? text : `${ANSI.dim}${text}${ANSI.reset}`;
  }

  const flag = countryCodeToFlag(geo.country_code);
  const ispText = showIsp ? String(geo.isp || geo.organization || '').trim() : '';
  const ipText = !hideIp && geo.ip ? String(geo.ip).trim() : '';
  const maxWidth = terminalWidth > 0 ? Math.max(20, terminalWidth - 4) : 0;

  const variants = [
    { includeCity: true, includeRegion: true, includeIsp: Boolean(ispText), includeIp: Boolean(ipText) },
    { includeCity: true, includeRegion: true, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: true, includeRegion: false, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: false, includeRegion: false, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: false, includeRegion: false, includeIsp: false, includeIp: false },
  ];

  const renderVariant = (variant) => {
    const parts = buildLocationParts(geo, variant);
    const location = parts.length > 0 ? parts.join(', ') : (geo.country_code || 'Unknown');
    const extras = [];
    if (variant.includeIsp && ispText) extras.push(ispText);
    if (variant.includeIp && ipText) extras.push(ipText);

    const plain = extras.length > 0
      ? `${flag} ${location} (${extras.join(' | ')})`
      : `${flag} ${location}`;

    if (noColor) {
      return plain;
    }

    const coloredLocation = `${ANSI.cyan}${location}${ANSI.reset}`;
    if (extras.length === 0) {
      return `${flag} ${coloredLocation}`;
    }
    return `${flag} ${coloredLocation} ${ANSI.dim}(${extras.join(' | ')})${ANSI.reset}`;
  };

  for (const variant of variants) {
    const candidate = renderVariant(variant);
    if (!maxWidth || Array.from(stripAnsi(candidate)).length <= maxWidth) {
      return candidate;
    }
  }

  const fallbackPlain = truncatePlain(stripAnsi(renderVariant(variants[variants.length - 1])), maxWidth);
  return noColor ? fallbackPlain : `${ANSI.cyan}${fallbackPlain}${ANSI.reset}`;
}

export async function readStdinJson(stdinStream = process.stdin, maxWaitMs = STDIN_READ_TIMEOUT_MS) {
  if (!stdinStream || stdinStream.isTTY) {
    return {};
  }

  return new Promise((resolve) => {
    let raw = '';
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stdinStream.removeListener('data', onData);
      stdinStream.removeListener('end', onEnd);
      stdinStream.removeListener('error', onError);
      try {
        stdinStream.pause();
      } catch {
        // Ignore pause errors on closed streams.
      }
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        resolve({});
      }
    };

    const onData = (chunk) => {
      raw += String(chunk);
      if (raw.length > 65_536) {
        finish();
      }
    };
    const onEnd = () => finish();
    const onError = () => finish();

    const timer = setTimeout(finish, maxWaitMs);
    timer.unref?.();

    stdinStream.setEncoding?.('utf8');
    stdinStream.on('data', onData);
    stdinStream.on('end', onEnd);
    stdinStream.on('error', onError);
    stdinStream.resume?.();
  });
}

export function resolveGeoIp(options, deps = {}) {
  return resolveGeoIpBase(options, {
    ...deps,
    scriptPath: fileURLToPath(import.meta.url),
  });
}

function printHelp() {
  process.stdout.write(
    [
      'Usage: statusline.mjs [options]',
      '',
      'Options:',
      '  --hide-ip            Hide the public IP address and show only location',
      '  --show-isp           Include ISP/organization name',
      '  --ttl <seconds>      Cache TTL in seconds (default: 60)',
      '  --timeout <ms>       HTTP timeout in milliseconds (default: 2500)',
      '  --refresh            Bypass cache and fetch immediately',
      '  --no-color           Disable ANSI colors',
      '  --cache-file <path>  Override cache JSON path',
      '  --api-url <url>      Override GeoIP API URL (default: https://api.ip.sb/geoip)',
      '  -h, --help           Show this help message',
      '',
    ].join('\n'),
  );
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return;
  }

  const [stdinPayload, geoResult] = await Promise.all([
    options.refreshWorker ? Promise.resolve({}) : readStdinJson(),
    resolveGeoIp(options),
  ]);

  if (options.refreshWorker) {
    return;
  }

  const terminalWidth = Number(stdinPayload?.terminal_width) || 0;
  const line = formatStatusLine(geoResult.data, options, terminalWidth);
  process.stdout.write(`${line}\n`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch(() => {
    // Never exit non-zero: Antigravity CLI disables statusLine after 30 consecutive failures.
    process.stdout.write('🌐 IP: unavailable\n');
  });
}
