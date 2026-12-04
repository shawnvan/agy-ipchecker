#!/usr/bin/env node

// scripts/statusline.mjs
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// src/lib/geoip.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// src/lib/geoip-core.mjs
var DEFAULT_API_URL = "https://api.ip.sb/geoip";
var DEFAULT_TTL_SECONDS = 60;
var DEFAULT_TIMEOUT_MS = 2500;
var ERROR_BACKOFF_MS = 15e3;
var REFRESH_LOCK_MS = 1e4;
function countryCodeToFlag(countryCode) {
  if (typeof countryCode !== "string") return "\u{1F310}";
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "\u{1F310}";
  const offset = 127462 - 65;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}
function buildLocationParts(geo, { includeCity = true, includeRegion = true } = {}) {
  if (!geo || typeof geo !== "object") return [];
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
async function fetchGeoIp(apiUrl, timeoutMs, fetchImpl = globalThis.fetch, options = {}) {
  if (typeof fetchImpl !== "function") {
    throw new Error("fetch is not available in this runtime");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`\u8BF7\u6C42\u8D85\u65F6 (${timeoutMs}ms)`)), timeoutMs);
  timer.unref?.();
  const headers = {
    Accept: "application/json"
  };
  if (options.userAgent) {
    headers["User-Agent"] = options.userAgent;
  }
  try {
    const response = await fetchImpl(apiUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!data || typeof data !== "object" || !data.ip && !data.country && !data.country_code) {
      throw new Error("Unexpected GeoIP response payload");
    }
    return data;
  } catch (err) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason;
      throw reason instanceof Error ? reason : new Error(`\u8BF7\u6C42\u8D85\u65F6 (${timeoutMs}ms)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// src/lib/geoip.mjs
var ANSI = {
  reset: "\x1B[0m",
  dim: "\x1B[2m",
  cyan: "\x1B[36m",
  green: "\x1B[32m",
  yellow: "\x1B[33m"
};
function getDefaultCacheFile() {
  return path.join(os.homedir(), ".cache", "agy-ipchecker", "geoip-cache.json");
}
function readCache(cacheFile) {
  try {
    const content = fs.readFileSync(cacheFile, "utf8");
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function writeCacheAtomic(cacheFile, payload) {
  try {
    const dir = path.dirname(cacheFile);
    fs.mkdirSync(dir, { recursive: true });
    const tmpFile = path.join(dir, `.${path.basename(cacheFile)}.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmpFile, JSON.stringify(payload), "utf8");
    fs.renameSync(tmpFile, cacheFile);
  } catch {
  }
}
async function fetchGeoIp2(apiUrl, timeoutMs, fetchImpl = globalThis.fetch) {
  return fetchGeoIp(apiUrl, timeoutMs, fetchImpl, {
    userAgent: "agy-ipchecker/1.0"
  });
}
function spawnBackgroundRefresh(scriptPath, options) {
  const args = [
    scriptPath,
    "--refresh-worker",
    "--cache-file",
    options.cacheFile,
    "--api-url",
    options.apiUrl,
    "--timeout",
    String(options.timeoutMs)
  ];
  try {
    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: "ignore"
    });
    child.unref();
  } catch {
  }
}
async function resolveGeoIp(options, deps = {}) {
  const now = (deps.now || Date.now)();
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const triggerBackgroundRefresh = deps.spawnRefresh || ((opts) => {
    if (deps.scriptPath) {
      spawnBackgroundRefresh(deps.scriptPath, opts);
    }
  });
  const cache = readCache(options.cacheFile);
  const ttlMs = options.ttlSeconds * 1e3;
  const hasData = Boolean(cache.data && typeof cache.data === "object");
  const isFresh = hasData && typeof cache.fetchedAt === "number" && now - cache.fetchedAt < ttlMs;
  if (options.refreshWorker) {
    try {
      const data = await fetchGeoIp2(options.apiUrl, options.timeoutMs, fetchImpl);
      writeCacheAtomic(options.cacheFile, {
        fetchedAt: now,
        errorAt: 0,
        refreshingAt: 0,
        data
      });
    } catch {
      writeCacheAtomic(options.cacheFile, {
        ...cache,
        errorAt: now,
        refreshingAt: 0
      });
    }
    return { status: "worker", data: null };
  }
  if (!options.refresh && isFresh) {
    return { status: "fresh", data: cache.data };
  }
  if (!options.refresh && hasData) {
    const lockActive = typeof cache.refreshingAt === "number" && now - cache.refreshingAt < REFRESH_LOCK_MS;
    const inBackoff = typeof cache.errorAt === "number" && now - cache.errorAt < ERROR_BACKOFF_MS;
    if (!lockActive && !inBackoff) {
      writeCacheAtomic(options.cacheFile, { ...cache, refreshingAt: now });
      triggerBackgroundRefresh(options);
    }
    return { status: "stale", data: cache.data };
  }
  if (!options.refresh && typeof cache.errorAt === "number" && now - cache.errorAt < ERROR_BACKOFF_MS) {
    return { status: "backoff", data: null };
  }
  try {
    const data = await fetchGeoIp2(options.apiUrl, options.timeoutMs, fetchImpl);
    writeCacheAtomic(options.cacheFile, {
      fetchedAt: now,
      errorAt: 0,
      refreshingAt: 0,
      data
    });
    return { status: "fetched", data };
  } catch {
    writeCacheAtomic(options.cacheFile, {
      ...cache,
      errorAt: now,
      refreshingAt: 0
    });
    return { status: "error", data: hasData ? cache.data : null };
  }
}

