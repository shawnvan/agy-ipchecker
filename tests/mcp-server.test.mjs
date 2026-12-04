import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { APP_RESOURCE_URI, createGeoIpMcpServer } from '../scripts/mcp-server.mjs';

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

test('MCP App server exposes UI resource, aux_pane/global entrypoints, and GeoIP tools', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-mcp-'));
  const cacheFile = path.join(tmpDir, 'cache.json');
  const prefsFile = path.join(tmpDir, 'prefs.json');

  const server = createGeoIpMcpServer({
    cacheFile,
    prefsFile,
    fetchImpl: async () => ({
      ok: true,
      json: async () => SAMPLE_GEO,
    }),
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  const resources = await client.listResources();
  const uiResource = resources.resources.find((r) => r.uri === APP_RESOURCE_URI);
  assert.ok(uiResource, 'Expected ui://ip-checker/panel.html resource');
  assert.equal(uiResource.mimeType, 'text/html;profile=mcp-app');

  const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
  assert.equal(readRes.contents.length, 1);
  assert.equal(readRes.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.ok(readRes.contents[0].text.includes('<!doctype html>'));

  const tools = await client.listTools();
  const openPanel = tools.tools.find((t) => t.name === 'open_ip_panel');
  assert.ok(openPanel);
  assert.equal(openPanel._meta.ui.resourceUri, APP_RESOURCE_URI);
  assert.deepEqual(openPanel._meta['com.google.antigravity/ui'].entrypoints, [
    { type: 'aux_pane', title: 'IP 所在地' },
    { type: 'global', title: 'IP 所在地' },
  ]);

  const refreshTool = tools.tools.find((t) => t.name === 'refresh_ip');
  assert.deepEqual(refreshTool._meta.ui.visibility, ['app']);

  // Entrypoint launch passes {}
  const callRes = await client.callTool({ name: 'open_ip_panel', arguments: {} });
  assert.equal(callRes.isError, undefined);
  assert.equal(callRes.structuredContent.geo.ip, SAMPLE_GEO.ip);
  assert.equal(callRes.structuredContent.hideIp, false);
  assert.ok(callRes.content[0].text.includes('168.138.199.2'));

  // Toggle preferences via app-only tool
  const prefRes = await client.callTool({
    name: 'set_preferences',
    arguments: { hideIp: true, showTitlebarBadge: false, showComposerBadge: true },
  });
  assert.equal(prefRes.structuredContent.hideIp, true);
  assert.equal(prefRes.structuredContent.showTitlebarBadge, false);
  assert.equal(prefRes.structuredContent.showComposerBadge, true);
  assert.ok(prefRes.content[0].text.includes('[IP hidden]'));

  await client.close();
  await server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('bundled dist/mcp-server.mjs runs over stdio against local GeoIP endpoint', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchecker-stdio-'));
  const httpServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(SAMPLE_GEO));
  });

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();

  const transport = new StdioClientTransport({
    command: 'node',
    args: [path.resolve('dist/mcp-server.mjs')],
    env: {
      ...process.env,
      PLUGIN_DATA: tmpDir,
      IP_CHECKER_API_URL: `http://127.0.0.1:${port}/geoip`,
    },
  });

  const client = new Client({ name: 'stdio-test', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);

  const result = await client.callTool({ name: 'check_ip', arguments: {} });
  assert.equal(result.structuredContent.geo.country, 'Japan');
  assert.equal(result.structuredContent.geo.city, 'Inzai');

  await client.close();
  await new Promise((resolve) => httpServer.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
