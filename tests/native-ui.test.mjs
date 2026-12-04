import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  readPrefs,
  writePrefs,
} from '../src/lib/prefs.mjs';
import {
  buildInjectedSource,
  isHubTarget,
  loadNativeUiScript,
  resolveDevToolsPortFile,
} from '../src/native/cdp-host.mjs';

test('readPrefs and writePrefs persist partial preference updates safely', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-prefs-'));
  const prefsFile = path.join(tmpDir, 'prefs.json');

  assert.deepEqual(readPrefs(prefsFile), {
    hideIp: false,
    showTitlebarBadge: true,
    showComposerBadge: true,
  });

  const updated1 = writePrefs(prefsFile, { hideIp: true });
  assert.deepEqual(updated1, {
    hideIp: true,
    showTitlebarBadge: true,
    showComposerBadge: true,
  });

  const updated2 = writePrefs(prefsFile, { showComposerBadge: false });
  assert.deepEqual(updated2, {
    hideIp: true,
    showTitlebarBadge: true,
    showComposerBadge: false,
  });
  assert.deepEqual(readPrefs(prefsFile), updated2);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('resolveDevToolsPortFile handles platform defaults and env overrides', () => {
  assert.equal(
    resolveDevToolsPortFile({
      env: { ANTIGRAVITY_CDP_PORT_FILE: '/custom/DevToolsActivePort' },
      platform: 'darwin',
      home: '/Users/alice',
    }),
    '/custom/DevToolsActivePort',
  );
  assert.equal(
    resolveDevToolsPortFile({
      env: {},
      platform: 'darwin',
      home: '/Users/alice',
    }),
    '/Users/alice/Library/Application Support/Antigravity/DevToolsActivePort',
  );
  assert.equal(
    resolveDevToolsPortFile({
      env: { APPDATA: 'C:\\Users\\Alice\\AppData\\Roaming' },
      platform: 'win32',
      home: 'C:\\Users\\Alice',
    }),
    'C:\\Users\\Alice\\AppData\\Roaming\\Antigravity\\DevToolsActivePort',
  );
});

test('isHubTarget matches Antigravity loopback pages and rejects unrelated targets', () => {
  assert.equal(
    isHubTarget({
      type: 'page',
      title: 'agy-ipchecker - Antigravity',
      url: 'https://127.0.0.1:51234/c/conv-123',
    }),
    true,
  );
  assert.equal(
    isHubTarget({
      type: 'page',
      title: 'Custom',
      url: 'https://localhost:51234/customizations',
    }),
    true,
  );
  assert.equal(
    isHubTarget({
      type: 'iframe',
      title: 'Antigravity',
      url: 'https://127.0.0.1:51234/',
    }),
    false,
  );
  assert.equal(
    isHubTarget({
      type: 'page',
      title: 'Antigravity',
      url: 'https://example.com/',
    }),
    false,
  );
});

test('loadNativeUiScript and buildInjectedSource produce valid guarded script', () => {
  const root = path.resolve('.');
  const bundle = loadNativeUiScript(root);
  assert.ok(bundle.code.includes('__agyIpChecker'));
  assert.ok(bundle.bundleHash.length === 16);

  const injected = buildInjectedSource({
    origin: 'https://127.0.0.1:51234',
    bundleCode: bundle.code,
    bundleHash: bundle.bundleHash,
    initialState: { geo: null, prefs: { hideIp: false, showTitlebarBadge: true, showComposerBadge: true } },
  });
  assert.ok(injected.includes('https://127.0.0.1:51234'));
  assert.ok(injected.includes(bundle.bundleHash));
});