// scripts/statusline.mjs
var STDIN_READ_TIMEOUT_MS = 80;
function parseArgs(argv = process.argv.slice(2), env = process.env) {
  const options = {
    apiUrl: env.IP_CHECKER_API_URL || DEFAULT_API_URL,
    cacheFile: env.IP_CHECKER_CACHE_FILE || getDefaultCacheFile(),
    ttlSeconds: parsePositiveNumber(env.IP_CHECKER_TTL, DEFAULT_TTL_SECONDS),
    timeoutMs: parsePositiveNumber(env.IP_CHECKER_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    hideIp: env.IP_CHECKER_HIDE_IP === "1" || env.IP_CHECKER_HIDE_IP === "true",
    showIsp: env.IP_CHECKER_SHOW_ISP === "1" || env.IP_CHECKER_SHOW_ISP === "true",
    noColor: Boolean(env.NO_COLOR),
    refresh: false,
    refreshWorker: false,
    help: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--hide-ip" || arg === "--no-ip") {
      options.hideIp = true;
    } else if (arg === "--show-ip") {
      options.hideIp = false;
    } else if (arg === "--show-isp") {
      options.showIsp = true;
    } else if (arg === "--no-color") {
      options.noColor = true;
    } else if (arg === "--refresh") {
      options.refresh = true;
    } else if (arg === "--refresh-worker") {
      options.refreshWorker = true;
    } else if (arg === "--ttl" && i + 1 < argv.length) {
      options.ttlSeconds = parsePositiveNumber(argv[++i], options.ttlSeconds);
    } else if (arg.startsWith("--ttl=")) {
      options.ttlSeconds = parsePositiveNumber(arg.slice(6), options.ttlSeconds);
    } else if (arg === "--timeout" && i + 1 < argv.length) {
      options.timeoutMs = parsePositiveNumber(argv[++i], options.timeoutMs);
    } else if (arg.startsWith("--timeout=")) {
      options.timeoutMs = parsePositiveNumber(arg.slice(10), options.timeoutMs);
    } else if (arg === "--cache-file" && i + 1 < argv.length) {
      options.cacheFile = argv[++i];
    } else if (arg.startsWith("--cache-file=")) {
      options.cacheFile = arg.slice(13);
    } else if (arg === "--api-url" && i + 1 < argv.length) {
      options.apiUrl = argv[++i];
    } else if (arg.startsWith("--api-url=")) {
      options.apiUrl = arg.slice(10);
    }
  }
  return options;
}
function parsePositiveNumber(raw, fallback) {
  if (raw === void 0 || raw === null || raw === "") return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}
