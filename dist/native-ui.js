(()=>{(()=>{let E="1.2.0",k=typeof globalThis.__agyIpCheckerBundleHash=="string"?globalThis.__agyIpCheckerBundleHash:E;if(globalThis.__agyIpChecker?.active&&globalThis.__agyIpChecker?.bundleHash===k){globalThis.__agyIpCheckerInitialState&&globalThis.__agyIpChecker.updateState(globalThis.__agyIpCheckerInitialState);return}if(globalThis.__agyIpChecker?.dispose?.(),!document.head||!document.body){if(!globalThis.__agyIpCheckerBootPending){globalThis.__agyIpCheckerBootPending=!0;let d=()=>{delete globalThis.__agyIpCheckerBootPending,$()};document.readyState==="loading"?document.addEventListener("DOMContentLoaded",d,{once:!0}):setTimeout(d,120)}return}$();function $(){let d=!1,H=0,f=new Map,a={geo:null,fetchedAt:0,cached:!1,loading:!1,error:null,prefs:{hideIp:!1,showTitlebarBadge:!0,showComposerBadge:!0},...globalThis.__agyIpCheckerInitialState||{}},t={openPlacement:null,anchorEl:null,popoverEl:null,copiedAt:0,insertedAt:0,mountTimer:null,syncTimer:null,observer:null,styleEl:null};function S(e){if(typeof e!="string")return"\u{1F310}";let r=e.trim().toUpperCase();if(!/^[A-Z]{2}$/.test(r))return"\u{1F310}";let o=127397;return String.fromCodePoint(r.charCodeAt(0)+o,r.charCodeAt(1)+o)}function l(e){return String(e??"\u2014").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function T(e){if(!e)return"\u672A\u83B7\u53D6";let r=[e.city,e.region,e.country].filter(Boolean).map(n=>String(n).trim()),o=[];for(let n of r){let c=o[o.length-1];(!c||c.toLowerCase()!==n.toLowerCase())&&o.push(n)}return o.join(", ")||e.country_code||"\u672A\u77E5"}function D(e){if(!e)return"IP";let r=e.city?String(e.city).trim():"",o=e.country_code?String(e.country_code).trim().toUpperCase():e.country?String(e.country).trim():"";return r&&o?`${r}, ${o}`:r||o||"IP"}function R(e){if(!e)return"\u2014";try{return new Date(e).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"})}catch{return String(e)}}function x(e,r={}){let o=globalThis.__agyIpCheckerHost;if(typeof o!="function")return Promise.reject(new Error("IP Checker host bridge unavailable"));let n=++H;return new Promise((c,p)=>{let s=setTimeout(()=>{f.delete(n),p(new Error("\u8BF7\u6C42\u8D85\u65F6"))},12e3);f.set(n,{resolve:c,reject:p,timer:s});try{o(JSON.stringify({id:n,method:e,params:r}))}catch(i){clearTimeout(s),f.delete(n),p(i)}})}globalThis.__agyIpCheckerReceive=(e,r)=>{let o=f.get(e);o&&(clearTimeout(o.timer),f.delete(e),r&&r.error&&!r.geo&&!r.prefs?o.reject(new Error(r.error)):o.resolve(r))};function m(e){!e||typeof e!="object"||d||("geo"in e&&(a.geo=e.geo),"fetchedAt"in e&&(a.fetchedAt=e.fetchedAt||0),"cached"in e&&(a.cached=!!e.cached),"loading"in e&&(a.loading=!!e.loading),"error"in e&&(a.error=e.error||null),e.prefs&&typeof e.prefs=="object"&&(a.prefs={hideIp:!!e.prefs.hideIp,showTitlebarBadge:e.prefs.showTitlebarBadge!==!1,showComposerBadge:e.prefs.showComposerBadge!==!1}),g())}globalThis.__agyIpCheckerPush=e=>{m(e)};function N(){let e=document.getElementById("agy-ipchecker-style");if(e){t.styleEl=e;return}e=document.createElement("style"),e.id="agy-ipchecker-style",e.textContent=`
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
      `,document.head.appendChild(e),t.styleEl=e}function w(){return a.loading?"loading":a.error||!a.geo?"warn":a.cached?"cached":"live"}function C(e){let r=a.geo,o=S(r?.country_code),n=r?D(r):a.loading?"\u67E5\u8BE2\u4E2D\u2026":"IP \u4E0D\u53EF\u7528",c=a.prefs.hideIp?"\u2022\u2022\u2022":r?.ip||"",p=!!(c&&!a.prefs.hideIp),s=w(),i=t.openPlacement===e&&t.popoverEl?.isConnected,y=e==="titlebar"?"agy-ipc-btn agy-ipc-btn-titlebar":"agy-ipc-btn agy-ipc-btn-composer",v=r?`${o} ${T(r)}${a.prefs.hideIp?"":` (${r.ip})`} \xB7 \u70B9\u51FB\u67E5\u770B\u8BE6\u60C5`:"\u70B9\u51FB\u67E5\u8BE2\u5F53\u524D\u516C\u7F51 IP (ip.sb)";return`
        <button
          type="button"
          class="${y}"
          data-testid="agy-ipchecker-${e}-trigger"
          aria-expanded="${i?"true":"false"}"
          title="${l(v)}"
        >
          <span class="agy-ipc-dot" data-tone="${s}" aria-hidden="true"></span>
          <span class="agy-ipc-flag" aria-hidden="true">${o}</span>
          <span class="agy-ipc-loc">${l(n)}</span>
          ${p?`<span class="agy-ipc-sep" aria-hidden="true">\xB7</span><span class="agy-ipc-ip">${l(c)}</span>`:""}
        </button>
      `}function I(){if(!t.popoverEl||!t.anchorEl||!t.anchorEl.isConnected)return;let e=t.anchorEl.getBoundingClientRect(),r=t.popoverEl,o=r.getBoundingClientRect(),n=window.innerWidth,c=window.innerHeight,p=10,s=t.openPlacement==="titlebar"?e.right-o.width:e.left;s=Math.max(p,Math.min(s,n-o.width-p));let i;t.openPlacement==="composer"?(i=e.top-o.height-8,i<p&&(i=Math.min(c-o.height-p,e.bottom+8))):(i=e.bottom+8,i+o.height>c-p&&(i=Math.max(p,e.top-o.height-8))),r.style.left=`${Math.round(s)}px`,r.style.top=`${Math.round(i)}px`}function h(){t.popoverEl&&(t.popoverEl.remove(),t.popoverEl=null),t.openPlacement=null,t.anchorEl=null,g()}async function j(){a.loading=!0,a.error=null,g();try{let e=await x("geo.refresh",{refresh:!0});m({...e,loading:!1})}catch(e){a.loading=!1,a.error=e?.message||"\u5237\u65B0\u5931\u8D25",g()}}async function _(e){a.prefs={...a.prefs,...e},g();try{let r=await x("prefs.set",e);m(r)}catch{}}function U(e){let r=document.querySelector('.surface-composer-card [data-lexical-editor="true"], .surface-composer-card [contenteditable="true"], [aria-label="Message input"]');if(!r)return!1;r.focus();try{if(document.execCommand?.("insertText",!1,e))return!0}catch{}try{let o=window.getSelection();if(o&&o.rangeCount>0){let n=o.getRangeAt(0);return n.deleteContents(),n.insertNode(document.createTextNode(e)),n.collapse(!1),r.dispatchEvent(new InputEvent("input",{bubbles:!0,data:e,inputType:"insertText"})),!0}}catch{return!1}return!1}function b(){if(!t.openPlacement||!t.anchorEl||!t.anchorEl.isConnected){t.popoverEl&&(t.popoverEl.remove(),t.popoverEl=null);return}t.popoverEl||(t.popoverEl=document.createElement("div"),t.popoverEl.className="agy-ipc-popover",t.popoverEl.setAttribute("data-testid","agy-ipchecker-popover"),t.popoverEl.setAttribute("role","dialog"),t.popoverEl.setAttribute("aria-label","IP \u6240\u5728\u5730\u8BE6\u60C5"),document.body.appendChild(t.popoverEl));let e=a.geo||{},r=S(e.country_code),o=T(e),n=a.prefs.hideIp?"\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022":e.ip||"\u2014",c=e.latitude!=null&&e.longitude!=null?`${e.latitude}, ${e.longitude}`:"\u2014",p=typeof e.offset=="number"?`UTC${e.offset>=0?"+":""}${e.offset/3600}`:"",s=e.timezone?`${e.timezone}${p?` (${p})`:""}`:"\u2014",i=t.copiedAt&&Date.now()-t.copiedAt<1500,y=t.insertedAt&&Date.now()-t.insertedAt<1500,v=!!document.querySelector('.surface-composer-card [contenteditable="true"], [aria-label="Message input"]');t.popoverEl.innerHTML=`
        <div class="agy-ipc-pop-head">
          <div class="agy-ipc-pop-title">
            <span class="agy-ipc-pop-flag" aria-hidden="true">${r}</span>
            <div>
              <div class="agy-ipc-pop-loc">${l(o)}</div>
              <div class="agy-ipc-pop-sub">
                <span class="agy-ipc-tag agy-ipc-cell-mono">${l(n)}</span>
                ${a.geo?a.cached?'<span class="agy-ipc-tag">\u7F13\u5B58</span>':'<span class="agy-ipc-tag agy-ipc-tag-live">\u5B9E\u65F6</span>':""}
              </div>
            </div>
          </div>
          <button type="button" class="agy-ipc-act agy-ipc-act-primary" data-ipc-act="refresh" ${a.loading?"disabled":""}>
            ${a.loading?"\u5237\u65B0\u4E2D\u2026":"\u5237\u65B0"}
          </button>
        </div>

        ${a.error?`<div class="agy-ipc-pop-warn">${l(a.error)}</div>`:""}

        <div class="agy-ipc-grid">
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">\u8FD0\u8425\u5546 (ISP)</div>
            <div class="agy-ipc-cell-val" title="${l(e.isp||e.organization||"\u2014")}">${l(e.isp||e.organization||"\u2014")}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">ASN</div>
            <div class="agy-ipc-cell-val" title="${l(e.asn_organization||"")}">${e.asn?`AS${l(e.asn)}`:"\u2014"}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">\u65F6\u533A</div>
            <div class="agy-ipc-cell-val" title="${l(s)}">${l(s)}</div>
          </div>
          <div class="agy-ipc-cell">
            <div class="agy-ipc-cell-label">\u7ECF\u7EAC\u5EA6</div>
            <div class="agy-ipc-cell-val agy-ipc-cell-mono">${l(c)}</div>
          </div>
        </div>

        <div class="agy-ipc-pop-switches">
          <label class="agy-ipc-switch">
            <input type="checkbox" data-ipc-pref="showTitlebarBadge" ${a.prefs.showTitlebarBadge?"checked":""} />
            <span>\u6807\u9898\u680F\u663E\u793A</span>
          </label>
          <label class="agy-ipc-switch">
            <input type="checkbox" data-ipc-pref="showComposerBadge" ${a.prefs.showComposerBadge?"checked":""} />
            <span>\u8F93\u5165\u6846\u663E\u793A</span>
          </label>
        </div>

        <div class="agy-ipc-pop-foot">
          <span class="agy-ipc-tag">ip.sb \xB7 ${l(R(a.fetchedAt))}</span>
          <div class="agy-ipc-pop-actions">
            <button type="button" class="agy-ipc-act" data-ipc-act="toggle-ip">${a.prefs.hideIp?"\u663E\u793A IP":"\u9690\u85CF IP"}</button>
            ${!a.prefs.hideIp&&e.ip?`<button type="button" class="agy-ipc-act" data-ipc-act="copy">${i?"\u5DF2\u590D\u5236":"\u590D\u5236 IP"}</button>`:""}
            ${v&&a.geo?`<button type="button" class="agy-ipc-act" data-ipc-act="insert">${y?"\u5DF2\u586B\u5165":"\u586B\u5165"}</button>`:""}
          </div>
        </div>
      `,t.popoverEl.querySelector('[data-ipc-act="refresh"]')?.addEventListener("click",()=>{j()}),t.popoverEl.querySelector('[data-ipc-act="toggle-ip"]')?.addEventListener("click",()=>{_({hideIp:!a.prefs.hideIp})}),t.popoverEl.querySelector('[data-ipc-act="copy"]')?.addEventListener("click",async()=>{if(a.geo?.ip)try{await navigator.clipboard.writeText(a.geo.ip),t.copiedAt=Date.now(),b(),setTimeout(()=>{!d&&t.popoverEl?.isConnected&&b()},1550)}catch{}}),t.popoverEl.querySelector('[data-ipc-act="insert"]')?.addEventListener("click",()=>{if(!a.geo)return;let u=a.prefs.hideIp?`${r} ${o}`:`${r} ${o} (${a.geo.ip})`;U(u)&&(t.insertedAt=Date.now(),b(),setTimeout(()=>{!d&&t.popoverEl?.isConnected&&b()},1550))});for(let u of t.popoverEl.querySelectorAll("input[data-ipc-pref]"))u.addEventListener("change",()=>{let q=u.getAttribute("data-ipc-pref");q&&_({[q]:u.checked})});I()}function P(e,r){let o=e.querySelector("button");o&&o.addEventListener("click",n=>{if(n.preventDefault(),n.stopPropagation(),t.openPlacement===r&&t.anchorEl===o){h();return}t.openPlacement=r,t.anchorEl=o,g()})}function A(){let e=document.querySelector('[data-agy-ipchecker-root="titlebar"]');if(!a.prefs.showTitlebarBadge){e&&(t.openPlacement==="titlebar"&&h(),e.remove());return}let r=document.querySelector('[data-testid="titlebar-more-actions"]')||document.querySelector('[data-testid="toggle-overview-panel"]')||document.querySelector('[data-testid="toggle-aux-sidebar"]');if(!r?.parentElement)return;let o=e;(!o||o.parentElement!==r.parentElement)&&(e?.remove(),o=document.createElement("span"),o.className="agy-ipc-root agy-ipc-titlebar-root",o.setAttribute("data-agy-ipchecker-root","titlebar"),r.parentElement.insertBefore(o,r));let n=t.openPlacement==="titlebar"&&!!t.popoverEl?.isConnected,c=`${w()}|${a.geo?.ip||""}|${a.geo?.country_code||""}|${a.geo?.city||""}|${a.prefs.hideIp?1:0}|${a.loading?1:0}|${n?1:0}`;o.dataset.ipcSig!==c&&(o.dataset.ipcSig=c,o.innerHTML=C("titlebar"),P(o,"titlebar")),t.openPlacement==="titlebar"&&(t.anchorEl=o.querySelector("button"))}function B(){let e=[...document.querySelectorAll('[data-agy-ipchecker-root="composer"]')];if(!a.prefs.showComposerBadge){for(let o of e)o.remove();t.openPlacement==="composer"&&h();return}let r=new Set;for(let o of document.querySelectorAll('[data-testid="model-selector-trigger"]')){if(!o.closest(".surface-composer-card"))continue;let c=o;for(;c.parentElement&&getComputedStyle(c.parentElement).display!=="flex";)c=c.parentElement;let p=c.parentElement;if(!p)continue;let s=c;for(;s.nextElementSibling&&s.nextElementSibling.hasAttribute?.("data-agy-powertools-root");)s=s.nextElementSibling;let i=p.querySelector(':scope > [data-agy-ipchecker-root="composer"]');i?s.nextSibling!==i&&s!==i&&p.insertBefore(i,s.nextSibling):(i=document.createElement("span"),i.className="agy-ipc-root agy-ipc-composer-root",i.setAttribute("data-agy-ipchecker-root","composer"),p.insertBefore(i,s.nextSibling)),r.add(i);let y=t.openPlacement==="composer"&&t.anchorEl&&i.contains(t.anchorEl),v=y&&!!t.popoverEl?.isConnected,u=`${w()}|${a.geo?.ip||""}|${a.geo?.country_code||""}|${a.geo?.city||""}|${a.prefs.hideIp?1:0}|${a.loading?1:0}|${v?1:0}`;i.dataset.ipcSig!==u&&(i.dataset.ipcSig=u,i.innerHTML=C("composer"),P(i,"composer")),y&&(t.anchorEl=i.querySelector("button"))}for(let o of e)r.has(o)||o.remove()}function g(){d||(N(),A(),B(),b())}function F(){d||t.mountTimer||(t.mountTimer=setTimeout(()=>{t.mountTimer=null,d||g()},80))}function L(e){if(!t.popoverEl||!t.openPlacement)return;let r=e.target;t.popoverEl.contains(r)||t.anchorEl&&t.anchorEl.contains(r)||h()}function z(e){e.key==="Escape"&&t.openPlacement&&h()}function M(){t.openPlacement&&I()}document.addEventListener("pointerdown",L,!0),document.addEventListener("keydown",z,!0),window.addEventListener("resize",M),typeof MutationObserver=="function"&&(t.observer=new MutationObserver(e=>{for(let r of e)if(!(r.target&&r.target.closest?.('[data-agy-ipchecker-root],[data-testid="agy-ipchecker-popover"]'))){F();break}}),t.observer.observe(document.body,{childList:!0,subtree:!0})),t.syncTimer=setInterval(()=>{d||(A(),B())},2500),globalThis.__agyIpChecker={version:E,bundleHash:k,active:!0,updateState:m,dispose(){d=!0,clearTimeout(t.mountTimer),clearInterval(t.syncTimer),t.observer?.disconnect(),document.removeEventListener("pointerdown",L,!0),document.removeEventListener("keydown",z,!0),window.removeEventListener("resize",M),t.popoverEl?.remove();for(let e of document.querySelectorAll("[data-agy-ipchecker-root]"))e.remove();t.styleEl?.remove();for(let e of f.values())clearTimeout(e.timer),e.reject(new Error("Disposed"));f.clear(),delete globalThis.__agyIpChecker,delete globalThis.__agyIpCheckerReceive,delete globalThis.__agyIpCheckerPush}},g(),a.geo||x("state.get",{}).then(m).catch(()=>{})}})();})();
