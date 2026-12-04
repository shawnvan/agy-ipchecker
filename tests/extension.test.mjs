import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildExtension, ICON_SIZES } from '../scripts/build-ext.mjs';
import { createExtensionController, REFRESH_ALARM_NAME } from '../src/ext/controller.mjs';
import { fetchGeoIp, formatLocation, formatShortLocation } from '../src/lib/geoip-core.mjs';
import { normalizeExtPrefs } from '../src/lib/prefs-core.mjs';

const SAMPLE_GEO = {
  ip: '168.138.199.2',
  country: 'Japan',
  country_code: 'JP',
  region: 'Chiba',
  city: 'Inzai',
  isp: 'Oracle Cloud',
  organization: 'Oracle Corporation',
  asn: 31898,
  asn_organization: 'Oracle Corporation',
  timezone: 'Asia/Tokyo',
  offset: 32400,
  latitude: 35.8184,
  longitude: 140.1232,
};

function createMockChrome() {
  const store = new Map();
  const badgeCalls = [];
  const alarmCalls = { cleared: [], created: [] };

  return {
    store,
    badgeCalls,
    alarmCalls,
    storage: {
      async get(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of list) {
          if (store.has(k)) out[k] = store.get(k);
        }
        return out;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) {
          store.set(k, v);
        }
      },
    },
    action: {
      async setBadgeText(arg) {
        badgeCalls.push({ fn: 'setBadgeText', arg });
      },
      async setBadgeBackgroundColor(arg) {
        badgeCalls.push({ fn: 'setBadgeBackgroundColor', arg });
      },
      async setBadgeTextColor(arg) {
        badgeCalls.push({ fn: 'setBadgeTextColor', arg });
      },
      async setTitle(arg) {
        badgeCalls.push({ fn: 'setTitle', arg });
      },
    },
    alarms: {
      async clear(name) {
        alarmCalls.cleared.push(name);
      },
      create(name, info) {
        alarmCalls.created.push({ name, info });
      },
    },
  };
}

test('geoip-core and prefs-core helpers format locations and normalize extension prefs safely', async () => {
  assert.equal(formatLocation(SAMPLE_GEO), 'Inzai, Chiba, Japan');
  assert.equal(formatShortLocation(SAMPLE_GEO), 'Inzai, JP');
  assert.deepEqual(normalizeExtPrefs({ hideIp: true, showBadge: false, autoRefreshMinutes: 15 }), {
    hideIp: true,
    showBadge: false,
    autoRefreshMinutes: 15,
  });
  assert.deepEqual(normalizeExtPrefs({ autoRefreshMinutes: 999 }), {
    hideIp: false,
    showBadge: true,
    autoRefreshMinutes: 5,
  });

  let seenHeaders = null;
  const data = await fetchGeoIp('https://api.ip.sb/geoip', 1000, async (_url, init) => {
    seenHeaders = init.headers;
    return { ok: true, json: async () => SAMPLE_GEO };
  });
  assert.equal(data.ip, SAMPLE_GEO.ip);
  assert.equal(seenHeaders['User-Agent'], undefined);
});

