#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

export function getDefaultPaths(homeDir = os.homedir()) {
  const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli');
  return {
    settingsPath: path.join(cliDir, 'settings.json'),
    targetScriptPath: path.join(cliDir, 'ip-checker-statusline.mjs'),
    pluginDir: path.join(homeDir, '.gemini', 'config', 'plugins', 'ip-checker'),
    cacheDir: path.join(homeDir, '.cache', 'agy-ipchecker'),
  };
}

export function parseInstallArgs(argv = process.argv.slice(2)) {
  const defaults = getDefaultPaths();
  const options = {
    uninstall: false,
    dryRun: false,
    force: false,
    withPlugin: false,
    stackWithDefault: true,
    hideIp: false,
    showIsp: false,
    noColor: false,
    ttl: null,
    settingsPath: defaults.settingsPath,
    targetScriptPath: defaults.targetScriptPath,
    pluginDir: defaults.pluginDir,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--uninstall') {
      options.uninstall = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--plugin' || arg === '--with-plugin') {
      options.withPlugin = true;
    } else if (arg === '--replace') {
      options.stackWithDefault = false;
    } else if (arg === '--stack') {
      options.stackWithDefault = true;
    } else if (arg === '--hide-ip' || arg === '--no-ip') {
      options.hideIp = true;
    } else if (arg === '--show-isp') {
      options.showIsp = true;
    } else if (arg === '--no-color') {
      options.noColor = true;
    } else if (arg === '--ttl' && i + 1 < argv.length) {
      const val = Number(argv[++i]);
      if (Number.isFinite(val) && val > 0) options.ttl = Math.floor(val);
    } else if (arg.startsWith('--ttl=')) {
      const val = Number(arg.slice(6));
      if (Number.isFinite(val) && val > 0) options.ttl = Math.floor(val);
    } else if (arg === '--settings-path' && i + 1 < argv.length) {
      options.settingsPath = path.resolve(argv[++i]);
    } else if (arg === '--target-script' && i + 1 < argv.length) {
      options.targetScriptPath = path.resolve(argv[++i]);
    } else if (arg === '--plugin-dir' && i + 1 < argv.length) {
      options.pluginDir = path.resolve(argv[++i]);
    }
  }

  return options;
}

export function buildStatusLineCommand(targetScriptPath, options) {
  const quotedPath = /\s/.test(targetScriptPath) ? `"${targetScriptPath}"` : targetScriptPath;
  const parts = ['node', quotedPath];
  if (options.hideIp) parts.push('--hide-ip');
  if (options.showIsp) parts.push('--show-isp');
  if (options.noColor) parts.push('--no-color');
  if (options.ttl) parts.push('--ttl', String(options.ttl));
  return parts.join(' ');
}

