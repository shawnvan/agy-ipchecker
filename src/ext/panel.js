import { countryCodeToFlag, formatLocation } from '../lib/geoip-core.mjs';
import { DEFAULT_EXT_PREFS, formatPlainSummary, normalizeExtPrefs } from '../lib/prefs-core.mjs';

const surface = document.body?.dataset?.surface || 'popup';
const root = document.getElementById('root');

const state = {
  geo: null,
  fetchedAt: 0,
  cached: false,
  loading: true,
  error: null,
  prefs: { ...DEFAULT_EXT_PREFS },
};

let currentWindowId = null;
if (typeof chrome !== 'undefined' && chrome.windows?.getCurrent) {
  chrome.windows.getCurrent().then((win) => {
    currentWindowId = win?.id ?? null;
  }).catch(() => {});
}

function escapeHtml(value) {
  return String(value ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(ms) {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return String(ms);
  }
}

async function sendBgMessage(payload, retries = 1) {
  try {
    const res = await chrome.runtime.sendMessage(payload);
    if (res && typeof res === 'object') {
      return res;
    }
    throw new Error('扩展后台未响应');
  } catch (err) {
    const msg = String(err?.message || '');
    if (retries > 0 && /Receiving end does not exist|Could not establish connection/i.test(msg)) {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return sendBgMessage(payload, retries - 1);
    }
    throw err;
  }
}

function applySnapshot(snapshot) {
  state.loading = false;
  if (!snapshot || typeof snapshot !== 'object') {
    render();
    return;
  }
  if ('geo' in snapshot) state.geo = snapshot.geo;
  if (typeof snapshot.fetchedAt === 'number') state.fetchedAt = snapshot.fetchedAt;
  if (typeof snapshot.cached === 'boolean') state.cached = snapshot.cached;
  if (snapshot.prefs) state.prefs = normalizeExtPrefs(snapshot.prefs);
  state.error = snapshot.error || null;
  render();
}

function flashButtonLabel(btn, activeText, defaultText) {
  btn.textContent = activeText;
  setTimeout(() => {
    if (btn.isConnected) btn.textContent = defaultText;
  }, 1400);
}

function render() {
  const canOpenSidePanel = surface === 'popup' && typeof chrome?.sidePanel?.open === 'function';

  if (state.loading && !state.geo) {
    root.innerHTML = `
      <div class="card">
        <div class="header">
          <span class="badge">ip.sb GeoIP</span>
        </div>
        <div class="loading">正在查询当前公网 IP 所在地…</div>
      </div>
    `;
    return;
  }

  if (state.error && !state.geo) {
    root.innerHTML = `
      <div class="card">
        <div class="header">
          <span class="badge badge-warn">连接失败</span>
          <button id="btn-refresh" class="btn btn-primary" type="button">重试</button>
        </div>
        <div class="error-box">${escapeHtml(state.error)}</div>
      </div>
    `;
    bindActions();
    return;
  }

  const geo = state.geo || {};
  const flag = countryCodeToFlag(geo.country_code);
  const location = formatLocation(geo);
  const ipDisplay = state.prefs.hideIp ? '•••.•••.•••.•••' : (geo.ip || '—');
  const coords = (geo.latitude != null && geo.longitude != null)
    ? `${geo.latitude}, ${geo.longitude}`
    : '—';
  const offsetHours = typeof geo.offset === 'number'
    ? `UTC${geo.offset >= 0 ? '+' : ''}${geo.offset / 3600}`
    : '';
  const tzDisplay = geo.timezone ? `${geo.timezone}${offsetHours ? ` (${offsetHours})` : ''}` : '—';

  root.innerHTML = `
    <div class="card">
      <div class="header">
        <div class="title-group">
          <span class="flag" aria-hidden="true">${flag}</span>
          <div>
            <div class="location">${escapeHtml(location)}</div>
            <div class="subtitle">
              <span class="ip-pill" id="ip-text">${escapeHtml(ipDisplay)}</span>
              ${state.cached ? '<span class="tag">缓存</span>' : '<span class="tag tag-live">实时</span>'}
            </div>
          </div>
        </div>
        <div class="actions">
          <button id="btn-refresh" class="btn btn-primary" type="button" ${state.loading ? 'disabled' : ''}>
            ${state.loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>

      ${state.error ? `<div class="notice-warn">${escapeHtml(state.error)}</div>` : ''}

      <div class="grid">
        <div class="cell">
          <div class="label">国家 / 地区</div>
          <div class="value">${escapeHtml(geo.country || '—')} ${geo.country_code ? `(${escapeHtml(geo.country_code)})` : ''}</div>
        </div>
        <div class="cell">
          <div class="label">省市</div>
          <div class="value">${escapeHtml([geo.region, geo.city].filter(Boolean).join(' · ') || '—')}</div>
        </div>
        <div class="cell">
          <div class="label">运营商 (ISP)</div>
          <div class="value">${escapeHtml(geo.isp || geo.organization || '—')}</div>
        </div>
        <div class="cell">
          <div class="label">ASN</div>
          <div class="value">${geo.asn ? `AS${escapeHtml(geo.asn)}` : '—'}${geo.asn_organization ? ` · ${escapeHtml(geo.asn_organization)}` : ''}</div>
        </div>
        <div class="cell">
          <div class="label">时区</div>
          <div class="value">${escapeHtml(tzDisplay)}</div>
        </div>
        <div class="cell">
          <div class="label">经纬度</div>
          <div class="value">${escapeHtml(coords)}</div>
        </div>
      </div>

      <div class="switches-row">
        <label class="switch-item">
          <input id="pref-badge" type="checkbox" ${state.prefs.showBadge ? 'checked' : ''} />
          <span>工具栏角标</span>
        </label>
        <label class="switch-item">
          <span>自动刷新</span>
          <select id="pref-interval" class="select-control">
            <option value="0" ${state.prefs.autoRefreshMinutes === 0 ? 'selected' : ''}>关闭</option>
            <option value="1" ${state.prefs.autoRefreshMinutes === 1 ? 'selected' : ''}>1 分钟</option>
            <option value="5" ${state.prefs.autoRefreshMinutes === 5 ? 'selected' : ''}>5 分钟</option>
            <option value="15" ${state.prefs.autoRefreshMinutes === 15 ? 'selected' : ''}>15 分钟</option>
            <option value="30" ${state.prefs.autoRefreshMinutes === 30 ? 'selected' : ''}>30 分钟</option>
          </select>
        </label>
      </div>

      <div class="footer">
        <span class="meta" title="通过浏览器当前网络/代理环境查询 ip.sb">ip.sb · 更新于 ${escapeHtml(formatTime(state.fetchedAt))}</span>
        <div class="footer-actions">
          <button id="btn-toggle-ip" class="btn" type="button">
            ${state.prefs.hideIp ? '显示 IP' : '隐藏 IP'}
          </button>
          ${!state.prefs.hideIp && geo.ip ? '<button id="btn-copy" class="btn" type="button">复制 IP</button>' : ''}
          ${state.geo ? '<button id="btn-copy-summary" class="btn" type="button">复制摘要</button>' : ''}
          ${canOpenSidePanel ? '<button id="btn-sidepanel" class="btn" type="button">侧边栏</button>' : ''}
        </div>
      </div>
    </div>
  `;

  bindActions();
}

function bindActions() {
  const refreshBtn = document.getElementById('btn-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      state.loading = true;
      state.error = null;
      render();
      try {
        const res = await sendBgMessage({ type: 'geo.refresh' });
        applySnapshot(res);
      } catch (err) {
        state.loading = false;
        state.error = err?.message || '刷新失败';
        render();
      }
    });
  }

  const toggleBtn = document.getElementById('btn-toggle-ip');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', async () => {
      const nextHide = !state.prefs.hideIp;
      state.prefs = { ...state.prefs, hideIp: nextHide };
      render();
      try {
        const res = await sendBgMessage({ type: 'prefs.set', patch: { hideIp: nextHide } });
        applySnapshot(res);
      } catch {
        // Keep optimistic UI state.
      }
    });
  }

  const badgeCheck = document.getElementById('pref-badge');
  if (badgeCheck) {
    badgeCheck.addEventListener('change', async () => {
      const showBadge = Boolean(badgeCheck.checked);
      state.prefs = { ...state.prefs, showBadge };
      try {
        const res = await sendBgMessage({ type: 'prefs.set', patch: { showBadge } });
        applySnapshot(res);
      } catch {
        // Keep optimistic UI state.
      }
    });
  }

  const intervalSelect = document.getElementById('pref-interval');
  if (intervalSelect) {
    intervalSelect.addEventListener('change', async () => {
      const autoRefreshMinutes = Number(intervalSelect.value);
      state.prefs = { ...state.prefs, autoRefreshMinutes };
      try {
        const res = await sendBgMessage({ type: 'prefs.set', patch: { autoRefreshMinutes } });
        applySnapshot(res);
      } catch {
        // Keep optimistic UI state.
      }
    });
  }

  const copyBtn = document.getElementById('btn-copy');
  if (copyBtn && state.geo?.ip) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.geo.ip);
        flashButtonLabel(copyBtn, '已复制', '复制 IP');
      } catch {
        copyBtn.textContent = '复制失败';
      }
    });
  }

  const summaryBtn = document.getElementById('btn-copy-summary');
  if (summaryBtn && state.geo) {
    summaryBtn.addEventListener('click', async () => {
      try {
        const summary = formatPlainSummary(state.geo, state.prefs);
        await navigator.clipboard.writeText(summary);
        flashButtonLabel(summaryBtn, '已复制', '复制摘要');
      } catch {
        summaryBtn.textContent = '复制失败';
      }
    });
  }

  const sidePanelBtn = document.getElementById('btn-sidepanel');
  if (sidePanelBtn) {
    sidePanelBtn.addEventListener('click', () => {
      if (currentWindowId != null) {
        chrome.sidePanel.open({ windowId: currentWindowId })
          .then(() => window.close())
          .catch(() => {});
        return;
      }
      chrome.windows.getCurrent().then((win) => {
        if (win?.id != null) {
          return chrome.sidePanel.open({ windowId: win.id }).then(() => window.close());
        }
        return undefined;
      }).catch(() => {});
    });
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'state.updated' && message.snapshot) {
      applySnapshot(message.snapshot);
    }
  });
}

async function init() {
  render();
  const res = await sendBgMessage({ type: 'geo.get' });
  applySnapshot(res);
}

init().catch((err) => {
  state.loading = false;
  state.error = err?.message || '初始化查询失败';
  render();
});