test('extension controller handles cold fetch, TTL cache, deduplication, prefs, and error backoff', async () => {
  const mock = createMockChrome();
  let nowMs = 1_000_000;
  let fetchCalls = 0;
  let shouldFail = false;

  const controller = createExtensionController({
    storage: mock.storage,
    action: mock.action,
    alarms: mock.alarms,
    ttlSeconds: 60,
    now: () => nowMs,
    fetchImpl: async () => {
      fetchCalls += 1;
      if (shouldFail) throw new Error('offline');
      return { ok: true, json: async () => SAMPLE_GEO };
    },
  });

  // 1. Concurrent geo.get calls deduplicate into a single fetch
  const [r1, r2] = await Promise.all([
    controller.handleMessage({ type: 'geo.get' }),
    controller.handleMessage({ type: 'geo.get' }),
  ]);
  assert.equal(fetchCalls, 1);
  assert.equal(r1.geo.ip, SAMPLE_GEO.ip);
  assert.equal(r1.cached, false);
  assert.equal(r2.geo.ip, SAMPLE_GEO.ip);

  const lastBadge = mock.badgeCalls.filter((c) => c.fn === 'setBadgeText').at(-1);
  assert.equal(lastBadge.arg.text, 'JP');

  // 2. Fresh cache hit does not hit network
  nowMs += 10_000;
  const r3 = await controller.handleMessage({ type: 'geo.get' });
  assert.equal(fetchCalls, 1);
  assert.equal(r3.cached, true);

  // 3. Updating prefs updates toolbar badge, title masking, and alarms
  const prefRes = await controller.handleMessage({
    type: 'prefs.set',
    patch: { hideIp: true, showBadge: false, autoRefreshMinutes: 15 },
  });
  assert.equal(prefRes.prefs.hideIp, true);
  assert.equal(prefRes.prefs.showBadge, false);
  assert.equal(prefRes.prefs.autoRefreshMinutes, 15);
  assert.equal(mock.badgeCalls.filter((c) => c.fn === 'setBadgeText').at(-1).arg.text, '');
  assert.ok(!mock.badgeCalls.filter((c) => c.fn === 'setTitle').at(-1).arg.title.includes(SAMPLE_GEO.ip));
  assert.deepEqual(mock.alarmCalls.created.at(-1), {
    name: REFRESH_ALARM_NAME,
    info: { periodInMinutes: 15 },
  });

  // 4. Refresh error falls back to cached geo with warning
  nowMs += 70_000;
  shouldFail = true;
  const errRes = await controller.handleMessage({ type: 'geo.refresh' });
  assert.equal(fetchCalls, 2);
  assert.equal(errRes.geo.ip, SAMPLE_GEO.ip);
  assert.equal(errRes.cached, true);
  assert.ok(errRes.error.includes('使用缓存'));
});

test('interactive geo.get recovers immediately after cold initialize failure without 15s backoff lock', async () => {
  const mock = createMockChrome();
  let nowMs = 2_000_000;
  let shouldFail = true;
  let fetchCalls = 0;

  const controller = createExtensionController({
    storage: mock.storage,
    action: mock.action,
    alarms: mock.alarms,
    now: () => nowMs,
    fetchImpl: async () => {
      fetchCalls += 1;
      if (shouldFail) throw new Error('timeout');
      return { ok: true, json: async () => SAMPLE_GEO };
    },
  });

  // 1. Background initialize fails at install time (records errorAt)
  const initRes = await controller.initialize();
  assert.equal(initRes.geo, null);
  assert.ok(initRes.error.includes('timeout'));
  assert.equal(fetchCalls, 1);

  // 2. Subsequent background initialize within 15s respects backoff
  nowMs += 2000;
  const initBackoffRes = await controller.initialize();
  assert.equal(fetchCalls, 1);
  assert.equal(initBackoffRes.geo, null);

  // 3. Interactive popup open (geo.get) with no cached geo always retries and succeeds
  shouldFail = false;
  const openRes = await controller.handleMessage({ type: 'geo.get' });
  assert.equal(fetchCalls, 2);
  assert.equal(openRes.geo.ip, SAMPLE_GEO.ip);
  assert.equal(openRes.error, null);
});

test('buildExtension emits valid MV3 manifest, bundles, HTML surfaces, and PNG icons', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-ext-'));
  const res = await buildExtension({ outDir: tmpDir });

  const manifest = JSON.parse(fs.readFileSync(res.manifestPath, 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.ok(manifest.host_permissions.includes('https://api.ip.sb/*'));

  assert.ok(fs.statSync(res.backgroundPath).size > 0);
  assert.ok(fs.statSync(res.panelJsPath).size > 0);

  const popupHtml = fs.readFileSync(res.popupHtmlPath, 'utf8');
  const sidepanelHtml = fs.readFileSync(res.sidepanelHtmlPath, 'utf8');
  assert.ok(popupHtml.includes('data-surface="popup"'));
  assert.ok(sidepanelHtml.includes('data-surface="sidepanel"'));

  assert.equal(res.iconFiles.length, ICON_SIZES.length);
  for (const iconPath of res.iconFiles) {
    const buf = fs.readFileSync(iconPath);
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
