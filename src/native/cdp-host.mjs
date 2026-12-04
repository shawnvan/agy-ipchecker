import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HUB_TITLE_RE = /(?:(?:^| - |\(\d+\) )Antigravity(?:\s*(?:\([^)]+\)|\[[^\]]+\]))?|(?:\s|^)(?:\((?:SSH|WSL):\s*[^)]+\)|\[(?:SSH|WSL):\s*[^\]]+\]))$/;
const HUB_PATH_RE = /^\/(?:c\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations)(?:\/|$)/;
const HOST_BINDING_NAME = '__agyIpCheckerHost';

export function resolveAntigravityUserDataDir({
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  if (env.ANTIGRAVITY_USER_DATA_DIR) return env.ANTIGRAVITY_USER_DATA_DIR;
  if (platform === 'win32') {
    return path.win32.join(env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'), 'Antigravity');
  }
  if (platform === 'darwin') {
    return path.posix.join(home, 'Library', 'Application Support', 'Antigravity');
  }
  return path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(home, '.config'), 'Antigravity');
}

export function resolveDevToolsPortFile(options = {}) {
  const env = options.env || process.env;
  if (options.portFile) return options.portFile;
  if (env.ANTIGRAVITY_CDP_PORT_FILE) return env.ANTIGRAVITY_CDP_PORT_FILE;
  if (env.AGY_BROWSER_ACTIVE_PORT_FILE) return env.AGY_BROWSER_ACTIVE_PORT_FILE;
  const userDataDir = resolveAntigravityUserDataDir(options);
  const pathImpl = (options.platform || process.platform) === 'win32' ? path.win32 : path.posix;
  return pathImpl.join(userDataDir, 'DevToolsActivePort');
}

export function isLoopbackHttpsPage(target) {
  if (!target || target.type !== 'page' || !target.url) return false;
  try {
    const url = new URL(target.url);
    return url.protocol === 'https:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function isHubTarget(target) {
  if (!isLoopbackHttpsPage(target)) return false;
  try {
    const url = new URL(target.url);
    return HUB_TITLE_RE.test(target.title || '') || HUB_PATH_RE.test(url.pathname) || url.pathname === '/';
  } catch {
    return false;
  }
}

export function resolveNativeUiBundlePath(pluginRoot, explicitPath) {
  const candidates = [
    explicitPath,
    process.env.IP_CHECKER_NATIVE_UI_JS,
    path.join(pluginRoot, 'dist', 'native-ui.js'),
    path.join(pluginRoot, 'src', 'native', 'native-ui.js'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export function loadNativeUiScript(pluginRoot, explicitPath) {
  const filePath = resolveNativeUiBundlePath(pluginRoot, explicitPath);
  const code = fs.readFileSync(filePath, 'utf8');
  const bundleHash = createHash('sha256').update(code).digest('hex').slice(0, 16);
  return { filePath, code, bundleHash };
}

export function buildInjectedSource({ origin, bundleCode, bundleHash, initialState }) {
  return `if (location.origin === ${JSON.stringify(origin)} && window === window.top) {
  globalThis.__agyIpCheckerBundleHash = ${JSON.stringify(bundleHash)};
  globalThis.__agyIpCheckerInitialState = ${JSON.stringify(initialState)};
  ${bundleCode}
}`;
}

export function connectCdp(wsUrl, WebSocketImpl = globalThis.WebSocket) {
  if (typeof WebSocketImpl !== 'function') {
    return Promise.reject(new Error('WebSocket is not available in this Node.js runtime'));
  }

  return new Promise((resolve, reject) => {
    const socket = new WebSocketImpl(wsUrl);
    const pending = new Map();
    const eventListeners = new Set();
    const closeListeners = new Set();
    let seq = 0;
    let settled = false;

    const connectTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { socket.close(); } catch {}
      reject(new Error('CDP connection timeout'));
    }, 4000);
    connectTimer.unref?.();

    const cleanupPending = (reason) => {
      for (const item of pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error(reason));
      }
      pending.clear();
    };

    const handleClose = () => {
      clearTimeout(connectTimer);
      cleanupPending('CDP connection closed');
      for (const listener of closeListeners) {
        try { listener(); } catch {}
      }
    };

    const handleError = () => {
      clearTimeout(connectTimer);
      if (!settled) {
        settled = true;
        reject(new Error('CDP connection error'));
      }
    };

    const handleMessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.id != null) {
        const entry = pending.get(msg.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message || 'CDP error'));
        else entry.resolve(msg.result);
        return;
      }
      for (const listener of eventListeners) {
        try { listener(msg); } catch {}
      }
    };

    const handleOpen = () => {
      clearTimeout(connectTimer);
      if (settled) return;
      settled = true;
      resolve({
        socket,
        onEvent(fn) {
          eventListeners.add(fn);
          return () => eventListeners.delete(fn);
        },
        onClose(fn) {
          closeListeners.add(fn);
          return () => closeListeners.delete(fn);
        },
        send(method, params = {}) {
          if (socket.readyState !== WebSocketImpl.OPEN) {
            return Promise.reject(new Error('CDP socket is not open'));
          }
          return new Promise((res, rej) => {
            const id = ++seq;
            const timer = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`${method} timeout`));
            }, 8000);
            timer.unref?.();
            pending.set(id, { resolve: res, reject: rej, timer });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          cleanupPending('CDP client stopped');
          try { socket.close(); } catch {}
        },
      });
    };

    socket.addEventListener('open', handleOpen);
    socket.addEventListener('message', handleMessage);
    socket.addEventListener('error', handleError);
    socket.addEventListener('close', handleClose);
  });
}

