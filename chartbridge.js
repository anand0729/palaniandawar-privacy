// PalaniAndawar chart bridge. Runs in the page itself (MAIN world) because only the page can reach
// Kite's TradingView chart. It reports the main pane's visible price range and its position on screen,
// so the content script can draw OI bars lined up with the chart's price axis.
// When a strike is clicked in the panel it also opens that option in the selected chart, through Kite's own page change.
(() => {
  if (window.top !== window || window.__palaniBridge) return;
  window.__palaniBridge = true;

  const post = (data) => window.postMessage({ source: "palani-bridge", ...data }, location.origin);
  let timer = null, last = "", hit = null, hitAt = 0;

  // Index chart to look for, as Kite names it. In a split layout it need not be the selected chart.
  const NAMES = { NIFTY: "NIFTY 50", BANKNIFTY: "NIFTY BANK", FINNIFTY: "NIFTY FIN SERVICE", MIDCPNIFTY: "NIFTY MID SELECT", SENSEX: "SENSEX" };
  let idx = null;                        // underlying asked for by the content script
  const known = {};                      // underlying → chart symbol, learned when the name itself isn't readable
  let urlSig = "", urlSince = 0;

  // Find the TradingView API: in this window or a same-origin iframe (searched a few levels deep).
  // off = where that window's viewport sits inside the top page.
  function findApi(win, depth, offX, offY) {
    try {
      if (win.tradingViewApi && typeof win.tradingViewApi.activeChart === "function") {
        return { api: win.tradingViewApi, doc: win.document, offX, offY };
      }
    } catch (e) { return null; } // cross-origin
    if (depth >= 3) return null;
    let frames = [];
    try { frames = win.document.querySelectorAll("iframe"); } catch (e) { return null; }
    for (const f of frames) {
      try {
        const r = f.getBoundingClientRect();
        if (!f.contentWindow || r.width < 50 || r.height < 50) continue;
        const h = findApi(f.contentWindow, depth + 1, offX + r.left + f.clientLeft, offY + r.top + f.clientTop);
        if (h) return h;
      } catch (e) { /* skip */ }
    }
    return null;
  }

  function priceRange(chart) {
    try {
      const ps = chart.getPanes?.()[0]?.getMainSourcePriceScale?.();
      const r = ps?.getVisiblePriceRange?.();
      if (r && isFinite(r.from) && isFinite(r.to)) return { from: r.from, to: r.to, mode: ps.getMode?.() ?? 0 };
    } catch (e) { /* older chart API */ }
    try {
      const r = chart.getVisiblePriceRange?.();
      if (r && isFinite(r.from) && isFinite(r.to)) return { from: r.from, to: r.to, mode: 0 };
    } catch (e) { /* not available */ }
    return null;
  }

  // Main (top) price pane of one chart: TradingView's pane cell, else the biggest canvas
  function paneEl(root) {
    const td = root.querySelector("td.chart-markup-table.pane") || root.querySelector(".chart-markup-table .pane");
    if (td) return td;
    let best = null, area = 0;
    for (const c of root.querySelectorAll("canvas")) {
      const r = c.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; best = c; }
    }
    return best;
  }

  const sym = (chart) => { try { return String(chart.symbol() || ""); } catch (e) { return ""; } };
  function isNamed(chart, name) {
    let x = null;
    try { x = chart.symbolExt?.(); } catch (e) { /* not available */ }
    return [sym(chart), x?.symbol, x?.full_name, x?.name, x?.ticker]
      .some((f) => f && String(f).toUpperCase().split(":").some((t) => t.trim() === name));
  }
  const urlIsIndex = () => {
    const m = location.pathname.match(/\/chart\/[^/]+\/[^/]+\/INDICES\/([^/]+)\//);
    return !!m && decodeURIComponent(m[1]).toUpperCase() === NAMES[idx];
  };

  // All charts of the layout. boxes = their elements on screen, in the same order.
  function allCharts(api) {
    const list = [];
    try {
      const n = api.chartsCount?.() || 1;
      if (n > 1) for (let i = 0; i < n; i++) list.push(api.chart(i));
    } catch (e) { list.length = 0; }
    return list.length ? list : [api.activeChart()];
  }

  // Every chart showing the wanted index
  function indexCharts(charts, active) {
    const named = charts.map((c, i) => i).filter((i) => isNamed(charts[i], NAMES[idx]));
    if (named.length) return named;
    // Names not readable: trust Kite's address once it has settled on the selected chart, and remember that symbol
    const s = sym(active), sig = location.pathname + "|" + s;
    if (sig !== urlSig) { urlSig = sig; urlSince = Date.now(); }
    if (s && urlIsIndex() && Date.now() - urlSince > 1000) known[idx] = s;
    if (!known[idx]) return [];
    return charts.map((c, i) => i).filter((i) => sym(charts[i]) === known[idx]);
  }

  function tick() {
    let out;
    try {
      if (!hit || Date.now() - hitAt > 3000) { hit = findApi(window, 0, 0, 0); hitAt = Date.now(); } // re-find now and then (Kite is a single-page app)
      if (!hit) out = { ok: false, reason: "chart not found" };
      else {
        const charts = allCharts(hit.api), active = hit.api.activeChart();
        let boxes = [...hit.doc.querySelectorAll(".chart-container")];
        if (boxes.length !== charts.length) boxes = [...hit.doc.querySelectorAll("table.chart-markup-table")];
        const isActive = (i) => charts.length < 2 || (boxes[i] ? boxes[i].classList.contains("active") : false);
        const found = indexCharts(charts, active).sort((a, b) => isActive(b) - isActive(a)); // selected one first
        out = { ok: false, reason: "" }; // index chart not open: nothing to draw, nothing to say
        for (const i of found) {
          // One chart: whole page is its box. Split layout: only draw when each chart's box is known.
          const root = charts.length < 2 ? hit.doc : boxes.length === charts.length ? boxes[i] : null;
          if (!root) { out = { ok: false, reason: "chart position not readable" }; continue; }
          const rng = priceRange(charts[i]);
          const r = paneEl(root)?.getBoundingClientRect();
          if (!rng) { out = { ok: false, reason: "price scale not readable" }; continue; }
          if (!r || r.width < 50 || r.height < 50) { out = { ok: false, reason: "chart hidden" }; continue; }
          out = {
            ok: true, from: rng.from, to: rng.to, mode: rng.mode,
            left: Math.round(hit.offX + r.left), top: Math.round(hit.offY + r.top),
            width: Math.round(r.width), height: Math.round(r.height),
          };
          break;
        }
      }
    } catch (e) {
      hit = null;
      out = { ok: false, reason: "chart error" };
    }
    out.idx = idx;
    const sig = JSON.stringify(out);
    if (sig !== last) { last = sig; post(out); }
  }

  // Open an option in the selected chart. Kite's own router does it (same as clicking a stock in the watchlist):
  // only the selected chart of a split layout changes, and the address follows.
  function kiteRouter() {
    for (const el of [document.getElementById("app"), ...document.querySelectorAll("body *")]) {
      const r = el?.__vue__?.$router;
      if (r && typeof r.push === "function") return r;
    }
    return null;
  }
  function openChart({ seg, sym: name, token }) {
    const fail = (reason) => post({ opened: false, reason });
    if (!/^(NFO|BFO)-OPT$/.test(seg) || !/^[A-Z0-9]+$/.test(name) || !Number.isInteger(token) || token <= 0) return fail("bad symbol");
    const router = kiteRouter();
    if (!router) return fail("Kite page not readable");
    const base = location.pathname.match(/^(.*\/chart\/[^/]+\/[^/]+)\/[^/]+\/[^/]+\/\d+/)?.[1] || "/markets/chart/web/tvc";
    try { Promise.resolve(router.push(`${base}/${seg}/${name}/${token}`)).catch(() => {}); }
    catch (e) { fail("Kite refused"); }
  }
  window.addEventListener("message", (e) => {
    if (e.source === window && e.data?.source === "palani-open") openChart(e.data);
  });

  // The content script says when it wants geometry (Chart button on, a chart open) and for which index; idle otherwise.
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-cs") return;
    if (e.data.want) {
      idx = e.data.want; last = ""; tick();
      if (!timer) timer = setInterval(tick, 250);
    }
    if (!e.data.want && timer) { clearInterval(timer); timer = null; }
  });
  post({ hello: true });
})();
