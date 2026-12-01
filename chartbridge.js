// PalaniAndawar chart bridge. Runs in the page itself (MAIN world) because only the page can reach
// Kite's TradingView chart. It reports the main pane's visible price range and its position on screen,
// so the content script can draw OI bars lined up with the chart's price axis. Reads only; changes nothing.
(() => {
  if (window.top !== window || window.__palaniBridge) return;
  window.__palaniBridge = true;

  const post = (data) => window.postMessage({ source: "palani-bridge", ...data }, location.origin);
  let timer = null, last = "", hit = null, hitAt = 0;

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

  // Main (top) price pane: TradingView's pane cell, else the biggest canvas
  function paneEl(doc) {
    const td = doc.querySelector("td.chart-markup-table.pane") || doc.querySelector(".chart-markup-table .pane");
    if (td) return td;
    let best = null, area = 0;
    for (const c of doc.querySelectorAll("canvas")) {
      const r = c.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; best = c; }
    }
    return best;
  }

  function tick() {
    let out;
    try {
      if (!hit || Date.now() - hitAt > 3000) { hit = findApi(window, 0, 0, 0); hitAt = Date.now(); } // re-find now and then (Kite is a single-page app)
      if (!hit) out = { ok: false, reason: "chart not found" };
      else {
        const rng = priceRange(hit.api.activeChart());
        const el = paneEl(hit.doc);
        const r = el?.getBoundingClientRect();
        if (!rng) out = { ok: false, reason: "price scale not readable" };
        else if (!r || r.width < 50 || r.height < 50) out = { ok: false, reason: "chart hidden" };
        else out = {
          ok: true, from: rng.from, to: rng.to, mode: rng.mode,
          left: Math.round(hit.offX + r.left), top: Math.round(hit.offY + r.top),
          width: Math.round(r.width), height: Math.round(r.height),
        };
      }
    } catch (e) {
      hit = null;
      out = { ok: false, reason: "chart error" };
    }
    const sig = JSON.stringify(out);
    if (sig !== last) { last = sig; post(out); }
  }

  // The content script says when it wants geometry (Horizontal layout on an index chart); idle otherwise.
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-cs") return;
    if (e.data.want && !timer) { last = ""; tick(); timer = setInterval(tick, 250); }
    if (!e.data.want && timer) { clearInterval(timer); timer = null; }
  });
  post({ hello: true });
})();
