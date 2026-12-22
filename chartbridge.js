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
  const NAMES = { NIFTY: "NIFTY 50", BANKNIFTY: "NIFTY BANK", SENSEX: "SENSEX" };
  let idx = null;                        // underlying asked for by the content script
  let volOn = false;                     // also report where each candle is (for the volume bars and the VWAP line)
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

  // Volume bars: the chart's timeframe, its visible time range and the screen x of every visible candle.
  // x comes from TradingView's own time scale (coordinateToTime), so it is exact however the chart is zoomed or scrolled.
  const barCaches = { idx: { sig: "", bars: null, spacing: 0 }, gap: { sig: "", bars: null, spacing: 0 } };
  function candleGeo(chart, r, offX, which = "idx") {
    let barCache = barCaches[which];
    const out = { res: "", vr: null };
    try { out.res = String(chart.resolution() || ""); } catch (e) { /* not available */ }
    try { const v = chart.getVisibleRange(); if (v && isFinite(v.from) && isFinite(v.to)) out.vr = { from: v.from, to: v.to }; } catch (e) { /* not available */ }
    let ts = null, spacing = 0;
    try { ts = chart.getTimeScale?.(); } catch (e) { /* older chart */ }
    if (!ts || typeof ts.coordinateToTime !== "function") return out; // content script falls back to the visible range
    try { spacing = +ts.barSpacing?.() || 0; } catch (e) { /* not available */ }
    const W = Math.round(r.width), left = offX + r.left;
    const sig = [out.res, out.vr?.from, out.vr?.to, W, spacing, Math.round(left)].join("|");
    if (sig !== barCache.sig) {
      const step = spacing > 8 ? Math.floor(spacing / 4) : 1;
      const runs = [];
      let cur = null, x0 = 0, x1 = 0;
      for (let x = 0; x <= W; x += step) {
        let t = null;
        try { t = ts.coordinateToTime(x); } catch (e) { break; }
        if (t !== cur) { if (cur != null) runs.push([cur, x0, x1]); cur = t; x0 = x; }
        x1 = x;
      }
      if (cur != null) runs.push([cur, x0, x1]);
      if (!spacing && runs.length > 2) spacing = (runs[runs.length - 2][1] - runs[1][1]) / Math.max(1, runs.length - 3);
      const bars = runs.map(([t, a, b], i) => {
        let c = (a + b) / 2; // middle of the pixels that belong to this candle
        if (spacing && i === 0 && a === 0) c = b + step / 2 - spacing / 2;              // cut by the left edge
        else if (spacing && i === runs.length - 1 && b + step > W) c = a - step / 2 + spacing / 2; // cut by the right edge
        return [t, Math.round((left + c) * 10) / 10];
      });
      barCache = barCaches[which] = { sig, bars, spacing };
    }
    return { ...out, bars: barCache.bars, spacing: barCache.spacing };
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
    if (gapOn) gapTick();
    if (!idx) return;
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
          if (volOn) Object.assign(out, candleGeo(charts[i], r, hit.offX));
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
    idx = e.data.want || null; volOn = !!e.data.vol; last = "";
    runTimer();
  });
  function runTimer() {
    if ((idx || gapOn) && !timer) { timer = setInterval(tick, 250); tick(); }
    else if (idx || gapOn) tick();
    if (!idx && !gapOn && timer) { clearInterval(timer); timer = null; }
  }

  // Gap alert (index / spot charts only): where the index chart is on screen, its timeframe and the screen x of each
  // visible candle, so the content script can draw the gap boxes. In a split layout the index chart is used even when
  // an option chart is the selected one. Also its own candles (read only), so the boxes match the chart exactly.
  let gapOn = false, gapLast = "", gapName = "";
  function gapChart(charts, boxes) {
    const act = (i) => charts.length < 2 || !!boxes[i]?.classList.contains("active");
    const named = charts.map((c, i) => i).filter((i) => isNamed(charts[i], gapName)).sort((a, b) => act(b) - act(a));
    if (named.length) return named[0];
    if (charts.length < 2) { // name not readable: trust Kite's address
      const m = location.pathname.match(/\/chart\/[^/]+\/[^/]+\/INDICES\/([^/]+)\//);
      return m && decodeURIComponent(m[1]).toUpperCase() === gapName ? 0 : -1;
    }
    return -1;
  }
  function gapTick() {
    let out;
    try {
      if (!hit || Date.now() - hitAt > 3000) { hit = findApi(window, 0, 0, 0); hitAt = Date.now(); }
      if (!hit) out = { ok: false, reason: "chart not found" };
      else {
        const charts = allCharts(hit.api);
        let boxes = [...hit.doc.querySelectorAll(".chart-container")];
        if (boxes.length !== charts.length) boxes = [...hit.doc.querySelectorAll("table.chart-markup-table")];
        const i = gapChart(charts, boxes);
        const root = i < 0 ? null : charts.length < 2 ? hit.doc : boxes.length === charts.length ? boxes[i] : null;
        const chart = i < 0 ? null : charts.length < 2 ? hit.api.activeChart() : charts[i];
        const rng = chart && root ? priceRange(chart) : null;
        const r = root ? paneEl(root)?.getBoundingClientRect() : null;
        if (i < 0) out = { ok: false, reason: "open the index chart" };
        else if (!root || !chart) out = { ok: false, reason: "chart position not readable" };
        else if (!rng) out = { ok: false, reason: "price scale not readable" };
        else if (!r || r.width < 50 || r.height < 50) out = { ok: false, reason: "chart hidden" };
        else out = {
          ok: true, sym: sym(chart), from: rng.from, to: rng.to, mode: rng.mode,
          left: Math.round(hit.offX + r.left), top: Math.round(hit.offY + r.top),
          width: Math.round(r.width), height: Math.round(r.height), ...candleGeo(chart, r, hit.offX, "gap"),
        };
      }
    } catch (e) { hit = null; out = { ok: false, reason: "chart error" }; }
    const sig = JSON.stringify(out);
    if (sig !== gapLast) { gapLast = sig; post({ gapGeo: out }); }
    if (out.ok) gapCandles(hit.api, out); else gapOhlcLast = "";
  }
  // The index chart's own candles (open, high, low, close), read once a second, so the gap boxes match exactly the
  // candles on screen. Read only, nothing on the page is changed. Latest session plus the candle before it (day chart:
  // last 30). If Kite's chart can't give them, the content script keeps using the Fyers candles.
  let gapOhlcAt = 0, gapOhlcBusy = false, gapOhlcLast = "";
  function gapCandles(api, g) {
    if (gapOhlcBusy || Date.now() - gapOhlcAt < 1000) return;
    const charts = allCharts(api);
    const chart = charts.find((c) => sym(c) === g.sym && (() => { try { return String(c.resolution()) === g.res; } catch (e) { return false; } })());
    if (!chart || typeof chart.exportData !== "function") return;
    gapOhlcAt = Date.now(); gapOhlcBusy = true;
    const day = /^(D|1D)$/i.test(g.res), from = Math.floor(Date.now() / 1000) - (day ? 90 : 6) * 86400;
    let p;
    try { p = Promise.resolve(chart.exportData({ includeTime: true, includeSeries: true, includedStudies: [], from })); }
    catch (e) { gapOhlcBusy = false; return; }
    p.then((d) => {
      const at = {};
      (d?.schema || []).forEach((s, i) => { if (s.type === "time") at.t = i; else if (s.sourceType === "series" && s.plotTitle) at[String(s.plotTitle).toLowerCase()] = i; });
      if (at.t == null || at.open == null || at.high == null || at.low == null || at.close == null) return;
      let rows = [];
      for (const r of d.data || []) {
        const t = r[at.t] > 1e12 ? Math.floor(r[at.t] / 1000) : r[at.t]; // seconds
        const row = [t, r[at.open], r[at.high], r[at.low], r[at.close]];
        if (row.every((v) => isFinite(v)) && row[1] > 0) rows.push(row);
      }
      rows.sort((a, b) => a[0] - b[0]);
      if (day) rows = rows.slice(-30);
      else { // a pause of 3 hours or more = a new session
        let i = rows.length - 1;
        while (i > 0 && rows[i][0] - rows[i - 1][0] < 3 * 3600) i--;
        rows = rows.slice(Math.max(0, i - 1));
      }
      const sig = `${g.sym}|${g.res}|${rows.length}|${rows[rows.length - 1]}`;
      if (sig !== gapOhlcLast) { gapOhlcLast = sig; post({ gapOhlc: { sym: g.sym, res: g.res, rows } }); }
    }).catch(() => {}).finally(() => { gapOhlcBusy = false; });
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-gap") return;
    gapOn = !!e.data.on; gapName = String(e.data.name || "").toUpperCase(); gapLast = ""; gapOhlcLast = "";
    runTimer();
  });
  post({ hello: true });
})();
