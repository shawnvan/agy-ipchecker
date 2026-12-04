#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildAll } from './build-app.mjs';
import { buildExtension } from './build-ext.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function encodeVarint(num) {
  const bytes = [];
  let value = num >>> 0;
  while (value >= 0x80) {
    bytes.push((value & 0x7f) | 0x80);
    value >>>= 7;
  }
  bytes.push(value);
  return Buffer.from(bytes);
}

function encodeLengthDelimited(fieldNumber, payload) {
  const tag = encodeVarint((fieldNumber << 3) | 2);
  const len = encodeVarint(payload.length);
  return Buffer.concat([tag, len, payload]);
}

/**
 * Package a ZIP buffer into a Chrome/Edge CRX3 binary using an RSA-2048 key.
 * Generates an ephemeral keypair when privateKeyPem is not provided.
 */
export function packCrx3(zipBuffer, privateKeyPem = null) {
  const keyPair = privateKeyPem
    ? {
        privateKey: crypto.createPrivateKey(privateKeyPem),
        publicKey: crypto.createPublicKey(privateKeyPem),
      }
    : crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

  const publicKeyDer = keyPair.publicKey.export({ type: 'spki', format: 'der' });
  const crxId = crypto.createHash('sha256').update(publicKeyDer).digest().subarray(0, 16);

  // SignedData { bytes crx_id = 1; }
  const signedHeaderData = encodeLengthDelimited(1, crxId);

  const signedHeaderLenBuf = Buffer.allocUnsafe(4);
  signedHeaderLenBuf.writeUInt32LE(signedHeaderData.length, 0);

  const signingInput = Buffer.concat([
    Buffer.from('CRX3 SignedData\x00', 'ascii'),
    signedHeaderLenBuf,
    signedHeaderData,
    zipBuffer,
  ]);

  const signature = crypto.sign('sha256', signingInput, keyPair.privateKey);

  // AsymmetricKeyProof { bytes public_key = 1; bytes signature = 2; }
  const keyProof = Buffer.concat([
    encodeLengthDelimited(1, publicKeyDer),
    encodeLengthDelimited(2, signature),
  ]);

  // CrxFileHeader { repeated AsymmetricKeyProof sha256_with_rsa = 2; bytes signed_header_data = 10000; }
  const headerBuf = Buffer.concat([
    encodeLengthDelimited(2, keyProof),
    encodeLengthDelimited(10000, signedHeaderData),
  ]);

  const prefix = Buffer.allocUnsafe(12);
  prefix.write('Cr24', 0, 'ascii');
  prefix.writeUInt32LE(3, 4);
  prefix.writeUInt32LE(headerBuf.length, 8);

  return Buffer.concat([prefix, headerBuf, zipBuffer]);
}

function createZipFromDir(sourceDir, outZipPath, entries = ['.']) {
  fs.rmSync(outZipPath, { force: true });
  execFileSync('zip', ['-r', '-q', '-X', outZipPath, ...entries], {
    cwd: sourceDir,
    stdio: 'pipe',
  });
}

export async function packageArtifacts({
  outDir = path.join(ROOT, 'release'),
  privateKeyPem = process.env.CRX_PRIVATE_KEY || null,
  includeAntigravityPlugin = true,
} = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const extManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'ext', 'manifest.json'), 'utf8'));
  const version = extManifest.version || pkg.version || '1.0.0';

  await buildExtension();
  if (includeAntigravityPlugin) {
    await buildAll();
  }

  fs.mkdirSync(outDir, { recursive: true });

  const extDir = path.join(ROOT, 'dist', 'extension');
  const extZipPath = path.join(outDir, `agy-ipchecker-extension-v${version}.zip`);
  const extCrxPath = path.join(outDir, `agy-ipchecker-extension-v${version}.crx`);

  createZipFromDir(extDir, extZipPath, ['.']);

  const zipBuf = fs.readFileSync(extZipPath);
  const crxBuf = packCrx3(zipBuf, privateKeyPem);
  fs.writeFileSync(extCrxPath, crxBuf);

  const result = {
    version,
    extZipPath,
    extCrxPath,
    pluginZipPath: null,
  };

  if (includeAntigravityPlugin) {
    const pluginZipPath = path.join(outDir, `agy-ipchecker-plugin-v${version}.zip`);
    const stageDir = fs.mkdtempSync(path.join(outDir, '.stage-plugin-'));
    try {
      const bundleDir = path.join(stageDir, 'ip-checker');
      fs.mkdirSync(bundleDir, { recursive: true });
      const items = ['plugin.json', 'mcp_config.json', 'README.md', 'assets', 'skills', 'scripts', 'dist'];
      for (const item of items) {
        const src = path.join(ROOT, item);
        if (!fs.existsSync(src)) continue;
        fs.cpSync(src, path.join(bundleDir, item), {
          recursive: true,
          filter: (srcPath) => path.relative(ROOT, srcPath) !== path.join('dist', 'extension'),
        });
      }
      createZipFromDir(stageDir, pluginZipPath, ['ip-checker']);
      result.pluginZipPath = pluginZipPath;
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  return result;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const outIdx = process.argv.indexOf('--out-dir');
  const outDir = outIdx !== -1 && process.argv[outIdx + 1]
    ? path.resolve(process.argv[outIdx + 1])
    : path.join(ROOT, 'release');
  const res = await packageArtifacts({ outDir });
  process.stdout.write(`Packaged Chrome/Edge ZIP: ${res.extZipPath}\n`);
  process.stdout.write(`Packaged Chrome/Edge CRX3: ${res.extCrxPath}\n`);
  if (res.pluginZipPath) {
    process.stdout.write(`Packaged Antigravity Plugin ZIP: ${res.pluginZipPath}\n`);
  }
}
