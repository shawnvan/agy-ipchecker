#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export async function buildAll() {
  const distDir = path.join(ROOT, 'dist');
  fs.mkdirSync(distDir, { recursive: true });

  const uiResult = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'app', 'panel.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    write: false,
  });

  const uiCode = uiResult.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const template = fs.readFileSync(path.join(ROOT, 'src', 'app', 'panel.template.html'), 'utf8');
  const html = template.replace('/*__PANEL_BUNDLE__*/', () => uiCode);
  const htmlPath = path.join(distDir, 'panel.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  const serverPath = path.join(distDir, 'mcp-server.mjs');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'scripts', 'mcp-server.mjs')],
    bundle: true,
    minify: false,
    format: 'esm',
    platform: 'node',
    target: ['node18'],
    outfile: serverPath,
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
  });

  try {
    fs.chmodSync(serverPath, 0o755);
  } catch {
    // Ignore chmod errors on Windows.
  }

  const statuslinePath = path.join(distDir, 'statusline.mjs');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'scripts', 'statusline.mjs')],
    bundle: true,
    minify: false,
    format: 'esm',
    platform: 'node',
    target: ['node18'],
    outfile: statuslinePath,
  });

  try {
    fs.chmodSync(statuslinePath, 0o755);
  } catch {
    // Ignore chmod errors on Windows.
  }

  const nativeUiPath = path.join(distDir, 'native-ui.js');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'native', 'native-ui.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    outfile: nativeUiPath,
  });

  return { htmlPath, serverPath, statuslinePath, nativeUiPath, htmlBytes: Buffer.byteLength(html, 'utf8') };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const res = await buildAll();
  process.stdout.write(`Built ${res.htmlPath} (${res.htmlBytes} bytes) and ${res.serverPath}\n`);
}
