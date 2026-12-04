(() => {
  const VERSION = '1.2.0';
  const BUNDLE_HASH = typeof globalThis.__agyIpCheckerBundleHash === 'string'
    ? globalThis.__agyIpCheckerBundleHash
    : VERSION;

  if (
    globalThis.__agyIpChecker?.active &&
    globalThis.__agyIpChecker?.bundleHash === BUNDLE_HASH
  ) {
    if (globalThis.__agyIpCheckerInitialState) {
      globalThis.__agyIpChecker.updateState(globalThis.__agyIpCheckerInitialState);
    }
    return;
  }

  globalThis.__agyIpChecker?.dispose?.();

  if (!document.head || !document.body) {
    if (!globalThis.__agyIpCheckerBootPending) {
      globalThis.__agyIpCheckerBootPending = true;
      const retry = () => {
        delete globalThis.__agyIpCheckerBootPending;
        boot();
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', retry, { once: true });
      } else {
        setTimeout(retry, 120);
      }
    }
    return;
  }

  boot();

  function boot() {
    let disposed = false;
    let seq = 0;
    const pendingRequests = new Map();

    const state = {
      geo: null,
      fetchedAt: 0,
      cached: false,
      loading: false,
      error: null,
      prefs: {
        hideIp: false,
        showTitlebarBadge: true,
        showComposerBadge: true,
      },
      ...(globalThis.__agyIpCheckerInitialState || {}),
    };

    const ui = {
      openPlacement: null, // 'titlebar' | 'composer' | null
      anchorEl: null,
      popoverEl: null,
      copiedAt: 0,
      insertedAt: 0,
      mountTimer: null,
      syncTimer: null,
      observer: null,
      styleEl: null,
    };

    function countryCodeToFlag(code) {
      if (typeof code !== 'string') return '🌐';
      const clean = code.trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(clean)) return '🌐';
      const offset = 0x1f1e6 - 65;
      return String.fromCodePoint(clean.charCodeAt(0) + offset, clean.charCodeAt(1) + offset);
    }

    function escapeHtml(value) {
      return String(value ?? '—')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function formatLocation(geo) {
      if (!geo) return '未获取';
      const raw = [geo.city, geo.region, geo.country].filter(Boolean).map((v) => String(v).trim());
      const deduped = [];
      for (const part of raw) {
        const prev = deduped[deduped.length - 1];
        if (!prev || prev.toLowerCase() !== part.toLowerCase()) deduped.push(part);
      }
      return deduped.join(', ') || geo.country_code || '未知';
    }

    function formatShortLocation(geo) {
      if (!geo) return 'IP';
      const city = geo.city ? String(geo.city).trim() : '';
      const country = geo.country_code ? String(geo.country_code).trim().toUpperCase() : (geo.country ? String(geo.country).trim() : '');
      if (city && country) return `${city}, ${country}`;
      return city || country || 'IP';
    }

    function formatTime(ms) {
      if (!ms) return '—';
      try {
        return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      } catch {
        return String(ms);
      }
    }

    function callHost(method, params = {}) {
      const binding = globalThis.__agyIpCheckerHost;
      if (typeof binding !== 'function') {
        return Promise.reject(new Error('IP Checker host bridge unavailable'));
      }
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingRequests.delete(id);
          reject(new Error('请求超时'));
        }, 12_000);
        pendingRequests.set(id, { resolve, reject, timer });
        try {
          binding(JSON.stringify({ id, method, params }));
        } catch (err) {
          clearTimeout(timer);
          pendingRequests.delete(id);
          reject(err);
        }
      });
    }

    globalThis.__agyIpCheckerReceive = (id, payload) => {
      const pending = pendingRequests.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRequests.delete(id);
      if (payload && payload.error && !payload.geo && !payload.prefs) {
        pending.reject(new Error(payload.error));
      } else {
        pending.resolve(payload);
      }
    };

    function applyState(next) {
      if (!next || typeof next !== 'object' || disposed) return;
      if ('geo' in next) state.geo = next.geo;
      if ('fetchedAt' in next) state.fetchedAt = next.fetchedAt || 0;
      if ('cached' in next) state.cached = Boolean(next.cached);
      if ('loading' in next) state.loading = Boolean(next.loading);
      if ('error' in next) state.error = next.error || null;
      if (next.prefs && typeof next.prefs === 'object') {
        state.prefs = {
          hideIp: Boolean(next.prefs.hideIp),
          showTitlebarBadge: next.prefs.showTitlebarBadge !== false,
          showComposerBadge: next.prefs.showComposerBadge !== false,
        };
      }
      renderAll();
    }

    globalThis.__agyIpCheckerPush = (next) => {
      applyState(next);
    };

    function ensureStyle() {
      let style = document.getElementById('agy-ipchecker-style');
      if (style) {
        ui.styleEl = style;
        return;
      }
      style = document.createElement('style');
      style.id = 'agy-ipchecker-style';
      style.textContent = `
        .agy-ipc-root {
          --ipc-bg: var(--card, #ffffff);
          --ipc-fg: var(--foreground, #1f2328);
          --ipc-muted: var(--muted-foreground, #656d76);
          --ipc-sec: var(--secondary, rgba(127, 127, 127, 0.12));
          --ipc-border: var(--border, rgba(127, 127, 127, 0.24));
          --ipc-primary: var(--primary, #2563eb);
          --ipc-success: var(--success, #16a34a);
          --ipc-warn: var(--warning, #d97706);
          --ipc-err: var(--error, #dc2626);
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          position: relative;
          font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
          -webkit-app-region: no-drag;
        }
        :root.dark .agy-ipc-root, body.dark .agy-ipc-root,
        :root.dark .agy-ipc-popover, body.dark .agy-ipc-popover {
          --ipc-bg: var(--card, #1c2128);
          --ipc-fg: var(--foreground, #e6edf3);
          --ipc-muted: var(--muted-foreground, #8b949e);
          --ipc-sec: var(--secondary, rgba(255, 255, 255, 0.08));
          --ipc-border: var(--border, rgba(255, 255, 255, 0.14));
        }
        .agy-ipc-btn {
          appearance: none;
          border: 1px solid transparent;
          background: transparent;
          color: var(--ipc-muted);
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 28px;
          padding: 0 8px;
          border-radius: 7px;
          font: inherit;
          font-size: 12px;
          font-weight: 500;
          line-height: 1;
          cursor: pointer;
          white-space: nowrap;
          max-width: 240px;
          transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
          -webkit-app-region: no-drag;
        }
        .agy-ipc-btn-titlebar {
          height: 26px;
          padding: 0 8px;
          border-radius: 7px;
          background: color-mix(in srgb, var(--ipc-sec) 55%, transparent);
          border-color: color-mix(in srgb, var(--ipc-border) 65%, transparent);
          color: var(--ipc-fg);
        }
        .agy-ipc-btn:hover,
        .agy-ipc-btn[aria-expanded="true"] {
          background: color-mix(in srgb, var(--ipc-fg) 8%, transparent);
          color: var(--ipc-fg);
        }
        .agy-ipc-btn-titlebar:hover,
        .agy-ipc-btn-titlebar[aria-expanded="true"] {
          background: var(--ipc-sec);
          border-color: var(--ipc-border);
        }
        .agy-ipc-dot {
          width: 6px;
          height: 6px;
          border-radius: 999px;
          flex-shrink: 0;
          background: var(--ipc-muted);
        }
        .agy-ipc-dot[data-tone="live"] { background: var(--ipc-success); }
        .agy-ipc-dot[data-tone="cached"] { background: var(--ipc-primary); }
        .agy-ipc-dot[data-tone="warn"] { background: var(--ipc-warn); }
        .agy-ipc-dot[data-tone="loading"] {
          background: var(--ipc-primary);
          animation: agy-ipc-pulse 1s ease-in-out infinite;
        }
        @keyframes agy-ipc-pulse {
          0%, 100% { opacity: 0.4; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.1); }
        }
        .agy-ipc-flag {
          font-size: 13px;
          line-height: 1;
          flex-shrink: 0;
        }
        .agy-ipc-loc {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .agy-ipc-ip {
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 11px;
          color: var(--ipc-muted);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .agy-ipc-sep {
          color: var(--ipc-muted);
          opacity: 0.55;
        }
        @media (max-width: 1020px) {
          .agy-ipc-btn-titlebar .agy-ipc-ip,
          .agy-ipc-btn-titlebar .agy-ipc-sep {
            display: none;
          }
        }
        @container input-footer (max-width: 540px) {
          .agy-ipc-btn-composer .agy-ipc-ip,
          .agy-ipc-btn-composer .agy-ipc-sep {
            display: none;
          }
        }
        @container input-footer (max-width: 400px) {
          .agy-ipc-btn-composer .agy-ipc-loc {
            display: none;
          }
          .agy-ipc-btn-composer {
            padding: 0 6px;
          }
        }
        .agy-ipc-popover {
          --ipc-bg: var(--card, #ffffff);
          --ipc-fg: var(--foreground, #1f2328);
          --ipc-muted: var(--muted-foreground, #656d76);
          --ipc-sec: var(--secondary, rgba(127, 127, 127, 0.12));
          --ipc-border: var(--border, rgba(127, 127, 127, 0.24));
          --ipc-primary: var(--primary, #2563eb);
          --ipc-success: var(--success, #16a34a);
          --ipc-warn: var(--warning, #d97706);
          --ipc-err: var(--error, #dc2626);
          position: fixed;
          z-index: 99999;
          width: 316px;
          max-width: calc(100vw - 20px);
          background: var(--ipc-bg);
          color: var(--ipc-fg);
          border: 1px solid var(--ipc-border);
          border-radius: 12px;
          padding: 12px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
          font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
          font-size: 12.5px;
          line-height: 1.45;
          display: flex;
          flex-direction: column;
          gap: 10px;
          -webkit-app-region: no-drag;
        }
        .agy-ipc-pop-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .agy-ipc-pop-title {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .agy-ipc-pop-flag {
          font-size: 22px;
          line-height: 1;
          flex-shrink: 0;
        }
        .agy-ipc-pop-loc {
          font-size: 13.5px;
          font-weight: 600;
          color: var(--ipc-fg);
          word-break: break-word;
        }
        .agy-ipc-pop-sub {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 2px;
        }
        .agy-ipc-tag {
          font-size: 10.5px;
          padding: 1px 6px;
          border-radius: 999px;
          background: var(--ipc-sec);
          color: var(--ipc-muted);
        }
        .agy-ipc-tag-live {
          background: color-mix(in srgb, var(--ipc-success) 16%, transparent);
          color: var(--ipc-success);
        }
        .agy-ipc-pop-warn {
          font-size: 11.5px;
          padding: 6px 8px;
          border-radius: 7px;
          background: color-mix(in srgb, var(--ipc-warn) 14%, transparent);
          color: var(--ipc-warn);
        }
        .agy-ipc-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
        }
        .agy-ipc-cell {
          background: color-mix(in srgb, var(--ipc-sec) 45%, transparent);
          border: 1px solid color-mix(in srgb, var(--ipc-border) 65%, transparent);
          border-radius: 8px;
          padding: 6px 8px;
          min-width: 0;
        }
        .agy-ipc-cell-label {
          font-size: 10.5px;
          color: var(--ipc-muted);
          margin-bottom: 2px;
        }
        .agy-ipc-cell-val {
          font-size: 12px;
          font-weight: 500;
          color: var(--ipc-fg);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .agy-ipc-cell-mono {
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        }
        .agy-ipc-pop-switches {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 8px;
          border-radius: 8px;
          background: color-mix(in srgb, var(--ipc-sec) 35%, transparent);
          font-size: 11.5px;
          color: var(--ipc-muted);
        }
        .agy-ipc-switch {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          user-select: none;
          color: var(--ipc-fg);
        }
        .agy-ipc-switch input {
          margin: 0;
          accent-color: var(--ipc-primary);
          cursor: pointer;
        }
        .agy-ipc-pop-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          flex-wrap: wrap;
          padding-top: 6px;
          border-top: 1px solid var(--ipc-border);
        }
        .agy-ipc-pop-actions {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-wrap: wrap;
        }
        .agy-ipc-act {
          appearance: none;
          border: 1px solid var(--ipc-border);
          background: transparent;
          color: var(--ipc-fg);
          border-radius: 6px;
          padding: 4px 8px;
          font: inherit;
          font-size: 11.5px;
          font-weight: 500;
          cursor: pointer;
        }
        .agy-ipc-act:hover:not(:disabled) {
          background: var(--ipc-sec);
        }
        .agy-ipc-act:disabled {
          opacity: 0.55;
          cursor: default;
        }
        .agy-ipc-act-primary {
          border-color: color-mix(in srgb, var(--ipc-primary) 55%, var(--ipc-border));
          color: var(--ipc-primary);
        }
      `;
      document.head.appendChild(style);
      ui.styleEl = style;
    }

    function getTone() {
      if (state.loading) return 'loading';
      if (state.error || !state.geo) return 'warn';
      return state.cached ? 'cached' : 'live';
    }

    function buildBadgeHtml(placement) {
      const geo = state.geo;
      const flag = countryCodeToFlag(geo?.country_code);
      const shortLoc = geo ? formatShortLocation(geo) : (state.loading ? '查询中…' : 'IP 不可用');
      const ipText = state.prefs.hideIp ? '•••' : (geo?.ip || '');
      const showIpSegment = Boolean(ipText && !state.prefs.hideIp);
      const tone = getTone();
      const expanded = ui.openPlacement === placement && ui.popoverEl?.isConnected;
      const btnClass = placement === 'titlebar' ? 'agy-ipc-btn agy-ipc-btn-titlebar' : 'agy-ipc-btn agy-ipc-btn-composer';
      const titleText = geo
        ? `${flag} ${formatLocation(geo)}${state.prefs.hideIp ? '' : ` (${geo.ip})`} · 点击查看详情`
        : '点击查询当前公网 IP (ip.sb)';

      return `
        <button
          type="button"
          class="${btnClass}"
          data-testid="agy-ipchecker-${placement}-trigger"
          aria-expanded="${expanded ? 'true' : 'false'}"
          title="${escapeHtml(titleText)}"
        >
          <span class="agy-ipc-dot" data-tone="${tone}" aria-hidden="true"></span>
          <span class="agy-ipc-flag" aria-hidden="true">${flag}</span>
          <span class="agy-ipc-loc">${escapeHtml(shortLoc)}</span>
          ${showIpSegment ? `<span class="agy-ipc-sep" aria-hidden="true">·</span><span class="agy-ipc-ip">${escapeHtml(ipText)}</span>` : ''}
        </button>
      `;
    }

    function positionPopover() {
      if (!ui.popoverEl || !ui.anchorEl || !ui.anchorEl.isConnected) return;
      const rect = ui.anchorEl.getBoundingClientRect();
      const pop = ui.popoverEl;
      const popRect = pop.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 10;

      let left = ui.openPlacement === 'titlebar'
        ? rect.right - popRect.width
        : rect.left;
      left = Math.max(margin, Math.min(left, vw - popRect.width - margin));

      let top;
      if (ui.openPlacement === 'composer') {
        top = rect.top - popRect.height - 8;
        if (top < margin) top = Math.min(vh - popRect.height - margin, rect.bottom + 8);
      } else {
        top = rect.bottom + 8;
        if (top + popRect.height > vh - margin) {
          top = Math.max(margin, rect.top - popRect.height - 8);
        }
      }

      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    }

    function closePopover() {
      if (ui.popoverEl) {
        ui.popoverEl.remove();
        ui.popoverEl = null;
      }
      ui.openPlacement = null;
      ui.anchorEl = null;
      renderAll();
    }

    async function handleRefresh() {
      state.loading = true;
      state.error = null;
      renderAll();
      try {
        const res = await callHost('geo.refresh', { refresh: true });
        applyState({ ...res, loading: false });
      } catch (err) {
        state.loading = false;
        state.error = err?.message || '刷新失败';
        renderAll();
      }
    }

    async function handlePrefPatch(patch) {
      state.prefs = { ...state.prefs, ...patch };
      renderAll();
      try {
        const res = await callHost('prefs.set', patch);
        applyState(res);
      } catch {
        // Keep optimistic state on transient error.
      }
    }

    function insertTextIntoComposer(text) {
      const editor = document.querySelector('.surface-composer-card [data-lexical-editor="true"], .surface-composer-card [contenteditable="true"], [aria-label="Message input"]');
      if (!editor) return false;
      editor.focus();
      try {
        if (document.execCommand?.('insertText', false, text)) {
          return true;
        }
      } catch {
        // Fallback below.
      }
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(text));
          range.collapse(false);
          editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
          return true;
        }
      } catch {
        return false;
      }
      return false;
    }

    function renderPopover() {
      if (!ui.openPlacement || !ui.anchorEl || !ui.anchorEl.isConnected) {
        if (ui.popoverEl) {
          ui.popoverEl.remove();
          ui.popoverEl = null;
        }
        return;
      }

      if (!ui.popoverEl) {
        ui.popoverEl = document.createElement('div');
        ui.popoverEl.className = 'agy-ipc-popover';
        ui.popoverEl.setAttribute('data-testid', 'agy-ipchecker-popover');
        ui.popoverEl.setAttribute('role', 'dialog');
        ui.popoverEl.setAttribute('aria-label', 'IP 所在地详情');
        document.body.appendChild(ui.popoverEl);
      }

      const geo = state.geo || {};
      const flag = countryCodeToFlag(geo.country_code);
      const location = formatLocation(geo);
      const ipDisplay = state.prefs.hideIp ? '•••.•••.•••.•••' : (geo.ip || '—');
      const coords = geo.latitude != null && geo.longitude != null ? `${geo.latitude}, ${geo.longitude}` : '—';
      const offsetHours = typeof geo.offset === 'number' ? `UTC${geo.offset >= 0 ? '+' : ''}${geo.offset / 3600}` : '';
      const tzDisplay = geo.timezone ? `${geo.timezone}${offsetHours ? ` (${offsetHours})` : ''}` : '—';
      const copied = ui.copiedAt && Date.now() - ui.copiedAt < 1500;
      const inserted = ui.insertedAt && Date.now() - ui.insertedAt < 1500;
      const hasComposer = Boolean(document.querySelector('.surface-composer-card [contenteditable="true"], [aria-label="Message input"]'));

      ui.popoverEl.innerHTML = `
        <div class="agy-ipc-pop-head">
          <div class="agy-ipc-pop-title">
            <span class="agy-ipc-pop-flag" aria-hidden="true">${flag}</span>
            <div>
              <div class="agy-ipc-pop-loc">${escapeHtml(location)}</div>
              <div class="agy-ipc-pop-sub">
                <span class="agy-ipc-tag agy-ipc-cell-mono">${escapeHtml(ipDisplay)}</span>
                ${state.geo ? (state.cached ? '<span class="agy-ipc-tag">缓存</span>' : '<span class="agy-ipc-tag agy-ipc-tag-live">实时</span>') : ''}
              </div>
            </div>
          </div>
          <button type="button" class="agy-ipc-act agy-ipc-act-primary" data-ipc-act="refresh" ${state.loading ? 'disabled' : ''}>
            ${state.loading ? '刷新中…' : '刷新'}
          </button>
        </div>

        ${state.error ? `<div class="agy-ipc-pop-warn">${escapeHtml(state.error)}</div>` : ''}

        <div class="agy-ipc-grid">
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">运营商 (ISP)</div>
            <div class="agy-ipc-cell-val" title="${escapeHtml(geo.isp || geo.organization || '—')}">${escapeHtml(geo.isp || geo.organization || '—')}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">ASN</div>
            <div class="agy-ipc-cell-val" title="${escapeHtml(geo.asn_organization || '')}">${geo.asn ? `AS${escapeHtml(geo.asn)}` : '—'}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">时区</div>
            <div class="agy-ipc-cell-val" title="${escapeHtml(tzDisplay)}">${escapeHtml(tzDisplay)}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">经纬度</div>
            <div class="agy-ipc-cell-val agy-ipc-cell-mono">${escapeHtml(coords)}</div>
          </div>
        </div>

        <div class="agy-ipc-pop-switches">
          <label class="agy-ipc-switch">
            <input type="checkbox" data-ipc-pref="showTitlebarBadge" ${state.prefs.showTitlebarBadge ? 'checked' : ''} />
            <span>标题栏显示</span>
          </label>
          <label class="agy-ipc-switch">
            <input type="checkbox" data-ipc-pref="showComposerBadge" ${state.prefs.showComposerBadge ? 'checked' : ''} />
            <span>输入框显示</span>
          </label>
        </div>

        <div class="agy-ipc-pop-foot">
          <span class="agy-ipc-tag">ip.sb · ${escapeHtml(formatTime(state.fetchedAt))}</span>
          <div class="agy-ipc-pop-actions">
            <button type="button" class="agy-ipc-act" data-ipc-act="toggle-ip">${state.prefs.hideIp ? '显示 IP' : '隐藏 IP'}</button>
            ${!state.prefs.hideIp && geo.ip ? `<button type="button" class="agy-ipc-act" data-ipc-act="copy">${copied ? '已复制' : '复制 IP'}</button>` : ''}
            ${hasComposer && state.geo ? `<button type="button" class="agy-ipc-act" data-ipc-act="insert">${inserted ? '已填入' : '填入'}</button>` : ''}
          </div>
        </div>
      `;

      ui.popoverEl.querySelector('[data-ipc-act="refresh"]')?.addEventListener('click', () => {
        void handleRefresh();
      });

      ui.popoverEl.querySelector('[data-ipc-act="toggle-ip"]')?.addEventListener('click', () => {
        void handlePrefPatch({ hideIp: !state.prefs.hideIp });
      });

      ui.popoverEl.querySelector('[data-ipc-act="copy"]')?.addEventListener('click', async () => {
        if (!state.geo?.ip) return;
        try {
          await navigator.clipboard.writeText(state.geo.ip);
          ui.copiedAt = Date.now();
          renderPopover();
          setTimeout(() => {
            if (!disposed && ui.popoverEl?.isConnected) renderPopover();
          }, 1550);
        } catch {
          // Ignore clipboard error.
        }
      });

      ui.popoverEl.querySelector('[data-ipc-act="insert"]')?.addEventListener('click', () => {
        if (!state.geo) return;
        const summary = state.prefs.hideIp
          ? `${flag} ${location}`
          : `${flag} ${location} (${state.geo.ip})`;
        if (insertTextIntoComposer(summary)) {
          ui.insertedAt = Date.now();
          renderPopover();
          setTimeout(() => {
            if (!disposed && ui.popoverEl?.isConnected) renderPopover();
          }, 1550);
        }
      });

      for (const checkbox of ui.popoverEl.querySelectorAll('input[data-ipc-pref]')) {
        checkbox.addEventListener('change', () => {
          const key = checkbox.getAttribute('data-ipc-pref');
          if (!key) return;
          void handlePrefPatch({ [key]: checkbox.checked });
        });
      }

      positionPopover();
    }

    function bindTrigger(rootEl, placement) {
      const btn = rootEl.querySelector('button');
      if (!btn) return;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (ui.openPlacement === placement && ui.anchorEl === btn) {
          closePopover();
          return;
        }
        ui.openPlacement = placement;
        ui.anchorEl = btn;
        renderAll();
      });
    }

    function mountTitlebar() {
      const existing = document.querySelector('[data-agy-ipchecker-root="titlebar"]');
      if (!state.prefs.showTitlebarBadge) {
        if (existing) {
          if (ui.openPlacement === 'titlebar') closePopover();
          existing.remove();
        }
        return;
      }

      const anchor = document.querySelector('[data-testid="titlebar-more-actions"]')
        || document.querySelector('[data-testid="toggle-overview-panel"]')
        || document.querySelector('[data-testid="toggle-aux-sidebar"]');

      if (!anchor?.parentElement) return;

      let rootEl = existing;
      if (!rootEl || rootEl.parentElement !== anchor.parentElement) {
        existing?.remove();
        rootEl = document.createElement('span');
        rootEl.className = 'agy-ipc-root agy-ipc-titlebar-root';
        rootEl.setAttribute('data-agy-ipchecker-root', 'titlebar');
        anchor.parentElement.insertBefore(rootEl, anchor);
      }

      const expanded = ui.openPlacement === 'titlebar' && Boolean(ui.popoverEl?.isConnected);
      const nextSig = `${getTone()}|${state.geo?.ip || ''}|${state.geo?.country_code || ''}|${state.geo?.city || ''}|${state.prefs.hideIp ? 1 : 0}|${state.loading ? 1 : 0}|${expanded ? 1 : 0}`;
      if (rootEl.dataset.ipcSig !== nextSig) {
        rootEl.dataset.ipcSig = nextSig;
        rootEl.innerHTML = buildBadgeHtml('titlebar');
        bindTrigger(rootEl, 'titlebar');
      }
      if (ui.openPlacement === 'titlebar') {
        ui.anchorEl = rootEl.querySelector('button');
      }
    }

    function mountComposers() {
      const staleRoots = [...document.querySelectorAll('[data-agy-ipchecker-root="composer"]')];
      if (!state.prefs.showComposerBadge) {
        for (const el of staleRoots) el.remove();
        if (ui.openPlacement === 'composer') closePopover();
        return;
      }

      const validRoots = new Set();
      for (const model of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
        const card = model.closest('.surface-composer-card');
        if (!card) continue;

        let anchor = model;
        while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') {
          anchor = anchor.parentElement;
        }
        const parent = anchor.parentElement;
        if (!parent) continue;

        // Place neatly after agy-powertools ring root if it sits right next to the model selector.
        let insertAfter = anchor;
        while (
          insertAfter.nextElementSibling &&
          insertAfter.nextElementSibling.hasAttribute?.('data-agy-powertools-root')
        ) {
          insertAfter = insertAfter.nextElementSibling;
        }

        let rootEl = parent.querySelector(':scope > [data-agy-ipchecker-root="composer"]');
        if (!rootEl) {
          rootEl = document.createElement('span');
          rootEl.className = 'agy-ipc-root agy-ipc-composer-root';
          rootEl.setAttribute('data-agy-ipchecker-root', 'composer');
          parent.insertBefore(rootEl, insertAfter.nextSibling);
        } else if (insertAfter.nextSibling !== rootEl && insertAfter !== rootEl) {
          parent.insertBefore(rootEl, insertAfter.nextSibling);
        }

        validRoots.add(rootEl);
        const wasActiveAnchor = ui.openPlacement === 'composer' && ui.anchorEl && rootEl.contains(ui.anchorEl);
        const expanded = wasActiveAnchor && Boolean(ui.popoverEl?.isConnected);
        const nextSig = `${getTone()}|${state.geo?.ip || ''}|${state.geo?.country_code || ''}|${state.geo?.city || ''}|${state.prefs.hideIp ? 1 : 0}|${state.loading ? 1 : 0}|${expanded ? 1 : 0}`;
        if (rootEl.dataset.ipcSig !== nextSig) {
          rootEl.dataset.ipcSig = nextSig;
          rootEl.innerHTML = buildBadgeHtml('composer');
          bindTrigger(rootEl, 'composer');
        }
        if (wasActiveAnchor) {
          ui.anchorEl = rootEl.querySelector('button');
        }
      }

      for (const el of staleRoots) {
        if (!validRoots.has(el)) el.remove();
      }
    }

    function renderAll() {
      if (disposed) return;
      ensureStyle();
      mountTitlebar();
      mountComposers();
      renderPopover();
    }

    function scheduleMount() {
      if (disposed || ui.mountTimer) return;
      ui.mountTimer = setTimeout(() => {
        ui.mountTimer = null;
        if (!disposed) renderAll();
      }, 80);
    }

    function onDocumentPointerDown(event) {
      if (!ui.popoverEl || !ui.openPlacement) return;
      const target = event.target;
      if (ui.popoverEl.contains(target)) return;
      if (ui.anchorEl && ui.anchorEl.contains(target)) return;
      closePopover();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape' && ui.openPlacement) {
        closePopover();
      }
    }

    function onWindowResize() {
      if (ui.openPlacement) positionPopover();
    }

    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onWindowResize);

    if (typeof MutationObserver === 'function') {
      ui.observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.target && m.target.closest?.('[data-agy-ipchecker-root],[data-testid="agy-ipchecker-popover"]')) {
            continue;
          }
          scheduleMount();
          break;
        }
      });
      ui.observer.observe(document.body, { childList: true, subtree: true });
    }

    ui.syncTimer = setInterval(() => {
      if (!disposed) {
        mountTitlebar();
        mountComposers();
      }
    }, 2500);

    globalThis.__agyIpChecker = {
      version: VERSION,
      bundleHash: BUNDLE_HASH,
      active: true,
      updateState: applyState,
      dispose() {
        disposed = true;
        clearTimeout(ui.mountTimer);
        clearInterval(ui.syncTimer);
        ui.observer?.disconnect();
        document.removeEventListener('pointerdown', onDocumentPointerDown, true);
        document.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('resize', onWindowResize);
        ui.popoverEl?.remove();
        for (const el of document.querySelectorAll('[data-agy-ipchecker-root]')) {
          el.remove();
        }
        ui.styleEl?.remove();
        for (const p of pendingRequests.values()) {
          clearTimeout(p.timer);
          p.reject(new Error('Disposed'));
        }
        pendingRequests.clear();
        delete globalThis.__agyIpChecker;
        delete globalThis.__agyIpCheckerReceive;
        delete globalThis.__agyIpCheckerPush;
      },
    };

    renderAll();

    if (!state.geo) {
      void callHost('state.get', {}).then(applyState).catch(() => {});
    }
  }
})();
