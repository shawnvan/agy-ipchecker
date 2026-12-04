(()=>{function h(e){if(typeof e!="string")return"\u{1F310}";let t=e.trim().toUpperCase();if(!/^[A-Z]{2}$/.test(t))return"\u{1F310}";let o=127397;return String.fromCodePoint(t.charCodeAt(0)+o,t.charCodeAt(1)+o)}function v(e,{includeCity:t=!0,includeRegion:o=!0}={}){if(!e||typeof e!="object")return[];let r=[];t&&e.city&&r.push(String(e.city).trim()),o&&e.region&&r.push(String(e.region).trim()),e.country?r.push(String(e.country).trim()):e.country_code&&r.push(String(e.country_code).trim().toUpperCase());let s=[];for(let c of r){if(!c)continue;let d=s[s.length-1];(!d||d.toLowerCase()!==c.toLowerCase())&&s.push(c)}return s}function b(e,t="\u672A\u77E5\u4F4D\u7F6E"){return e&&(v(e).join(", ")||e.country_code)||t}var g={hideIp:!1,showBadge:!0,autoRefreshMinutes:5},P=new Set([0,1,5,15,30]);function w(e){let t=Number(e?.autoRefreshMinutes),o=P.has(t)?t:g.autoRefreshMinutes;return{hideIp:!!e?.hideIp,showBadge:e?.showBadge!==!1,autoRefreshMinutes:o}}function $(e,t={}){if(!e)return"Unable to query IP geolocation from ip.sb.";let o=h(e.country_code),r=v(e).join(", ")||e.country_code||"Unknown",s=e.isp||e.organization||"",d=[t.hideIp?"[IP hidden]":e.ip||"unknown IP",s,e.timezone].filter(Boolean).join(" | ");return`${o} ${r} (${d})`}var T=document.body?.dataset?.surface||"popup",m=document.getElementById("root"),n={geo:null,fetchedAt:0,cached:!1,loading:!0,error:null,prefs:{...g}},y=null;typeof chrome<"u"&&chrome.windows?.getCurrent&&chrome.windows.getCurrent().then(e=>{y=e?.id??null}).catch(()=>{});function a(e){return String(e??"\u2014").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function S(e){if(!e)return"\u2014";try{return new Date(e).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"})}catch{return String(e)}}async function u(e,t=1){try{let o=await chrome.runtime.sendMessage(e);if(o&&typeof o=="object")return o;throw new Error("\u6269\u5C55\u540E\u53F0\u672A\u54CD\u5E94")}catch(o){let r=String(o?.message||"");if(t>0&&/Receiving end does not exist|Could not establish connection/i.test(r))return await new Promise(s=>setTimeout(s,120)),u(e,t-1);throw o}}function p(e){if(n.loading=!1,!e||typeof e!="object"){l();return}"geo"in e&&(n.geo=e.geo),typeof e.fetchedAt=="number"&&(n.fetchedAt=e.fetchedAt),typeof e.cached=="boolean"&&(n.cached=e.cached),e.prefs&&(n.prefs=w(e.prefs)),n.error=e.error||null,l()}function E(e,t,o){e.textContent=t,setTimeout(()=>{e.isConnected&&(e.textContent=o)},1400)}function l(){let e=T==="popup"&&typeof chrome?.sidePanel?.open=="function";if(n.loading&&!n.geo){m.innerHTML=`
      <div class="card">
        <div class="header">
          <span class="badge">ip.sb GeoIP</span>
        </div>
        <div class="loading">\u6B63\u5728\u67E5\u8BE2\u5F53\u524D\u516C\u7F51 IP \u6240\u5728\u5730\u2026</div>
      </div>
    `;return}if(n.error&&!n.geo){m.innerHTML=`
      <div class="card">
        <div class="header">
          <span class="badge badge-warn">\u8FDE\u63A5\u5931\u8D25</span>
          <button id="btn-refresh" class="btn btn-primary" type="button">\u91CD\u8BD5</button>
        </div>
        <div class="error-box">${a(n.error)}</div>
      </div>
    `,I();return}let t=n.geo||{},o=h(t.country_code),r=b(t),s=n.prefs.hideIp?"\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022":t.ip||"\u2014",c=t.latitude!=null&&t.longitude!=null?`${t.latitude}, ${t.longitude}`:"\u2014",d=typeof t.offset=="number"?`UTC${t.offset>=0?"+":""}${t.offset/3600}`:"",i=t.timezone?`${t.timezone}${d?` (${d})`:""}`:"\u2014";m.innerHTML=`
    <div class="card">
      <div class="header">
        <div class="title-group">
          <span class="flag" aria-hidden="true">${o}</span>
          <div>
            <div class="location">${a(r)}</div>
            <div class="subtitle">
              <span class="ip-pill" id="ip-text">${a(s)}</span>
              ${n.cached?'<span class="tag">\u7F13\u5B58</span>':'<span class="tag tag-live">\u5B9E\u65F6</span>'}
            </div>
          </div>
        </div>
        <div class="actions">
          <button id="btn-refresh" class="btn btn-primary" type="button" ${n.loading?"disabled":""}>
            ${n.loading?"\u5237\u65B0\u4E2D\u2026":"\u5237\u65B0"}
          </button>
        </div>
      </div>

      ${n.error?`<div class="notice-warn">${a(n.error)}</div>`:""}

      <div class="grid">
        <div class="cell">
          <div class="label">\u56FD\u5BB6 / \u5730\u533A</div>
          <div class="value">${a(t.country||"\u2014")} ${t.country_code?`(${a(t.country_code)})`:""}</div>
        </div>
        <div class="cell">
          <div class="label">\u7701\u5E02</div>
          <div class="value">${a([t.region,t.city].filter(Boolean).join(" \xB7 ")||"\u2014")}</div>
        </div>
        <div class="cell">
          <div class="label">\u8FD0\u8425\u5546 (ISP)</div>
          <div class="value">${a(t.isp||t.organization||"\u2014")}</div>
        </div>
        <div class="cell">
          <div class="label">ASN</div>
          <div class="value">${t.asn?`AS${a(t.asn)}`:"\u2014"}${t.asn_organization?` \xB7 ${a(t.asn_organization)}`:""}</div>
        </div>
        <div class="cell">
          <div class="label">\u65F6\u533A</div>
          <div class="value">${a(i)}</div>
        </div>
        <div class="cell">
          <div class="label">\u7ECF\u7EAC\u5EA6</div>
          <div class="value">${a(c)}</div>
        </div>
      </div>

      <div class="switches-row">
        <label class="switch-item">
          <input id="pref-badge" type="checkbox" ${n.prefs.showBadge?"checked":""} />
          <span>\u5DE5\u5177\u680F\u89D2\u6807</span>
        </label>
        <label class="switch-item">
          <span>\u81EA\u52A8\u5237\u65B0</span>
          <select id="pref-interval" class="select-control">
            <option value="0" ${n.prefs.autoRefreshMinutes===0?"selected":""}>\u5173\u95ED</option>
            <option value="1" ${n.prefs.autoRefreshMinutes===1?"selected":""}>1 \u5206\u949F</option>
            <option value="5" ${n.prefs.autoRefreshMinutes===5?"selected":""}>5 \u5206\u949F</option>
            <option value="15" ${n.prefs.autoRefreshMinutes===15?"selected":""}>15 \u5206\u949F</option>
            <option value="30" ${n.prefs.autoRefreshMinutes===30?"selected":""}>30 \u5206\u949F</option>
          </select>
        </label>
      </div>

      <div class="footer">
        <span class="meta" title="\u901A\u8FC7\u6D4F\u89C8\u5668\u5F53\u524D\u7F51\u7EDC/\u4EE3\u7406\u73AF\u5883\u67E5\u8BE2 ip.sb">ip.sb \xB7 \u66F4\u65B0\u4E8E ${a(S(n.fetchedAt))}</span>
        <div class="footer-actions">
          <button id="btn-toggle-ip" class="btn" type="button">
            ${n.prefs.hideIp?"\u663E\u793A IP":"\u9690\u85CF IP"}
          </button>
          ${!n.prefs.hideIp&&t.ip?'<button id="btn-copy" class="btn" type="button">\u590D\u5236 IP</button>':""}
          ${n.geo?'<button id="btn-copy-summary" class="btn" type="button">\u590D\u5236\u6458\u8981</button>':""}
          ${e?'<button id="btn-sidepanel" class="btn" type="button">\u4FA7\u8FB9\u680F</button>':""}
        </div>
      </div>
    </div>
  `,I()}function I(){let e=document.getElementById("btn-refresh");e&&e.addEventListener("click",async()=>{n.loading=!0,n.error=null,l();try{let i=await u({type:"geo.refresh"});p(i)}catch(i){n.loading=!1,n.error=i?.message||"\u5237\u65B0\u5931\u8D25",l()}});let t=document.getElementById("btn-toggle-ip");t&&t.addEventListener("click",async()=>{let i=!n.prefs.hideIp;n.prefs={...n.prefs,hideIp:i},l();try{let f=await u({type:"prefs.set",patch:{hideIp:i}});p(f)}catch{}});let o=document.getElementById("pref-badge");o&&o.addEventListener("change",async()=>{let i=!!o.checked;n.prefs={...n.prefs,showBadge:i};try{let f=await u({type:"prefs.set",patch:{showBadge:i}});p(f)}catch{}});let r=document.getElementById("pref-interval");r&&r.addEventListener("change",async()=>{let i=Number(r.value);n.prefs={...n.prefs,autoRefreshMinutes:i};try{let f=await u({type:"prefs.set",patch:{autoRefreshMinutes:i}});p(f)}catch{}});let s=document.getElementById("btn-copy");s&&n.geo?.ip&&s.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(n.geo.ip),E(s,"\u5DF2\u590D\u5236","\u590D\u5236 IP")}catch{s.textContent="\u590D\u5236\u5931\u8D25"}});let c=document.getElementById("btn-copy-summary");c&&n.geo&&c.addEventListener("click",async()=>{try{let i=$(n.geo,n.prefs);await navigator.clipboard.writeText(i),E(c,"\u5DF2\u590D\u5236","\u590D\u5236\u6458\u8981")}catch{c.textContent="\u590D\u5236\u5931\u8D25"}});let d=document.getElementById("btn-sidepanel");d&&d.addEventListener("click",()=>{if(y!=null){chrome.sidePanel.open({windowId:y}).then(()=>window.close()).catch(()=>{});return}chrome.windows.getCurrent().then(i=>{if(i?.id!=null)return chrome.sidePanel.open({windowId:i.id}).then(()=>window.close())}).catch(()=>{})})}typeof chrome<"u"&&chrome.runtime?.onMessage&&chrome.runtime.onMessage.addListener(e=>{e?.type==="state.updated"&&e.snapshot&&p(e.snapshot)});async function B(){l();let e=await u({type:"geo.get"});p(e)}B().catch(e=>{n.loading=!1,n.error=e?.message||"\u521D\u59CB\u5316\u67E5\u8BE2\u5931\u8D25",l()});})();