export function startNativeIpUiHost({
  pluginRoot,
  nativeUiPath,
  portFile,
  pollIntervalMs = 3000,
  fetchImpl = globalThis.fetch,
  getState,
  refreshState,
  updatePrefs,
} = {}) {
  const resolvedPortFile = resolveDevToolsPortFile({ portFile });
  const clients = new Map();
  let stopped = false;
  let polling = false;
  let timer = null;
  let initialFetchDone = false;
  let lastError = null;
  let activePort = null;

  const broadcastState = async (stateOverride) => {
    if (stopped || clients.size === 0) return;
    const payload = stateOverride || (await getState());
    const expression = `globalThis.__agyIpCheckerPush?.(${JSON.stringify(payload)})`;
    await Promise.allSettled(
      [...clients.values()].map((client) =>
        client.send('Runtime.evaluate', { expression }).catch(() => {})),
    );
  };

  const handleBindingCall = async (client, event) => {
    if (event?.method !== 'Runtime.bindingCalled') return;
    if (event.params?.name !== HOST_BINDING_NAME) return;

    let req;
    try {
      req = JSON.parse(String(event.params.payload || '{}'));
    } catch {
      return;
    }
    if (!req || req.id == null) return;

    let reply;
    try {
      if (req.method === 'state.get') {
        const current = await getState();
        if (!current.geo) {
          reply = await refreshState({ refresh: false });
        } else {
          reply = current;
        }
      } else if (req.method === 'geo.refresh') {
        reply = await refreshState({ refresh: Boolean(req.params?.refresh ?? true) });
        void broadcastState(reply);
      } else if (req.method === 'prefs.set') {
        reply = await updatePrefs(req.params || {});
        void broadcastState(reply);
      } else {
        reply = { error: `Unsupported method: ${req.method}` };
      }
    } catch (err) {
      const current = await getState().catch(() => ({}));
      reply = {
        ...current,
        error: err?.message || '操作失败',
      };
    }

    try {
      await client.send('Runtime.evaluate', {
        expression: `globalThis.__agyIpCheckerReceive?.(${JSON.stringify(req.id)}, ${JSON.stringify(reply)})`,
        contextId: event.params.executionContextId,
      });
    } catch {
      // Execution context may have navigated away.
    }
  };

  const attachTarget = async (target, bundle) => {
    if (!target?.id || !target?.webSocketDebuggerUrl) return;
    const origin = new URL(target.url).origin;
    const client = await connectCdp(target.webSocketDebuggerUrl);
    client.targetId = target.id;
    client.origin = origin;
    clients.set(target.id, client);

    client.onClose(() => {
      if (clients.get(target.id) === client) {
        clients.delete(target.id);
      }
    });

    client.onEvent((event) => {
      void handleBindingCall(client, event);
    });

    try {
      await client.send('Runtime.addBinding', { name: HOST_BINDING_NAME });
      await client.send('Page.enable');
      const initialState = await getState();
      const source = buildInjectedSource({
        origin,
        bundleCode: bundle.code,
        bundleHash: bundle.bundleHash,
        initialState,
      });
      await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
      await client.send('Runtime.evaluate', { expression: source });

      if (!initialFetchDone && !initialState.geo) {
        initialFetchDone = true;
        const fresh = await refreshState({ refresh: false }).catch(() => null);
        if (fresh) {
          void broadcastState(fresh);
        }
      }
    } catch (err) {
      clients.delete(target.id);
      client.close();
      throw err;
    }
  };

  const pollOnce = async () => {
    if (stopped || polling) return;
    polling = true;
    try {
      if (typeof globalThis.WebSocket !== 'function' || typeof fetchImpl !== 'function') {
        return;
      }
      if (!fs.existsSync(resolvedPortFile)) {
        activePort = null;
        return;
      }

      const raw = fs.readFileSync(resolvedPortFile, 'utf8');
      const port = Number(raw.split(/\r?\n/)[0]?.trim());
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        activePort = null;
        return;
      }
      activePort = port;

      const res = await fetchImpl(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) {
        throw new Error(`CDP /json/list HTTP ${res.status}`);
      }
      const targets = await res.json();
      if (!Array.isArray(targets)) return;

      const hubTargets = targets.filter(isHubTarget);
      const hubIds = new Set(hubTargets.map((t) => t.id));

      for (const [id, client] of clients) {
        if (!hubIds.has(id)) {
          clients.delete(id);
          client.close();
        }
      }

      if (hubTargets.length === 0) return;

      const bundle = loadNativeUiScript(pluginRoot, nativeUiPath);

      for (const target of hubTargets) {
        const existing = clients.get(target.id);
        if (existing) {
          // Verify injected script is still alive and matches current bundleHash.
          try {
            const check = await existing.send('Runtime.evaluate', {
              expression: 'Boolean(globalThis.__agyIpChecker?.active) && globalThis.__agyIpChecker?.bundleHash',
              returnByValue: true,
            });
            if (check?.result?.value === bundle.bundleHash) {
              continue;
            }
            existing.close();
            clients.delete(target.id);
          } catch {
            existing.close();
            clients.delete(target.id);
          }
        }

        await attachTarget(target, bundle).catch((err) => {
          lastError = err?.message || String(err);
        });
      }

      lastError = null;
    } catch (err) {
      lastError = err?.message || String(err);
    } finally {
      polling = false;
    }
  };

  void pollOnce();
  timer = setInterval(() => {
    void pollOnce();
  }, pollIntervalMs);
  timer.unref?.();

  return {
    pushState: broadcastState,
    pollOnce,
    getStatus() {
      return {
        portFile: resolvedPortFile,
        activePort,
        attachedTargets: clients.size,
        lastError,
      };
    },
    stop() {
      stopped = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      for (const client of clients.values()) {
        try {
          void client.send('Runtime.evaluate', {
            expression: 'globalThis.__agyIpChecker?.dispose?.()',
          }).catch(() => {});
        } catch {}
        client.close();
      }
      clients.clear();
    },
  };
}