function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, "");
}
function truncatePlain(str, maxWidth) {
  if (!maxWidth || maxWidth <= 0) return str;
  const chars = Array.from(str);
  if (chars.length <= maxWidth) return str;
  if (maxWidth <= 1) return chars.slice(0, maxWidth).join("");
  return `${chars.slice(0, maxWidth - 1).join("")}\u2026`;
}
function formatStatusLine(geo, options = {}, terminalWidth = 0) {
  const { hideIp = false, showIsp = false, noColor = false } = options;
  if (!geo || typeof geo !== "object") {
    const text = "\u{1F310} IP: unavailable";
    return noColor ? text : `${ANSI.dim}${text}${ANSI.reset}`;
  }
  const flag = countryCodeToFlag(geo.country_code);
  const ispText = showIsp ? String(geo.isp || geo.organization || "").trim() : "";
  const ipText = !hideIp && geo.ip ? String(geo.ip).trim() : "";
  const maxWidth = terminalWidth > 0 ? Math.max(20, terminalWidth - 4) : 0;
  const variants = [
    { includeCity: true, includeRegion: true, includeIsp: Boolean(ispText), includeIp: Boolean(ipText) },
    { includeCity: true, includeRegion: true, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: true, includeRegion: false, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: false, includeRegion: false, includeIsp: false, includeIp: Boolean(ipText) },
    { includeCity: false, includeRegion: false, includeIsp: false, includeIp: false }
  ];
  const renderVariant = (variant) => {
    const parts = buildLocationParts(geo, variant);
    const location = parts.length > 0 ? parts.join(", ") : geo.country_code || "Unknown";
    const extras = [];
    if (variant.includeIsp && ispText) extras.push(ispText);
    if (variant.includeIp && ipText) extras.push(ipText);
    const plain = extras.length > 0 ? `${flag} ${location} (${extras.join(" | ")})` : `${flag} ${location}`;
    if (noColor) {
      return plain;
    }
    const coloredLocation = `${ANSI.cyan}${location}${ANSI.reset}`;
    if (extras.length === 0) {
      return `${flag} ${coloredLocation}`;
    }
    return `${flag} ${coloredLocation} ${ANSI.dim}(${extras.join(" | ")})${ANSI.reset}`;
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
async function readStdinJson(stdinStream = process.stdin, maxWaitMs = STDIN_READ_TIMEOUT_MS) {
  if (!stdinStream || stdinStream.isTTY) {
    return {};
  }
  return new Promise((resolve) => {
    let raw = "";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stdinStream.removeListener("data", onData);
      stdinStream.removeListener("end", onEnd);
      stdinStream.removeListener("error", onError);
      try {
        stdinStream.pause();
      } catch {
      }
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === "object" ? parsed : {});
      } catch {
        resolve({});
      }
    };
    const onData = (chunk) => {
      raw += String(chunk);
      if (raw.length > 65536) {
        finish();
      }
    };
    const onEnd = () => finish();
    const onError = () => finish();
    const timer = setTimeout(finish, maxWaitMs);
    timer.unref?.();
    stdinStream.setEncoding?.("utf8");
    stdinStream.on("data", onData);
    stdinStream.on("end", onEnd);
    stdinStream.on("error", onError);
    stdinStream.resume?.();
  });
}
function resolveGeoIp2(options, deps = {}) {
  return resolveGeoIp(options, {
    ...deps,
    scriptPath: fileURLToPath(import.meta.url)
  });
}
function printHelp() {
  process.stdout.write(
    [
      "Usage: statusline.mjs [options]",
      "",
      "Options:",
      "  --hide-ip            Hide the public IP address and show only location",
      "  --show-isp           Include ISP/organization name",
      "  --ttl <seconds>      Cache TTL in seconds (default: 60)",
      "  --timeout <ms>       HTTP timeout in milliseconds (default: 2500)",
      "  --refresh            Bypass cache and fetch immediately",
      "  --no-color           Disable ANSI colors",
      "  --cache-file <path>  Override cache JSON path",
      "  --api-url <url>      Override GeoIP API URL (default: https://api.ip.sb/geoip)",
      "  -h, --help           Show this help message",
      ""
    ].join("\n")
  );
}
async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return;
  }
  const [stdinPayload, geoResult] = await Promise.all([
    options.refreshWorker ? Promise.resolve({}) : readStdinJson(),
    resolveGeoIp2(options)
  ]);
  if (options.refreshWorker) {
    return;
  }
  const terminalWidth = Number(stdinPayload?.terminal_width) || 0;
  const line = formatStatusLine(geoResult.data, options, terminalWidth);
  process.stdout.write(`${line}
`);
}
var isMain = process.argv[1] && path2.resolve(process.argv[1]) === path2.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch(() => {
    process.stdout.write("\u{1F310} IP: unavailable\n");
  });
}
export {
  buildLocationParts,
  countryCodeToFlag,
  fetchGeoIp2 as fetchGeoIp,
  formatStatusLine,
  getDefaultCacheFile,
  main,
  parseArgs,
  readCache,
  readStdinJson,
  resolveGeoIp2 as resolveGeoIp,
  writeCacheAtomic
};
