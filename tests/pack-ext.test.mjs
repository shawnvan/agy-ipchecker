import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { packCrx3, packageArtifacts } from '../scripts/pack-ext.mjs';

test('packageArtifacts produces valid Chrome/Edge ZIP, CRX3, and Antigravity plugin ZIP', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-pack-'));
  try {
    const res = await packageArtifacts({ outDir: tmpDir });

    assert.equal(fs.existsSync(res.extZipPath), true);
    assert.equal(fs.existsSync(res.extCrxPath), true);
    assert.equal(fs.existsSync(res.pluginZipPath), true);

    // Verify extension ZIP integrity and root manifest.json
    execFileSync('unzip', ['-tq', res.extZipPath], { stdio: 'pipe' });
    const zipListing = execFileSync('unzip', ['-Z1', res.extZipPath], { encoding: 'utf8' });
    assert.ok(zipListing.split('\n').includes('manifest.json'), 'manifest.json must be at ZIP root');
    assert.ok(zipListing.split('\n').includes('sidepanel.html'), 'sidepanel.html must be present');

    // Verify CRX3 header magic, version, header length, and embedded ZIP payload
    const crxBuf = fs.readFileSync(res.extCrxPath);
    assert.equal(crxBuf.subarray(0, 4).toString('ascii'), 'Cr24');
    assert.equal(crxBuf.readUInt32LE(4), 3);
    const headerLen = crxBuf.readUInt32LE(8);
    assert.ok(headerLen > 64 && headerLen < 4096);
    const zipOffset = 12 + headerLen;
    assert.equal(crxBuf.subarray(zipOffset, zipOffset + 4).toString('hex'), '504b0304');
    assert.deepEqual(crxBuf.subarray(zipOffset), fs.readFileSync(res.extZipPath));

    // Verify plugin ZIP integrity
    execFileSync('unzip', ['-tq', res.pluginZipPath], { stdio: 'pipe' });
    const pluginListing = execFileSync('unzip', ['-Z1', res.pluginZipPath], { encoding: 'utf8' });
    assert.ok(pluginListing.split('\n').includes('ip-checker/plugin.json'));
    assert.ok(!pluginListing.includes('dist/extension/'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('packCrx3 produces deterministic format with Cr24 header', () => {
  const dummyZip = Buffer.from('PK\x03\x04dummy', 'binary');
  const crx = packCrx3(dummyZip);
  assert.equal(crx.subarray(0, 4).toString('ascii'), 'Cr24');
  assert.equal(crx.readUInt32LE(4), 3);
  const headerLen = crx.readUInt32LE(8);
  assert.deepEqual(crx.subarray(12 + headerLen), dummyZip);
});