function readSettingsFile(settingsPath) {
  if (!fs.existsSync(settingsPath)) {
    return { exists: false, data: {} };
  }
  const raw = fs.readFileSync(settingsPath, 'utf8');
  if (!raw.trim()) {
    return { exists: true, data: {} };
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${settingsPath} must contain a JSON object`);
  }
  return { exists: true, data: parsed };
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpFile = path.join(dir, `.${path.basename(filePath)}.${process.pid}.tmp`);
  fs.writeFileSync(tmpFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpFile, filePath);
}

function copyPluginBundle(srcRoot, destDir) {
  const items = ['plugin.json', 'mcp_config.json', 'README.md', 'assets', 'skills', 'scripts', 'dist'];
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });

  for (const item of items) {
    const src = path.join(srcRoot, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(destDir, item);
    fs.cpSync(src, dst, { recursive: true });
  }

  for (const dirName of ['scripts', 'dist']) {
    const dirPath = path.join(destDir, dirName);
    if (!fs.existsSync(dirPath)) continue;
    for (const file of fs.readdirSync(dirPath)) {
      if (file.endsWith('.mjs') || file.endsWith('.sh')) {
        try {
          fs.chmodSync(path.join(dirPath, file), 0o755);
        } catch {
          // Ignore chmod errors on platforms without POSIX modes.
        }
      }
    }
  }
}

export function runInstaller(options) {
  const builtStatusline = path.join(PLUGIN_ROOT, 'dist', 'statusline.mjs');
  const sourceScriptPath = fs.existsSync(builtStatusline)
    ? builtStatusline
    : path.join(PLUGIN_ROOT, 'scripts', 'statusline.mjs');
  if (!fs.existsSync(sourceScriptPath)) {
    throw new Error(`Missing source script: ${sourceScriptPath}`);
  }

  const { exists: settingsExists, data: currentSettings } = readSettingsFile(options.settingsPath);
  const nextSettings = structuredClone(currentSettings);
  const actions = [];

  if (options.uninstall) {
    const existingCmd = currentSettings?.statusLine?.command || '';
    const isManaged = existingCmd.includes('ip-checker-statusline.mjs') || existingCmd.includes('statusline.mjs');
    if (nextSettings.statusLine && (isManaged || options.force)) {
      delete nextSettings.statusLine;
      actions.push(`Remove statusLine from ${options.settingsPath}`);
    } else if (nextSettings.statusLine) {
      actions.push(`Keep existing custom statusLine in ${options.settingsPath} (pass --force to remove)`);
    }

    if (fs.existsSync(options.targetScriptPath)) {
      actions.push(`Delete ${options.targetScriptPath}`);
    }
    if (options.withPlugin && fs.existsSync(options.pluginDir)) {
      actions.push(`Delete plugin directory ${options.pluginDir}`);
    }

    if (!options.dryRun) {
      if (settingsExists && JSON.stringify(nextSettings) !== JSON.stringify(currentSettings)) {
        fs.copyFileSync(options.settingsPath, `${options.settingsPath}.bak`);
        writeJsonAtomic(options.settingsPath, nextSettings);
      }
      if (fs.existsSync(options.targetScriptPath)) {
        fs.rmSync(options.targetScriptPath, { force: true });
      }
      if (options.withPlugin && fs.existsSync(options.pluginDir)) {
        fs.rmSync(options.pluginDir, { recursive: true, force: true });
      }
    }

    return { actions, settings: nextSettings };
  }

  const command = buildStatusLineCommand(options.targetScriptPath, options);
  nextSettings.statusLine = {
    type: 'command',
    command,
    stack_with_default: options.stackWithDefault,
  };

  actions.push(`Copy ${sourceScriptPath} -> ${options.targetScriptPath}`);
  actions.push(`Update statusLine in ${options.settingsPath} (stack_with_default=${options.stackWithDefault})`);
  if (options.withPlugin) {
    actions.push(`Install plugin bundle -> ${options.pluginDir}`);
  }

  if (!options.dryRun) {
    fs.mkdirSync(path.dirname(options.targetScriptPath), { recursive: true });
    fs.copyFileSync(sourceScriptPath, options.targetScriptPath);
    try {
      fs.chmodSync(options.targetScriptPath, 0o755);
    } catch {
      // Ignore chmod errors on Windows.
    }

    if (settingsExists) {
      fs.copyFileSync(options.settingsPath, `${options.settingsPath}.bak`);
    }
    writeJsonAtomic(options.settingsPath, nextSettings);

    if (options.withPlugin) {
      copyPluginBundle(PLUGIN_ROOT, options.pluginDir);
    }
  }

  return { actions, settings: nextSettings };
}

function printHelp() {
  process.stdout.write(
    [
      'Usage: node scripts/install.mjs [options]',
      '',
      'Configure Antigravity CLI statusLine to display current IP geolocation via ip.sb.',
      '',
      'Options:',
      '  --hide-ip        Hide the public IP address (show location only)',
      '  --show-isp       Include ISP/organization in the status line',
      '  --ttl <seconds>  Cache TTL in seconds (default: 60)',
      '  --no-color       Disable ANSI colors',
      '  --replace        Replace the built-in CLI status line (stack_with_default: false)',
      '  --plugin         Also install this plugin into ~/.gemini/config/plugins/ip-checker',
      '  --uninstall      Remove the statusLine script and configuration',
      '  --force          Force remove statusLine on --uninstall even if modified',
      '  --dry-run        Preview changes without writing files',
      '  -h, --help       Show this help message',
      '',
    ].join('\n'),
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const options = parseInstallArgs();
  if (options.help) {
    printHelp();
    process.exit(0);
  }
  try {
    const result = runInstaller(options);
    const prefix = options.dryRun ? '[dry-run] ' : '';
    for (const action of result.actions) {
      process.stdout.write(`${prefix}${action}\n`);
    }
    process.stdout.write(`${prefix}Resulting statusLine: ${JSON.stringify(result.settings.statusLine ?? null)}\n`);
  } catch (err) {
    process.stderr.write(`Install failed: ${err.message}\n`);
    process.exit(1);
  }
}
