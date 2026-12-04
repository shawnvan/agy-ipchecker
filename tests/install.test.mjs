import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildStatusLineCommand,
  parseInstallArgs,
  runInstaller,
} from '../scripts/install.mjs';

test('buildStatusLineCommand encodes flags cleanly', () => {
  const cmd = buildStatusLineCommand('/tmp/my dir/ip-checker-statusline.mjs', {
    hideIp: true,
    showIsp: true,
    noColor: true,
    ttl: 90,
  });
  assert.equal(
    cmd,
    'node "/tmp/my dir/ip-checker-statusline.mjs" --hide-ip --show-isp --no-color --ttl 90',
  );
});

test('runInstaller supports dry-run, install with backup, plugin bundle, and uninstall', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-inst-'));
  const settingsPath = path.join(tmpDir, 'antigravity-cli', 'settings.json');
  const targetScriptPath = path.join(tmpDir, 'antigravity-cli', 'ip-checker-statusline.mjs');
  const pluginDir = path.join(tmpDir, 'plugins', 'ip-checker');

  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify({ theme: 'dark' }, null, 2), 'utf8');

  // Dry run should not touch disk
  const dryOpts = parseInstallArgs([
    '--dry-run',
    '--hide-ip',
    '--settings-path', settingsPath,
    '--target-script', targetScriptPath,
    '--plugin-dir', pluginDir,
  ]);
  const dryRes = runInstaller(dryOpts);
  assert.equal(dryRes.settings.statusLine.stack_with_default, true);
  assert.equal(fs.existsSync(targetScriptPath), false);

  // Real install with --plugin
  const installOpts = parseInstallArgs([
    '--plugin',
    '--show-isp',
    '--ttl', '120',
    '--settings-path', settingsPath,
    '--target-script', targetScriptPath,
    '--plugin-dir', pluginDir,
  ]);
  runInstaller(installOpts);

  assert.equal(fs.existsSync(targetScriptPath), true);
  assert.equal(fs.existsSync(`${settingsPath}.bak`), true);
  const savedSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(savedSettings.theme, 'dark');
  assert.equal(savedSettings.statusLine.type, 'command');
  assert.equal(savedSettings.statusLine.stack_with_default, true);
  assert.ok(savedSettings.statusLine.command.includes('--show-isp --ttl 120'));

  // Plugin bundle should exclude tests/ and include plugin.json, mcp_config.json, dist/, skills, scripts, assets
  assert.equal(fs.existsSync(path.join(pluginDir, 'plugin.json')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'mcp_config.json')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'dist', 'panel.html')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'dist', 'mcp-server.mjs')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'dist', 'native-ui.js')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'skills', 'ip-statusline', 'SKILL.md')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'assets', 'logo.svg')), true);
  assert.equal(fs.existsSync(path.join(pluginDir, 'tests')), false);

  // Uninstall removes managed statusLine and files
  const uninstallOpts = parseInstallArgs([
    '--uninstall',
    '--plugin',
    '--settings-path', settingsPath,
    '--target-script', targetScriptPath,
    '--plugin-dir', pluginDir,
  ]);
  runInstaller(uninstallOpts);

  const afterUninstall = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(afterUninstall.theme, 'dark');
  assert.equal(afterUninstall.statusLine, undefined);
  assert.equal(fs.existsSync(targetScriptPath), false);
  assert.equal(fs.existsSync(pluginDir), false);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('runInstaller uninstall preserves unrelated third-party statusLine unless --force', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-keep-'));
  const settingsPath = path.join(tmpDir, 'settings.json');
  const targetScriptPath = path.join(tmpDir, 'ip-checker-statusline.mjs');

  fs.writeFileSync(
    settingsPath,
    JSON.stringify({ statusLine: { type: 'command', command: '~/.gemini/antigravity-cli/custom.sh' } }),
    'utf8',
  );

  const opts = parseInstallArgs([
    '--uninstall',
    '--settings-path', settingsPath,
    '--target-script', targetScriptPath,
  ]);
  runInstaller(opts);

  const preserved = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(preserved.statusLine.command, '~/.gemini/antigravity-cli/custom.sh');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
