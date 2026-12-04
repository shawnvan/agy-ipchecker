#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

import { renderLogoPng } from '../src/ext/icon-png.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const ICON_SIZES = [16, 32, 48, 128];

/** Build the Chrome / Microsoft Edge Manifest V3 extension bundle into dist/extension. */
export async function buildExtension({ outDir = path.join(ROOT, 'dist', 'extension') } = {}) {
  const iconsDir = path.join(outDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });

  const bgPath = path.join(outDir, 'background.js');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'ext', 'background.js')],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: bgPath,
  });

  const panelJsPath = path.join(outDir, 'panel.js');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'ext', 'panel.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: panelJsPath,
  });

  const template = fs.readFileSync(path.join(ROOT, 'src', 'ext', 'panel.template.html'), 'utf8');
  const popupHtmlPath = path.join(outDir, 'popup.html');
  const sidepanelHtmlPath = path.join(outDir, 'sidepanel.html');
  fs.writeFileSync(popupHtmlPath, template.replace('__SURFACE__', 'popup'), 'utf8');
  fs.writeFileSync(sidepanelHtmlPath, template.replace('__SURFACE__', 'sidepanel'), 'utf8');

  const manifestSrc = path.join(ROOT, 'src', 'ext', 'manifest.json');
  const manifestDest = path.join(outDir, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);

  const iconFiles = [];
  for (const size of ICON_SIZES) {
    const iconPath = path.join(iconsDir, `icon-${size}.png`);
    fs.writeFileSync(iconPath, renderLogoPng(size));
    iconFiles.push(iconPath);
  }

  return {
    outDir,
    manifestPath: manifestDest,
    backgroundPath: bgPath,
    panelJsPath,
    popupHtmlPath,
    sidepanelHtmlPath,
    iconFiles,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const res = await buildExtension();
  process.stdout.write(`Built Chrome/Edge MV3 extension in ${res.outDir}\n`);
}
