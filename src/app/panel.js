import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'IP Checker', version: '1.0.0' }, {});

const state = {
  geo: null,
  fetchedAt: 0,
  cached: false,
  hideIp: false,
  showTitlebarBadge: true,
  showComposerBadge: true,
  loading: true,
  error: null,
};

const root = document.getElementById('root');

function countryCodeToFlag(code) {
  if (typeof code !== 'string') return '🌐';
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌐';
  const offset = 0x1f1e6 - 65;
  return String.fromCodePoint(clean.charCodeAt(0) + offset, clean.charCodeAt(1) + offset);
}

function formatLocation(geo) {
  if (!geo) return '未知位置';
  const raw = [geo.city, geo.region, geo.country].filter(Boolean).map((v) => String(v).trim());
  const deduped = [];
  for (const part of raw) {
    const prev = deduped[deduped.length - 1];
    if (!prev || prev.toLowerCase() !== part.toLowerCase()) deduped.push(part);
  }
  return deduped.join(', ') || geo.country_code || '未知位置';
}

function formatTime(ms) {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return String(ms);
  }
}

function escapeHtml(value) {
  return String(value ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function render() {
  const caps = app.getHostCapabilities() || {};
  const canAttachContext = Boolean(caps.updateModelContext);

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
  const ipDisplay = state.hideIp ? '•••.•••.•••.•••' : (geo.ip || '—');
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
          <input id="pref-titlebar" type="checkbox" ${state.showTitlebarBadge ? 'checked' : ''} />
          <span>顶部标题栏常驻显示</span>
        </label>
        <label class="switch-item">
          <input id="pref-composer" type="checkbox" ${state.showComposerBadge ? 'checked' : ''} />
          <span>输入框底栏显示</span>
        </label>
      </div>

      <div class="footer">
        <span class="meta">ip.sb · 更新于 ${escapeHtml(formatTime(state.fetchedAt))}</span>
        <div class="footer-actions">
          <button id="btn-toggle-ip" class="btn" type="button">
            ${state.hideIp ? '显示 IP' : '隐藏 IP'}
          </button>
          ${!state.hideIp && geo.ip ? '<button id="btn-copy" class="btn" type="button">复制 IP</button>' : ''}
          ${canAttachContext ? '<button id="btn-attach" class="btn" type="button">附加到对话</button>' : ''}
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
        const res = await app.callServerTool({
          name: 'refresh_ip',
          arguments: { refresh: true },
        });
        applyToolResult(res);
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
      const nextHide = !state.hideIp;
      state.hideIp = nextHide;
      render();
      try {
        const res = await app.callServerTool({
          name: 'set_preferences',
          arguments: { hideIp: nextHide },
        });
        applyToolResult(res);
      } catch {
        // Keep optimistic UI state if preference write fails.
      }
    });
  }

  const titlebarCheck = document.getElementById('pref-titlebar');
  if (titlebarCheck) {
    titlebarCheck.addEventListener('change', async () => {
      const nextVal = Boolean(titlebarCheck.checked);
      state.showTitlebarBadge = nextVal;
      try {
        const res = await app.callServerTool({
          name: 'set_preferences',
          arguments: { showTitlebarBadge: nextVal },
        });
        applyToolResult(res);
      } catch {
        // Keep optimistic UI state.
      }
    });
  }

  const composerCheck = document.getElementById('pref-composer');
  if (composerCheck) {
    composerCheck.addEventListener('change', async () => {
      const nextVal = Boolean(composerCheck.checked);
      state.showComposerBadge = nextVal;
      try {
        const res = await app.callServerTool({
          name: 'set_preferences',
          arguments: { showComposerBadge: nextVal },
        });
        applyToolResult(res);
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
        copyBtn.textContent = '已复制';
        setTimeout(() => {
          if (copyBtn.isConnected) copyBtn.textContent = '复制 IP';
        }, 1400);
      } catch {
        copyBtn.textContent = '复制失败';
      }
    });
  }

  const attachBtn = document.getElementById('btn-attach');
  if (attachBtn && state.geo) {
    attachBtn.addEventListener('click', async () => {
      const geo = state.geo;
      const summary = state.hideIp
        ? `Current location (ip.sb): ${formatLocation(geo)}`
        : `Current IP (ip.sb): ${geo.ip} — ${formatLocation(geo)} (${geo.isp || geo.organization || 'Unknown ISP'})`;
      try {
        await app.updateModelContext({
          content: [{ type: 'text', text: summary }],
        });
        attachBtn.textContent = '已附加';
        setTimeout(() => {
          if (attachBtn.isConnected) attachBtn.textContent = '附加到对话';
        }, 1400);
      } catch {
        attachBtn.textContent = '附加失败';
      }
    });
  }
}

function applyToolResult(result) {
  state.loading = false;
  if (!result) {
    render();
    return;
  }
  if (result.isError) {
    const errText = result.content?.find((c) => c.type === 'text')?.text || '查询失败';
    state.error = errText;
    render();
    return;
  }
  const sc = result.structuredContent;
  if (sc && typeof sc === 'object') {
    if (sc.geo) state.geo = sc.geo;
    if (typeof sc.fetchedAt === 'number') state.fetchedAt = sc.fetchedAt;
    if (typeof sc.cached === 'boolean') state.cached = sc.cached;
    if (typeof sc.hideIp === 'boolean') state.hideIp = sc.hideIp;
    if (typeof sc.showTitlebarBadge === 'boolean') state.showTitlebarBadge = sc.showTitlebarBadge;
    if (typeof sc.showComposerBadge === 'boolean') state.showComposerBadge = sc.showComposerBadge;
    if (sc.error) state.error = sc.error;
    else state.error = null;
  }
  render();
}

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

// Register handlers BEFORE connect() so no host notification is missed.
app.ontoolinput = () => {
  state.loading = true;
  render();
};

app.ontoolresult = (result) => {
  applyToolResult(result);
};

app.ontoolcancelled = () => {
  state.loading = false;
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function init() {
  render();
  await app.connect();
  applyHostContext(app.getHostContext());

  // Fallback initial fetch if host opened view without delivering a prior result yet.
  if (!state.geo) {
    try {
      const res = await app.callServerTool({
        name: 'refresh_ip',
        arguments: { refresh: false },
      });
      applyToolResult(res);
    } catch (err) {
      state.loading = false;
      state.error = err?.message || '初始化查询失败';
      render();
    }
  }
}

init().catch((err) => {
  state.loading = false;
  state.error = err?.message || '连接宿主失败';
  render();
});
