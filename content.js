// Content script: floating OI panel on kite.zerodha.com (Shadow DOM so Kite's CSS can't interfere).
(() => {
  if (window.top !== window || document.getElementById("kite-oi-overlay-host")) return;

  const host = document.createElement("div");
  host.id = "kite-oi-overlay-host";
  host.style.cssText = "position:fixed;z-index:2147483646;top:120px;right:16px;";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  const WINDOWS = [
    ["5", "Last 5 mins"], ["10", "Last 10 mins"], ["15", "Last 15 mins"], ["30", "Last 30 mins"],
    ["60", "Last 1 hr"], ["120", "Last 2 hrs"], ["180", "Last 3 hrs"],
    ["open", "Since first fetch today"], ["prev", "vs previous day"],
  ];

  root.innerHTML = `
  <style>
    :host{all:initial}
    .p{width:300px;font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#e6e6e6;background:rgb(24,24,27);
       border:1px solid #3a3a40;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.45);overflow:hidden}
    .h{display:flex;align-items:center;gap:6px;padding:7px 9px;background:#2a2a30;cursor:move;user-select:none}
    .h b{flex:1;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    button,select{font:inherit;color:#e6e6e6;background:#3a3a42;border:1px solid #4a4a52;border-radius:5px;padding:2px 6px;cursor:pointer}
    button:hover{background:#4a4a54}
    .bar{display:flex;gap:6px;align-items:center;padding:6px 9px;border-bottom:1px solid #333;flex-wrap:wrap}
    .meta{padding:4px 9px;color:#aaa;display:flex;justify-content:space-between;gap:6px}
    .body{max-height:60vh;overflow:auto;padding:4px 0}
    .msg{padding:14px 10px;text-align:center;color:#ccc}
    .leg{display:flex;gap:10px;padding:6px 9px;border-top:1px solid #333;color:#aaa;flex-wrap:wrap}
    .sw{display:inline-block;width:10px;height:8px;border-radius:2px;margin-right:3px;vertical-align:middle}
    .ce{background:#e5534b}.pe{background:#46c768}
    .tip{color:#fff;background:#111;border:1px solid #444;padding:4px 6px;border-radius:5px;position:fixed;pointer-events:none;
         white-space:pre;font-size:11px;display:none;z-index:2147483647}
    .min .bar,.min .meta,.min .body,.min .leg{display:none}
    .inc{position:absolute;background:repeating-linear-gradient(45deg,rgba(255,255,255,.55) 0 2px,transparent 2px 4px)}
    .dec{position:absolute;border:1px dashed rgba(255,255,255,.6)}

    /* horizontal: one row per strike, bars grow to the right */
    .row{display:grid;grid-template-columns:48px 1fr;align-items:center;gap:6px;padding:2px 9px}
    .row.atm .k{color:#ffd54f;font-weight:600}
    .k{text-align:right;color:#bbb;font-variant-numeric:tabular-nums}
    .bars{display:flex;flex-direction:column;gap:2px}
    .hb{height:7px;border-radius:2px;position:relative;min-width:1px}
    .hb .inc{top:0;bottom:0;right:0}
    .hb .dec{top:-1px;bottom:-1px;left:100%;border-left:none}
    .spot{display:flex;align-items:center;gap:6px;padding:1px 9px;color:#4fc3f7;font-size:11px}
    .spot:before,.spot:after{content:"";flex:1;border-top:1px dashed #4fc3f7}

    /* vertical: one column per strike, bars grow upward (Sensibull style) */
    .vwrap{position:relative;display:flex;align-items:flex-end;gap:4px;height:210px;padding:16px 10px 0;border-bottom:1px solid #444}
    .col{flex:1;display:flex;align-items:flex-end;justify-content:center;gap:1px;height:100%;min-width:14px}
    .vb{width:45%;max-width:12px;border-radius:2px 2px 0 0;position:relative;min-height:1px}
    .vb .inc{left:0;right:0;top:0}
    .vb .dec{left:-1px;right:-1px;bottom:100%;border-bottom:none}
    .vlabels{display:flex;gap:4px;padding:3px 10px 4px}
    .vlabels span{flex:1;min-width:14px;text-align:center;font-size:10px;color:#bbb;writing-mode:vertical-rl;transform:rotate(180deg);height:40px}
    .vlabels span.atm{color:#ffd54f;font-weight:600}
    .vspot{position:absolute;top:0;bottom:0;border-left:1px dashed #4fc3f7;pointer-events:none}
    .vspot i{position:absolute;top:0;left:3px;color:#4fc3f7;font-size:10px;font-style:normal;white-space:nowrap}
  </style>
  <div class="p" id="p">
    <div class="h" id="drag"><b id="title">OI</b>
      <button id="lay" title="Switch horizontal / vertical">⇄</button>
      <button id="out" title="Log out of Fyers">⏻</button>
      <button id="ref" title="Refresh now">⟳</button>
      <button id="min" title="Minimise">–</button>
    </div>
    <div class="bar">
      <select id="und">
        <option>NIFTY</option><option>BANKNIFTY</option><option>FINNIFTY</option><option>MIDCPNIFTY</option><option>SENSEX</option>
      </select>
      <select id="exp"></select>
      <select id="mode" title="OI change window (striped / dashed part)">
        ${WINDOWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
      </select>
    </div>
    <div class="meta"><span id="m1"></span><span id="m2"></span></div>
    <div class="body" id="body"></div>
    <div class="leg">
      <span><i class="sw pe"></i>Put OI</span><span><i class="sw ce"></i>Call OI</span>
      <span>▨ increase</span><span>┆ decrease</span><span id="chg"></span>
    </div>
  </div>
  <div class="tip" id="tip"></div>`;

  const $ = (id) => root.getElementById(id);
  const fmt = (n) => {
    const a = Math.abs(n);
    if (a >= 1e7) return (n / 1e7).toFixed(2) + "Cr";
    if (a >= 1e5) return (n / 1e5).toFixed(2) + "L";
    if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(n);
  };
  const hhmm = (t) => new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const send = (type, value) => chrome.runtime.sendMessage({ type, value }).catch(() => {});

  const ui = { mode: "5", layout: "horizontal", opacity: 96, intervalSec: 60 };
  let nextAt = Date.now() + 60000;
  let lastSnap = null;

  function applyLook() {
    const p = $("p");
    p.style.background = `rgba(24,24,27,${Math.min(100, Math.max(20, ui.opacity)) / 100})`;
    p.style.width = ui.layout === "vertical" ? "auto" : "300px";
    p.style.minWidth = ui.layout === "vertical" ? "420px" : "";
    $("mode").value = ui.mode;
  }

  // ---- drag + minimise (position remembered) ----
  chrome.storage.local.get(["panelPos", "panelMin", "deltaMode", "layout", "opacity", "intervalSec"]).then((v) => {
    if (v.panelPos) Object.assign(host.style, { top: v.panelPos.top, right: "auto", left: v.panelPos.left });
    if (v.panelMin) $("p").classList.add("min");
    if (v.deltaMode) ui.mode = v.deltaMode;
    if (v.layout) ui.layout = v.layout;
    if (v.opacity != null) ui.opacity = +v.opacity;
    if (v.intervalSec) ui.intervalSec = +v.intervalSec;
    applyLook();
  });
  $("drag").addEventListener("mousedown", (e) => {
    if (e.target.tagName === "BUTTON") return;
    const r = host.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => {
      host.style.left = Math.max(0, ev.clientX - dx) + "px";
      host.style.top = Math.max(0, ev.clientY - dy) + "px";
      host.style.right = "auto";
    };
    const up = () => {
      removeEventListener("mousemove", move); removeEventListener("mouseup", up);
      chrome.storage.local.set({ panelPos: { top: host.style.top, left: host.style.left } });
    };
    addEventListener("mousemove", move); addEventListener("mouseup", up);
  });
  $("min").onclick = () => chrome.storage.local.set({ panelMin: $("p").classList.toggle("min") });
  $("lay").onclick = () => chrome.storage.local.set({ layout: ui.layout === "vertical" ? "horizontal" : "vertical" });
  $("ref").onclick = () => { nextAt = Date.now() + ui.intervalSec * 1000; send("refresh"); };
  $("out").onclick = () => { if (confirmOut()) send("logout"); };
  function confirmOut() {
    const b = $("out");
    if (b.dataset.arm) { delete b.dataset.arm; b.textContent = "⏻"; return true; }
    b.dataset.arm = "1"; b.textContent = "Log out?";
    setTimeout(() => { delete b.dataset.arm; b.textContent = "⏻"; }, 3000);
    return false;
  }
  $("und").onchange = (e) => chrome.storage.local.set({ underlying: e.target.value, expiryTs: "", autoDetect: false });
  $("exp").onchange = (e) => chrome.storage.local.set({ expiryTs: e.target.value });
  $("mode").onchange = (e) => chrome.storage.local.set({ deltaMode: e.target.value });

  // ---- tooltip ----
  const tip = $("tip");
  root.addEventListener("mousemove", (e) => {
    const el = e.composedPath().find((n) => n.dataset && n.dataset.tip);
    if (!el) { tip.style.display = "none"; return; }
    tip.textContent = el.dataset.tip;
    tip.style.display = "block";
    const left = e.clientX - tip.offsetWidth - 12;
    tip.style.left = (left < 0 ? e.clientX + 12 : left) + "px";
    tip.style.top = e.clientY + 10 + "px";
  });

  // ---- change window ----
  // Returns {get(strike, side) -> delta, since: timestamp|null}
  function deltaSource(snap, history) {
    if (ui.mode === "prev") {
      const m = {};
      for (const r of snap.rows) m[r.strike] = [r.ce?.ch || 0, r.pe?.ch || 0];
      return { cur: null, base: m, prev: true, since: null };
    }
    const pts = history && history.key === snap.historyKey ? history.points : [];
    if (!pts.length) return { base: null, since: null };
    let ref = pts[0];
    if (ui.mode !== "open") {
      const target = snap.at - +ui.mode * 60000;
      // latest point at or before the target time; fall back to the oldest point
      for (const p of pts) { if (p.at <= target + 20000) ref = p; else break; }
    }
    return { base: ref.oi, since: ref.at };
  }
  function delta(src, r, side) {
    const i = side === "ce" ? 0 : 1;
    if (!src.base) return 0;
    if (src.prev) return src.base[r.strike]?.[i] || 0;
    const b = src.base[r.strike]?.[i];
    return b == null ? 0 : (r[side]?.oi || 0) - b;
  }

  function tipFor(r, dc, dp) {
    const s = (d) => `${d >= 0 ? "+" : ""}${fmt(d)}`;
    return `${r.strike}\nCall OI ${fmt(r.ce?.oi || 0)}  (${s(dc)})  LTP ${r.ce?.ltp ?? "–"}` +
           `\nPut  OI ${fmt(r.pe?.oi || 0)}  (${s(dp)})  LTP ${r.pe?.ltp ?? "–"}`;
  }

  function changeMarks(oi, d, horizontal) {
    if (d > 0 && oi > 0) {
      const pct = Math.min(100, (d / oi) * 100);
      return `<i class="inc" style="${horizontal ? "width" : "height"}:${pct}%"></i>`;
    }
    if (d < 0) {
      const pct = Math.min(200, (-d / Math.max(oi, 1)) * 100);
      return `<i class="dec" style="${horizontal ? "width" : "height"}:${pct}%"></i>`;
    }
    return "";
  }

  function renderHorizontal(snap, src, max, step) {
    let html = "", spotDrawn = false;
    for (const r of snap.rows) { // high → low
      if (!spotDrawn && snap.spot != null && r.strike < snap.spot) {
        html += `<div class="spot">${snap.spot}</div>`; spotDrawn = true;
      }
      const dc = delta(src, r, "ce"), dp = delta(src, r, "pe");
      const atm = snap.spot != null && Math.abs(r.strike - snap.spot) < step / 2;
      const bar = (cls, oi, d) =>
        `<div class="hb ${cls}" style="width:${(oi / max) * 100}%">${changeMarks(oi, d, true)}</div>`;
      html += `<div class="row${atm ? " atm" : ""}" data-tip="${tipFor(r, dc, dp)}">
        <div class="k">${r.strike}</div>
        <div class="bars">${bar("pe", r.pe?.oi || 0, dp)}${bar("ce", r.ce?.oi || 0, dc)}</div>
      </div>`;
    }
    if (!spotDrawn && snap.spot != null) html += `<div class="spot">${snap.spot}</div>`;
    return html;
  }

  function renderVertical(snap, src, max, step) {
    const rows = [...snap.rows].reverse(); // low → high, left → right
    let cols = "", labels = "";
    for (const r of rows) {
      const dc = delta(src, r, "ce"), dp = delta(src, r, "pe");
      const atm = snap.spot != null && Math.abs(r.strike - snap.spot) < step / 2;
      // leave ~15% headroom for "decrease" outlines
      const bar = (cls, oi, d) =>
        `<div class="vb ${cls}" style="height:${(oi / max) * 85}%">${changeMarks(oi, d, false)}</div>`;
      cols += `<div class="col" data-tip="${tipFor(r, dc, dp)}">${bar("pe", r.pe?.oi || 0, dp)}${bar("ce", r.ce?.oi || 0, dc)}</div>`;
      labels += `<span class="${atm ? "atm" : ""}">${r.strike}</span>`;
    }
    // spot line position, interpolated between strike columns
    let spotHtml = "";
    if (snap.spot != null && rows.length > 1) {
      const lo = rows[0].strike, hi = rows[rows.length - 1].strike;
      if (snap.spot >= lo && snap.spot <= hi) {
        const frac = (snap.spot - lo) / (hi - lo);
        const n = rows.length;
        const pct = ((0.5 + frac * (n - 1)) / n) * 100;
        spotHtml = `<div class="vspot" style="left:calc(10px + (100% - 20px) * ${pct / 100})"><i>${snap.spot}</i></div>`;
      }
    }
    return `<div class="vwrap" style="width:${Math.max(400, rows.length * 26)}px">${cols}${spotHtml}</div>
            <div class="vlabels" style="width:${Math.max(400, rows.length * 26)}px">${labels}</div>`;
  }

  // ---- render ----
  function statusView(st, enabled) {
    if (enabled === false) return `<div class="msg">Overlay is switched off (toolbar icon → turn on).</div>`;
    if (!st) return `<div class="msg">Starting…</div>`;
    if (st.status === "need_login" || st.status === "logged_out")
      return `<div class="msg">Today's Fyers login needed.<br><br><button id="login">Login with Fyers</button></div>`;
    if (st.status === "error") return `<div class="msg">⚠ ${st.message || "Error"}<br><br><button id="login">Login again</button></div>`;
    return null;
  }
  function wireLogin() {
    const lb = root.getElementById("login");
    if (lb) lb.onclick = () => { lb.textContent = "Opening Fyers…"; send("login"); };
  }

  async function render(snap) {
    const { status, enabled, history } = await chrome.storage.local.get(["status", "enabled", "history"]);
    lastSnap = snap;
    applyLook();
    const body = $("body");
    const sv = statusView(status, enabled);

    if (!snap || (sv && status?.status !== "error")) {
      body.innerHTML = sv || `<div class="msg">Waiting for data…</div>`;
      $("m1").textContent = ""; $("m2").textContent = ""; $("chg").textContent = "";
      wireLogin();
      return;
    }

    $("title").textContent = `${snap.underlying} OI · ${snap.expiryLabel}`;
    $("und").value = snap.underlying;
    const exp = $("exp");
    exp.innerHTML = snap.expiries.map((e) => `<option value="${e.ts}">${e.label}</option>`).join("");
    const cur = snap.expiries.find((e) => e.label === snap.expiryLabel);
    if (cur) exp.value = cur.ts;

    const pcr = snap.callOi ? (snap.putOi / snap.callOi).toFixed(2) : "–";
    $("m1").textContent = `Spot ${snap.spot ?? "–"} · PCR ${pcr}${snap.vix ? " · VIX " + snap.vix : ""}`;
    marketClosed = status?.status === "market_closed";
    lastAt = snap.at;
    paintClock();

    const src = deltaSource(snap, history);
    $("chg").textContent = src.prev ? "Δ vs prev day"
      : src.since ? `Δ since ${hhmm(src.since)}` : "";

    const max = Math.max(1, ...snap.rows.flatMap((r) => [r.ce?.oi || 0, r.pe?.oi || 0]));
    const step = snap.rows.length > 1 ? Math.abs(snap.rows[0].strike - snap.rows[1].strike) : 50;
    body.innerHTML = (sv || "") +
      (ui.layout === "vertical" ? renderVertical(snap, src, max, step) : renderHorizontal(snap, src, max, step));
    wireLogin();
  }

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.deltaMode) ui.mode = ch.deltaMode.newValue;
    if (ch.layout) ui.layout = ch.layout.newValue;
    if (ch.opacity) ui.opacity = +ch.opacity.newValue;
    if (ch.intervalSec) { ui.intervalSec = +ch.intervalSec.newValue; nextAt = Date.now() + ui.intervalSec * 1000; }
    if (ch.snapshot?.newValue) nextAt = Date.now() + ui.intervalSec * 1000;
    if (ch.enabled) host.style.display = ch.enabled.newValue === false ? "none" : "";
    if (ch.snapshot || ch.status || ch.enabled || ch.deltaMode || ch.layout || ch.opacity) {
      chrome.storage.local.get("snapshot").then((v) => render(v.snapshot));
    }
  });

  // ---- auto refresh: the page drives refreshes on a timer while it's open (background alarm is the backup) ----
  let marketClosed = false, lastAt = null;
  function paintClock() {
    if (!lastAt) return;
    const left = Math.max(0, Math.round((nextAt - Date.now()) / 1000));
    $("m2").textContent = marketClosed ? `closed · ${hhmm(lastAt)}` : `${hhmm(lastAt)} · next ${left}s`;
  }
  setInterval(() => {
    paintClock();
    if (Date.now() >= nextAt) {
      nextAt = Date.now() + ui.intervalSec * 1000;
      if (!document.hidden && host.style.display !== "none") send("tick");
    }
  }, 1000);

  // ---- auto-detect underlying from the Kite URL (Kite is a single-page app, so poll) ----
  let lastPath = "";
  function detect() {
    const p = decodeURIComponent(location.pathname + location.search).toUpperCase();
    if (p === lastPath) return;
    lastPath = p;
    const m = p.match(/BANKNIFTY|FINNIFTY|MIDCPNIFTY|SENSEX|NIFTY/);
    if (m) send("setUnderlying", m[0]);
  }
  setInterval(detect, 2000);
  detect();

  chrome.storage.local.get(["snapshot", "enabled"]).then((v) => {
    if (v.enabled === false) host.style.display = "none";
    render(v.snapshot);
  });
  send("refresh");
})();
