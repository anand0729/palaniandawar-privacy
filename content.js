// Kite Avg Calculator Overlay — runs only on https://kite.zerodha.com/*
// Row 1  : Hold  — your actual position (auto, refreshed every 5s as you keep buying)
// Next   : Ord   — your open orders for this instrument (auto)
// Then   : #n    — manual "what-if" entries
// Each Ord / manual row has a pause button. Paused rows are left out of the calculation.
(() => {
  if (window.__kiteAvgCalcLoaded) return;
  window.__kiteAvgCalcLoaded = true;

  const STORE_KEY = "kiteAvgCalcState";
  const POLL_MS = 5000;
  const defaults = {
    open: false,
    pos: { right: 20, bottom: 80 },
    width: 230,
    token: null,                 // instrument these rows belong to
    tracked: null,               // {exch, sym, token} the panel is locked on
    pinned: false,               // 📌 keep current instrument even when switching charts
    manual: [{ qty: "", price: "", paused: false }],
    pausedOrders: {},            // order_id -> true
  };
  let state = structuredClone(defaults);
  let hold = { qty: 0, price: 0, src: "" };   // live, not persisted
  let orders = [];                            // live open orders [{id, qty, price, label}]
  let apiLtp = NaN;                           // LTP of tracked instrument from Kite API

  // ---------- helpers ----------
  const num = (v) => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : NaN; };
  const fmt = (n, d = 2) =>
    isFinite(n) ? n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
  const fmtQty = (n) => (isFinite(n) ? n.toLocaleString("en-IN") : "—");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function titleLtp() {
    const m = document.title.match(/^(.*?)\s+([\d,]+(?:\.\d+)?)\s*-\s*Kite/i);
    return m ? { symbol: m[1].trim(), ltp: num(m[2]) } : { symbol: null, ltp: NaN };
  }
  // LTP of the instrument the panel is tracking (not necessarily the active chart, e.g. NIFTY index)
  function readLtp() {
    const t = titleLtp(), tr = state.tracked;
    if (!tr) return t;
    const label = `${tr.sym} (${tr.exch})`;
    if (t.symbol && t.symbol.replace(/\s+/g, "").startsWith(tr.sym)) return { symbol: label, ltp: t.ltp };
    return { symbol: label, ltp: apiLtp };
  }
  function currentInstrument() {
    const m = location.pathname.match(/\/chart\/[^/]+\/[^/]+\/([^/]+)\/([^/]+)\/(\d+)/);
    return m ? { exch: m[1], sym: decodeURIComponent(m[2]), token: +m[3] } : null;
  }
  async function kiteGet(path) {
    const tok = (document.cookie.match(/(?:^|;\s*)enctoken=([^;]+)/) || [])[1];
    const r = await fetch(path, {
      credentials: "include",
      headers: tok ? { Authorization: "enctoken " + decodeURIComponent(tok) } : {},
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).data;
  }
  function save() {
    try { chrome.storage.local.set({ [STORE_KEY]: state }); } catch (e) {}
  }

  // ---------- UI ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;z-index:2147483647;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, "Segoe UI", Roboto, sans-serif; }
    .fab { width:44px;height:44px;border-radius:50%;border:none;cursor:pointer;background:#387ed1;color:#fff;
      font-weight:700;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,.25); }
    .panel { position:relative;min-width:180px;max-width:480px;background:#fff;color:#222;border-radius:8px;
      box-shadow:0 8px 30px rgba(0,0,0,.25);border:1px solid #e0e0e0;overflow:hidden;font-size:12px; }
    .rz { position:absolute;left:0;top:0;bottom:0;width:6px;cursor:ew-resize;z-index:2; }
    .rz:hover { background:rgba(56,126,209,.35); }
    .grip { position:absolute;left:0;bottom:0;width:14px;height:14px;cursor:ew-resize;z-index:3;
      background:linear-gradient(135deg,transparent 45%,#387ed1 45%,#387ed1 55%,transparent 55%,transparent 70%,#387ed1 70%,#387ed1 80%,transparent 80%); }
    .hdr { display:flex;align-items:center;justify-content:space-between;padding:6px 8px;background:#387ed1;color:#fff;cursor:move;user-select:none; }
    .hdr b { font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
    .hdr button { background:transparent;border:none;color:#fff;font-size:15px;cursor:pointer;padding:0 4px; }
    .hdr .pin { font-size:11px;opacity:.45; } .hdr .pin.on { opacity:1; }
    .ltp { padding:4px 8px;gap:6px;background:#f4f7fb;border-bottom:1px solid #e8e8e8;font-size:11px;color:#555;display:flex;justify-content:space-between; }
    .body { padding:8px; }
    table { width:100%;border-collapse:collapse; }
    th { text-align:left;font-weight:500;color:#888;font-size:10px;padding-bottom:3px; }
    td { padding:2px 2px; }
    td.lbl { width:30px;color:#999;font-size:10px;white-space:nowrap; }
    td.act { width:36px;white-space:nowrap;text-align:right; }
    input { width:100%;min-width:0;padding:4px 5px;border:1px solid #d6d6d6;border-radius:4px;font-size:12px;color:#222;background:#fff; }
    input:focus { outline:none;border-color:#387ed1; }
    input[readonly] { background:#f3f6fa;border-color:#e3e8ef;color:#333; }
    tr.ord input { background:#fff8e6;border-color:#f0d9a0; }
    tr.off input { opacity:.4;text-decoration:line-through; }
    .ib { background:none;border:none;cursor:pointer;font-size:12px;padding:0 2px;color:#387ed1; }
    .ib.x { color:#c33; }
    .row-btns { display:flex;flex-wrap:wrap;gap:4px;margin-top:6px; }
    .btn { flex:1 1 auto;padding:4px 6px;white-space:nowrap;border:1px solid #387ed1;background:#fff;color:#387ed1;border-radius:4px;cursor:pointer;font-size:11px; }
    .btn:disabled { opacity:.4;cursor:default; }
    .res { margin-top:8px;background:#f7f9fc;border-radius:6px;padding:6px 8px; }
    .res div { display:flex;justify-content:space-between;gap:6px;padding:1px 0; }
    .res .big { font-size:14px;font-weight:700;color:#387ed1; }
    .res .sub { color:#999;font-size:11px; }
    .g { color:#2e9e5b; } .r { color:#d9534f; }
    .st { font-size:10px;color:#999;padding:0 8px 6px; }
  </style>
  <button class="fab" title="Average calculator">AVG</button>
  <div class="panel" style="display:none">
    <div class="rz" title="Drag to resize"></div><div class="grip" title="Drag to resize"></div>
    <div class="hdr"><b>Avg Calc</b><span><button class="pin" title="Pin to this instrument">📌</button><button class="min" title="Minimise">–</button></span></div>
    <div class="ltp"><span class="sym">—</span><span>LTP: <b class="ltpv">—</b></span></div>
    <div class="body">
      <table><thead><tr><th></th><th>Qty</th><th>Price</th><th></th></tr></thead><tbody class="rows"></tbody></table>
      <div class="row-btns">
        <button class="btn add">+ Buy</button>
        <button class="btn useltp">@ LTP</button>
        <button class="btn clr">Clear</button>
      </div>
      <div class="res"></div>
    </div>
    <div class="st">—</div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  const fab = $(".fab"), panel = $(".panel");

  // ---------- render ----------
  // Rows are re-rendered only when their structure changes, so typing never loses focus.
  let lastSig = "";
  function renderRows(forceRebuild) {
    const sig = JSON.stringify([hold.qty, hold.price, orders, state.manual.map((m) => m.paused), state.manual.length, state.pausedOrders]);
    if (!forceRebuild && sig === lastSig) return;
    lastSig = sig;
    const pb = (paused) => `<button class="ib" data-act="pause" title="${paused ? "Resume" : "Pause"}">${paused ? "▶" : "⏸"}</button>`;
    let html = `<tr><td class="lbl">Hold</td>
      <td><input readonly value="${hold.qty ? hold.qty : ""}" placeholder="—"></td>
      <td><input readonly value="${hold.qty ? +hold.price.toFixed(2) : ""}" placeholder="—"></td><td class="act"></td></tr>`;
    orders.forEach((o) => {
      const p = !!state.pausedOrders[o.id];
      html += `<tr class="ord ${p ? "off" : ""}" data-oid="${esc(o.id)}" title="${esc(o.label)}"><td class="lbl">Ord</td>
        <td><input readonly value="${o.qty}"></td><td><input readonly value="${o.price}"></td>
        <td class="act">${pb(p)}</td></tr>`;
    });
    state.manual.forEach((m, i) => {
      html += `<tr class="${m.paused ? "off" : ""}" data-mi="${i}"><td class="lbl">#${i + 1}</td>
        <td><input data-k="qty" inputmode="numeric" placeholder="Qty" value="${esc(m.qty)}"></td>
        <td><input data-k="price" inputmode="decimal" placeholder="Price" value="${esc(m.price)}"></td>
        <td class="act">${pb(m.paused)}<button class="ib x" data-act="del" title="Remove">×</button></td></tr>`;
    });
    $(".rows").innerHTML = html;
  }

  function calc() {
    const { ltp } = readLtp();
    let q = hold.qty, v = hold.qty * hold.price, extra = 0;
    orders.forEach((o) => { if (!state.pausedOrders[o.id]) { q += o.qty; v += o.qty * o.price; extra++; } });
    state.manual.forEach((m) => {
      const mq = num(m.qty), mp = num(m.price);
      if (!m.paused && isFinite(mq) && isFinite(mp) && mq) { q += mq; v += mq * mp; extra++; }
    });
    const avg = q ? v / q : NaN;
    const pnlLine = (label, qq, aa) => {
      if (!qq || !isFinite(ltp)) return "";
      const pnl = (ltp - aa) * qq, pct = ((ltp - aa) / aa) * 100 * Math.sign(qq);
      return `<div><span>${label}</span><span class="${pnl >= 0 ? "g" : "r"}">${fmt(pnl)} (${fmt(pct)}%)</span></div>`;
    };
    // Everything paused/empty → original P&L; otherwise calculated P&L with the new average
    const calculated = extra > 0;
    $(".res").innerHTML = `
      <div><span>Total qty</span><b>${fmtQty(q)}</b></div>
      <div><span>Invested</span><b>₹${fmt(v)}</b></div>
      <div><span>${calculated ? "New avg" : "Avg price"}</span><span class="big">${fmt(avg)}</span></div>
      ${calculated
        ? pnlLine("Calc P&amp;L", q, avg) + (hold.qty ? `<div class="sub"><span>Actual: avg ${fmt(hold.price)}</span><span>${fmtQty(hold.qty)} qty</span></div>` : "")
        : pnlLine("P&amp;L", q, avg)}`;
    const b = $(".useltp"); if (b) b.disabled = !isFinite(ltp);
  }

  const refresh = (force) => { renderRows(force); calc(); };

  // ---------- events ----------
  root.addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-mi]");
    if (!tr) return;
    state.manual[+tr.dataset.mi][e.target.dataset.k] = e.target.value;
    calc(); save();
  });
  root.addEventListener("click", (e) => {
    const el = e.target;
    if (el === fab) return setOpen(true);
    if (el.classList.contains("min")) return setOpen(false);
    if (el.classList.contains("pin")) { state.pinned = !state.pinned; el.classList.toggle("on", state.pinned); save(); return; }
    if (el.classList.contains("add")) { state.manual.push({ qty: "", price: "", paused: false }); }
    else if (el.classList.contains("useltp")) {
      const { ltp } = readLtp();
      if (isFinite(ltp)) state.manual.push({ qty: "", price: String(ltp), paused: false });
    }
    else if (el.classList.contains("clr")) { state.manual = [{ qty: "", price: "", paused: false }]; }
    else if (el.dataset.act) {
      const tr = el.closest("tr");
      if (tr.dataset.oid) {
        const id = tr.dataset.oid;
        if (state.pausedOrders[id]) delete state.pausedOrders[id]; else state.pausedOrders[id] = true;
      } else if (tr.dataset.mi !== undefined) {
        const i = +tr.dataset.mi;
        if (el.dataset.act === "pause") state.manual[i].paused = !state.manual[i].paused;
        if (el.dataset.act === "del") state.manual.splice(i, 1);
      }
    } else return;
    refresh(true); save();
  });
  // Keep Kite's keyboard shortcuts (B/S/…) from firing while typing in the panel
  ["keydown", "keyup", "keypress"].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

  function setOpen(o) {
    state.open = o;
    fab.style.display = o ? "none" : "block";
    panel.style.display = o ? "block" : "none";
    save();
  }
  function applyPos() {
    host.style.right = state.pos.right + "px";
    host.style.bottom = state.pos.bottom + "px";
    panel.style.width = (state.width || 230) + "px";
  }

  // Drag by header
  (() => {
    let sx, sy, sr, sb, on = false;
    $(".hdr").addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON") return;
      on = true; sx = e.clientX; sy = e.clientY; sr = state.pos.right; sb = state.pos.bottom; e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!on) return;
      state.pos.right = Math.max(0, Math.min(window.innerWidth - 60, sr - (e.clientX - sx)));
      state.pos.bottom = Math.max(0, Math.min(window.innerHeight - 40, sb - (e.clientY - sy)));
      applyPos();
    });
    window.addEventListener("mouseup", () => { if (on) { on = false; save(); } });
  })();
  // Resize by left edge / bottom-left grip
  (() => {
    let sx, sw, on = false;
    root.querySelectorAll(".rz,.grip").forEach((h) => h.addEventListener("mousedown", (e) => {
      on = true; sx = e.clientX; sw = state.width || 230; e.preventDefault(); e.stopPropagation();
    }));
    window.addEventListener("mousemove", (e) => {
      if (!on) return;
      state.width = Math.max(180, Math.min(480, sw - (e.clientX - sx)));
      panel.style.width = state.width + "px";
    });
    window.addEventListener("mouseup", () => { if (on) { on = false; save(); } });
  })();

  // ---------- live data from Kite ----------
  const OPEN_STATUSES = ["OPEN", "TRIGGER PENDING", "AMO REQ RECEIVED", "OPEN PENDING", "VALIDATION PENDING", "PUT ORDER REQ RECEIVED", "MODIFY PENDING"];
  let syncing = false;

  async function sync() {
    const active = currentInstrument();
    // Follow the active chart, except: index charts (no positions possible) and when pinned.
    if (active && active.exch !== "INDICES" && !state.pinned &&
        (!state.tracked || state.tracked.token !== active.token)) {
      state.tracked = active;
    }
    const ins = state.tracked;
    if (!ins) { hold = { qty: 0, price: 0, src: "" }; orders = []; refresh(); $(".st").textContent = "Open an option/stock chart to start"; return; }
    if (state.token !== ins.token) {           // switched instrument → reset what-if rows
      state.token = ins.token;
      apiLtp = NaN;
      state.manual = [{ qty: "", price: "", paused: false }];
      state.pausedOrders = {};
      save();
    }
    if (syncing) return;
    syncing = true;
    try {
      const [pos, hld, ord] = await Promise.all([
        kiteGet("/oms/portfolio/positions").catch(() => null),
        kiteGet("/oms/portfolio/holdings").catch(() => null),
        kiteGet("/oms/orders").catch(() => null),
      ]);
      if (!pos && !hld && !ord) { $(".st").textContent = "Couldn't reach Kite (logged out?)"; return; }

      // Hold = actual purchased qty & avg (positions first, else delivery holdings)
      let q = 0, v = 0, src = "";
      (pos?.net || []).forEach((p) => {
        if (p.instrument_token === ins.token) {
          if (p.last_price) apiLtp = p.last_price;
          if (p.quantity) { q += p.quantity; v += p.quantity * p.average_price; src = "positions"; }
        }
      });
      if (!q) (hld || []).forEach((h) => {
        const hq = (h.quantity || 0) + (h.t1_quantity || 0);
        if (h.instrument_token === ins.token && h.last_price && !isFinite(apiLtp)) apiLtp = h.last_price;
        if (h.instrument_token === ins.token && hq) { q += hq; v += hq * h.average_price; src = "holdings"; }
      });
      hold = { qty: q, price: q ? v / q : 0, src };
      if (!isFinite(apiLtp)) {
        // No position/holding to read a price from → try Kite's LTP endpoint (may not be available)
        try {
          const d = await kiteGet(`/oms/quote/ltp?i=${encodeURIComponent(ins.exch.split("-")[0] + ":" + ins.sym)}`);
          const k = d && Object.keys(d)[0];
          if (k && d[k].last_price) apiLtp = d[k].last_price;
        } catch (e) {}
      }

      // Open orders in the same direction as the position (BUY if long/flat, SELL if short)
      const side = q < 0 ? "SELL" : "BUY";
      const { ltp } = readLtp();
      orders = (ord || [])
        .filter((o) => o.instrument_token === ins.token && OPEN_STATUSES.includes(o.status) && o.transaction_type === side)
        .map((o) => {
          const pq = o.pending_quantity ?? (o.quantity - (o.filled_quantity || 0));
          const price = o.price || o.trigger_price || ltp || 0;   // market / SL-M → trigger or LTP
          return {
            id: o.order_id,
            qty: side === "SELL" ? -pq : pq,
            price: +(+price).toFixed(2),
            label: `${o.transaction_type} ${o.order_type} ${pq} @ ${price} (${o.status})`,
          };
        })
        .filter((o) => o.qty);
      // forget pause flags for orders that no longer exist
      Object.keys(state.pausedOrders).forEach((id) => { if (!orders.some((o) => o.id === id)) delete state.pausedOrders[id]; });

      refresh();
      const t = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      $(".st").textContent = `${state.pinned ? "📌 " : ""}${q ? `Hold from ${src}` : `No position in ${ins.sym}`} · ${orders.length} open order${orders.length === 1 ? "" : "s"} · ${t}`;
    } finally { syncing = false; }
  }

  // LTP from tab title
  function refreshLtp() {
    const { symbol, ltp } = readLtp();
    $(".sym").textContent = symbol || "Open a chart for LTP";
    $(".ltpv").textContent = fmt(ltp);
    calc();
  }
  new MutationObserver(refreshLtp).observe(
    document.querySelector("title") || document.head, { childList: true, subtree: true, characterData: true });
  setInterval(refreshLtp, 2000);

  let lastPath = location.pathname;
  setInterval(() => { if (location.pathname !== lastPath) { lastPath = location.pathname; sync(); } }, 1000);
  setInterval(() => { if (!document.hidden) sync(); }, POLL_MS);

  // ---------- init ----------
  function init(saved) {
    if (saved && Array.isArray(saved.manual)) state = { ...structuredClone(defaults), ...saved };
    else if (saved) state = { ...structuredClone(defaults), open: saved.open, pos: saved.pos || defaults.pos, width: saved.width || defaults.width };
    document.documentElement.appendChild(host);
    $(".pin").classList.toggle("on", !!state.pinned);
    applyPos(); setOpen(state.open); refresh(true); refreshLtp(); sync();
  }
  try { chrome.storage.local.get(STORE_KEY, (r) => init(r && r[STORE_KEY])); } catch (e) { init(null); }
})();
