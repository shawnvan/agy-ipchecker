import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';

import {
  buildLocationParts,
  countryCodeToFlag,
  formatStatusLine,
  parseArgs,
  readCache,
  readStdinJson,
  resolveGeoIp,
  writeCacheAtomic,
} from '../scripts/statusline.mjs';

const SAMPLE_GEO = {
  ip: '168.138.199.2',
  country: 'Japan',
  country_code: 'JP',
  region: 'Chiba',
  city: 'Inzai',
  isp: 'Oracle Cloud',
  organization: 'Oracle Corporation',
};

test('countryCodeToFlag converts ISO codes and falls back safely', () => {
  assert.equal(countryCodeToFlag('JP'), '🇯🇵');
  assert.equal(countryCodeToFlag('us'), '🇺🇸');
  assert.equal(countryCodeToFlag(''), '🌐');
  assert.equal(countryCodeToFlag('JPN'), '🌐');
  assert.equal(countryCodeToFlag(null), '🌐');
});

test('buildLocationParts deduplicates identical adjacent city/region/country', () => {
  assert.deepEqual(
    buildLocationParts({ city: 'Singapore', region: 'Singapore', country: 'Singapore' }),
    ['Singapore'],
  );
  assert.deepEqual(
    buildLocationParts({ city: 'Tokyo', region: 'Tokyo', country: 'Japan' }),
    ['Tokyo', 'Japan'],
  );
  assert.deepEqual(buildLocationParts(SAMPLE_GEO), ['Inzai', 'Chiba', 'Japan']);
});

test('formatStatusLine respects flags and terminal width compaction', () => {
  assert.equal(
    formatStatusLine(SAMPLE_GEO, { noColor: true }),
    '🇯🇵 Inzai, Chiba, Japan (168.138.199.2)',
  );
  assert.equal(
    formatStatusLine(SAMPLE_GEO, { noColor: true, hideIp: true }),
    '🇯🇵 Inzai, Chiba, Japan',
  );
  assert.equal(
    formatStatusLine(SAMPLE_GEO, { noColor: true, showIsp: true }),
    '🇯🇵 Inzai, Chiba, Japan (Oracle Cloud | 168.138.199.2)',
  );
  assert.equal(
    formatStatusLine(null, { noColor: true }),
    '🌐 IP: unavailable',
  );

  const narrow = formatStatusLine(SAMPLE_GEO, { noColor: true, showIsp: true }, 38);
  assert.ok(Array.from(narrow).length <= 34, `Expected <= 34 chars, got: ${narrow}`);
  assert.ok(narrow.includes('Japan'));
});

test('parseArgs parses CLI flags and env defaults', () => {
  const opts = parseArgs(['--hide-ip', '--show-isp', '--ttl=120', '--no-color'], {});
  assert.equal(opts.hideIp, true);
  assert.equal(opts.showIsp, true);
  assert.equal(opts.ttlSeconds, 120);
  assert.equal(opts.noColor, true);
});

test('readStdinJson parses valid JSON and ignores invalid/empty input', async () => {
  const validStream = Readable.from(['{"terminal_width": 92}']);
  validStream.isTTY = false;
  assert.deepEqual(await readStdinJson(validStream), { terminal_width: 92 });

  const invalidStream = Readable.from(['not-json']);
  invalidStream.isTTY = false;
  assert.deepEqual(await readStdinJson(invalidStream), {});

  const ttyStream = Readable.from([]);
  ttyStream.isTTY = true;
  assert.deepEqual(await readStdinJson(ttyStream), {});
});

test('resolveGeoIp performs cold fetch, serves fresh cache, and triggers SWR on stale cache', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-test-'));
  const cacheFile = path.join(tmpDir, 'cache.json');
  let fetchCalls = 0;
  let spawnCalls = 0;

  const mockFetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      json: async () => SAMPLE_GEO,
    };
  };

  const baseOpts = {
    apiUrl: 'https://api.ip.sb/geoip',
    cacheFile,
    ttlSeconds: 60,
    timeoutMs: 1000,
    refresh: false,
    refreshWorker: false,
  };

  // 1. Cold fetch
  let nowMs = 1_000_000;
  const cold = await resolveGeoIp(baseOpts, {
    now: () => nowMs,
    fetchImpl: mockFetch,
    spawnRefresh: () => { spawnCalls += 1; },
  });
  assert.equal(cold.status, 'fetched');
  assert.equal(cold.data.ip, SAMPLE_GEO.ip);
  assert.equal(fetchCalls, 1);

  // 2. Fresh cache hit (no fetch, no spawn)
  nowMs += 10_000;
  const fresh = await resolveGeoIp(baseOpts, {
    now: () => nowMs,
    fetchImpl: mockFetch,
    spawnRefresh: () => { spawnCalls += 1; },
  });
  assert.equal(fresh.status, 'fresh');
  assert.equal(fetchCalls, 1);
  assert.equal(spawnCalls, 0);

  // 3. Stale cache hit (returns stale immediately, spawns background refresh)
  nowMs += 70_000;
  const stale = await resolveGeoIp(baseOpts, {
    now: () => nowMs,
    fetchImpl: mockFetch,
    spawnRefresh: () => { spawnCalls += 1; },
  });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.data.ip, SAMPLE_GEO.ip);
  assert.equal(fetchCalls, 1);
  assert.equal(spawnCalls, 1);

  // 4. Refresh worker updates cache cleanly
  await resolveGeoIp({ ...baseOpts, refreshWorker: true }, {
    now: () => nowMs + 500,
    fetchImpl: mockFetch,
  });
  assert.equal(fetchCalls, 2);
  assert.equal(readCache(cacheFile).refreshingAt, 0);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('resolveGeoIp backs off on network error without throwing', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-err-'));
  const cacheFile = path.join(tmpDir, 'cache.json');
  writeCacheAtomic(cacheFile, {});

  let fetchCalls = 0;
  const failingFetch = async () => {
    fetchCalls += 1;
    throw new Error('network down');
  };

  const opts = {
    apiUrl: 'https://api.ip.sb/geoip',
    cacheFile,
    ttlSeconds: 60,
    timeoutMs: 500,
    refresh: false,
    refreshWorker: false,
  };

  const first = await resolveGeoIp(opts, { now: () => 100_000, fetchImpl: failingFetch });
  assert.equal(first.status, 'error');
  assert.equal(first.data, null);
  assert.equal(fetchCalls, 1);

  const second = await resolveGeoIp(opts, { now: () => 102_000, fetchImpl: failingFetch });
  assert.equal(second.status, 'backoff');
  assert.equal(fetchCalls, 1);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
