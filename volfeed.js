// Live futures volume for the Kite index chart. NIFTY / BANKNIFTY / SENSEX are indices: nobody trades them, so their
// own volume is 0. This uses the current month's futures volume instead (your own Fyers login, nothing shared).
//   Past candles: one Fyers history call when an index chart opens or its timeframe changes.
//   The candle being formed: Fyers' live data stream (WebSocket); each trade is added the moment it happens.
//   The stream is the extension's one shared Fyers stream (fystream.js); it is not a REST call, so it doesn't use the
//   per-minute / per-day API limit.
// VWAP uses the same candles: their prices come with the same history call. Futures trade a little above or below the
// index, so the stream also follows the index price, to measure that gap (index stream names are fixed: no REST call).
// Runs only while a Kite tab asks for it (Volume or VWAP on, index chart open); the stream only in market hours.
// Loaded by background.js after fystream.js, so it uses their API, get, set, settings, istParts, marketOpen, tokenValid
// and fyUser, fyWant, fyIsLive, FY_SEG, FY_NONE (and, once running, LIVE_INDEX from livefeed.js).

const VOL_ROOT = { NIFTY: "NSE:NIFTY", BANKNIFTY: "NSE:BANKNIFTY", SENSEX: "BSE:SENSEX" };
const VOL_MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const VOL_DAYS = (res) => (res === "D" ? 365 : res <= 1 ? 4 : res <= 5 ? 8 : res <= 15 ? 20 : 60); // history fetched once per chart

const vol = {
  ports: new Map(),   // Kite tab port → { u, res } it wants
  series: new Map(),  // "NIFTY|5" → { u, res, sym, bars: Map(key → { v, o, h, l, c }), state, since, pending, err }
  u: null,            // the index whose futures the stream follows
  topic: null,        // its stream topic (once looked up)
  cum: null, ltp: null, // today's total volume and last price, as last seen on the stream
  ltpAt: 0,           // when the futures last traded (ms)
  gap: null, gapDate: "", gapSavedAt: 0, // futures price − index price, smoothed, and the day it was measured
  closeTimer: null, sendTimer: null,
  dirty: new Set(),
};

// ---------- small helpers ----------
const volIstDate = (sec) => istParts(new Date(sec * 1000)).date;
// Candle start for a time: NSE / BSE candles start at 9:15 IST and step by the timeframe (same as Kite and Fyers).
function volKey(sec, res) {
  if (res === "D") return volIstDate(sec);
  const day = Math.floor((sec + 19800) / 86400) * 86400 - 19800; // 00:00 IST, in UTC seconds
  const open = day + 555 * 60, step = res * 60;
  return sec < open ? open : open + Math.floor((sec - open) / step) * step;
}
function volResOf(r) { // Kite's "1", "5", "60", "D", "1D" → minutes or "D"; anything else isn't offered
  const s = String(r || "").toUpperCase();
  if (/^\d+$/.test(s) && +s >= 1 && +s <= 240) return +s;
  return s === "D" || s === "1D" ? "D" : null;
}
// ---------- which futures contract: the current month's (next month's once it has expired) ----------
const volFutLoads = {};
function volFutures(u) { // one lookup at a time per index (the stream and the history ask together)
  volFutLoads[u] ||= volFuturesLoad(u).finally(() => delete volFutLoads[u]);
  return volFutLoads[u];
}
async function volFuturesLoad(u) {
  const today = istParts().date;
  const { volSym } = await get("volSym");
  if (volSym?.date === today && volSym[u]) return volSym[u];
  const [y, m] = today.split("-").map(Number);
  const names = [0, 1].map((k) => {
    const mm = (m - 1 + k) % 12, yy = y + Math.floor((m - 1 + k) / 12);
    return `${VOL_ROOT[u]}${String(yy).slice(2)}${VOL_MON[mm]}FUT`;
  });
  const s = await settings();
  const { token } = await get("token");
  const r = await fetch(`${API}/data/symbol-token`, {
    method: "POST",
    headers: { Authorization: `${s.appId}:${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ symbols: names }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.s !== "ok") throw new Error(j.message || `Fyers symbol lookup failed (HTTP ${r.status})`);
  const sym = names.find((n) => j.validSymbol?.[n]);
  if (!sym) throw new Error(`No ${u} futures contract found`);
  const fy = String(j.validSymbol[sym]);
  const seg = FY_SEG[fy.slice(0, 4)];
  if (!seg) throw new Error("Unknown Fyers segment for " + sym);
  const out = { sym, topic: `sf|${seg}|${fy.slice(10)}` };
  const keep = volSym?.date === today ? volSym : { date: today };
  await set({ volSym: { ...keep, [u]: out } });
  return out;
}

// ---------- past candles (Fyers history API) ----------
async function volLoad(sr) {
  sr.state = "loading"; sr.err = ""; sr.pending = [];
  const since = Date.now();
  try {
    const { sym } = await volFutures(sr.u);
    const s = await settings();
    const { token } = await get("token");
    const now = Math.floor(since / 1000);
    const q = new URLSearchParams({
      symbol: sym, resolution: sr.res === "D" ? "D" : String(sr.res), date_format: "0",
      range_from: String(now - VOL_DAYS(sr.res) * 86400), range_to: String(now), cont_flag: "1",
    });
    const r = await fetch(`${API}/data/history?${q}`, { headers: { Authorization: `${s.appId}:${token}` } });
    const j = await r.json().catch(() => ({}));
    if (j.s !== "ok") throw new Error(j.message || `Fyers history failed (HTTP ${r.status})`);
    const bars = new Map();
    for (const [t, o, h, l, c, v] of j.candles || []) {
      const k = volKey(t, sr.res), b = bars.get(k);
      if (b) { b.v += v || 0; b.c = c; b.h = Math.max(b.h, h); b.l = Math.min(b.l, l); }
      else bars.set(k, { v: v || 0, o, h, l, c });
    }
    Object.assign(sr, { sym, bars, since, state: "ready", closedLoad: !marketOpen() }); // loaded after the close: final candles
    for (const p of sr.pending) if (p.at >= since) volAdd(sr, p); // trades that came in while this was loading
    sr.pending = [];
  } catch (e) {
    sr.state = "error"; sr.err = String(e.message || e);
  }
  volSendFull(sr);
}

// ---------- the live stream (shared, in fystream.js) ----------
// Follow the futures of index u on the stream (null = stop following)
async function volFollow(u) {
  if (u !== vol.u) {
    if (vol.u) vol.statusBy = { ...(vol.statusBy || {}), [vol.u]: "" }; // no longer "live"
    Object.assign(vol, { u, topic: null, cum: null, ltp: null, ltpAt: 0, gap: null, gapDate: "", gapSavedAt: 0 });
    fyWant("vol", []);
  }
  if (!u || vol.topic) return fyWant("vol", vol.topic ? [vol.topic, LIVE_INDEX[u]] : []);
  if (!(await tokenValid())) return;
  try {
    const { topic } = await volFutures(u);
    if (vol.u !== u) return; // asked for something else meanwhile
    Object.assign(vol, { topic, cum: null });
    fyWant("vol", [topic, LIVE_INDEX[u]]);
  } catch (e) { if (vol.u === u) volStatus(u, String(e.message || e)); } // tried again at the next sync (a minute at most)
}
fyUser("vol", {
  tick(topic, vals, mult, prec) {
    if (!vol.u) return;
    if (topic === vol.topic) volTick(vals[0], vals[1], vals[2], mult, prec);
    else if (topic.toLowerCase() === LIVE_INDEX[vol.u].toLowerCase() && vals[0] !== FY_NONE) volGapTick(vals[0] / (10 ** prec * mult));
  },
  subscribed(topic, ok) {
    if (!vol.u || topic !== vol.topic) return;
    vol.cum = null; // a fresh start on the stream: its first total is just the starting point
    volStatus(vol.u, ok ? "live" : "Fyers refused the subscription");
  },
  live(downMs) {
    vol.cum = null;
    // Stream was down for a while: trades in the gap are unknown, so the open charts reload their candles once.
    if (vol.u && downMs > 60000) for (const sr of vol.series.values()) if (sr.u === vol.u && sr.state === "ready") volLoad(sr);
  },
  status(text) { if (vol.u && text !== "live") volStatus(vol.u, text); }, // "live" comes with our own subscription
});

// One update: total volume traded today → the part that is new goes into its candle.
function volTick(ltpRaw, cumRaw, lttRaw, mult, prec) {
  const f = vol;
  if (ltpRaw !== FY_NONE) f.ltp = ltpRaw / (10 ** prec * mult);
  if (cumRaw === FY_NONE) return;
  const now = Date.now() / 1000;
  const t = lttRaw !== FY_NONE && Math.abs(lttRaw - now) < 86400 ? lttRaw : now;
  if (f.cum == null || cumRaw < f.cum) { f.cum = cumRaw; return; } // first value (or a new day): just the starting point
  const d = cumRaw - f.cum;
  f.cum = cumRaw;
  if (d > 0) f.ltpAt = Date.now();
  if (d <= 0 && f.ltp == null) return;
  const p = { t, d, ltp: f.ltp, at: Date.now() };
  for (const sr of vol.series.values()) {
    if (sr.u !== vol.u) continue;
    if (sr.state === "loading") sr.pending.push(p);
    else if (sr.state === "ready") { volAdd(sr, p); vol.dirty.add(sr); }
  }
  if (!vol.sendTimer && vol.dirty.size) vol.sendTimer = setTimeout(volSendDirty, 300); // at most ~3 updates a second
}
function volAdd(sr, { t, d, ltp }) {
  const k = volKey(t, sr.res);
  let b = sr.bars.get(k);
  if (!b) sr.bars.set(k, (b = { v: 0, o: ltp, h: ltp, l: ltp, c: ltp }));
  b.v += Math.max(0, d);
  if (ltp != null) {
    b.c = ltp;
    if (b.o == null) b.o = b.h = b.l = ltp;
    b.h = Math.max(b.h, ltp); b.l = Math.min(b.l, ltp);
  }
  sr.last = k;
}

// ---------- futures price − index price (moves the futures VWAP onto the index chart) ----------
// Measured from the stream at each index price, while the futures traded in the last 30 s; smoothed over ~20 prices.
// The day's last value is saved (once a minute at most), so the line also fits after the market closes.
function volGapTick(idx) {
  const { date, mins } = istParts();
  if (!(idx > 0) || vol.ltp == null || Date.now() - vol.ltpAt > 30000 || mins < mkt.o || mins >= mkt.c) return; // market hours from Settings (background.js)
  const g = vol.ltp - idx;
  if (Math.abs(g) > idx * 0.03) return; // not a real gap (a bad price)
  vol.gap = vol.gap == null || vol.gapDate !== date ? g : vol.gap + (g - vol.gap) * 0.05;
  vol.gapDate = date;
  if (Date.now() - vol.gapSavedAt < 60000) return;
  vol.gapSavedAt = Date.now();
  volGapSave(vol.u, { date, gap: vol.gap }).catch(() => {});
}
async function volGapSave(u, g) {
  const { volGap } = await get("volGap");
  await set({ volGap: { ...(volGap || {}), [u]: g } });
}
const volLastKey = (sr) => { let last = null; for (const k of sr.bars.keys()) if (last == null || k > last) last = k; return last; };
// The gap of the day the last candle belongs to; null = not measured that day (the tab then works it out from the day's 15-min index candles)
async function volGapOf(sr) {
  const k = volLastKey(sr);
  if (k == null || sr.res === "D") return null;
  const day = volIstDate(k);
  if (vol.u === sr.u && vol.gap != null && vol.gapDate === day) return vol.gap;
  try { const g = (await get("volGap")).volGap?.[sr.u]; return g?.date === day && isFinite(g.gap) ? g.gap : null; } catch (e) { return null; }
}

// ---------- talking to the Kite tabs ----------
// [candle, volume, up?, typical price (high + low + close) ÷ 3, close]
const volRow = (k, b) => [k, b.v, b.c == null || b.o == null || b.c >= b.o ? 1 : 0, b.c == null ? null : (b.h + b.l + b.c) / 3, b.c];
async function volSendFull(sr) {
  const gap = await volGapOf(sr); // before the candles are read, so they are the newest
  const bars = [...sr.bars].map(([k, b]) => volRow(k, b));
  for (const [port, w] of vol.ports) if (w?.u === sr.u && w.res === sr.res) {
    try { port.postMessage({ t: "full", u: sr.u, res: sr.res, sym: sr.sym || "", bars, gap, err: sr.err || "", status: volStatusOf(sr.u) }); } catch (e) { /* tab gone */ }
  }
}
function volSendDirty() {
  vol.sendTimer = null;
  for (const sr of vol.dirty) {
    const keys = [...sr.bars.keys()];
    const at = keys.indexOf(sr.last);
    const rows = keys.slice(Math.max(0, at - 1), at + 1).map((k) => volRow(k, sr.bars.get(k))); // this candle and the one before
    for (const [port, w] of vol.ports) if (w?.u === sr.u && w.res === sr.res) {
      try { port.postMessage({ t: "bars", u: sr.u, res: sr.res, bars: rows, gap: vol.gapDate === istParts().date ? vol.gap : null }); } catch (e) { /* tab gone */ }
    }
  }
  vol.dirty.clear();
}
const volStatusOf = (u) => vol.statusBy?.[u] || (marketOpen() ? "" : "market closed");
function volStatus(u, text) {
  vol.statusBy = { ...(vol.statusBy || {}), [u]: text };
  for (const [port, w] of vol.ports) if (w?.u === u) try { port.postMessage({ t: "status", u, status: text }); } catch (e) { /* tab gone */ }
}

async function volWant(port, want) {
  const u = VOL_ROOT[want?.u] ? want.u : null, res = volResOf(want?.res), have = want?.have === true;
  vol.ports.set(port, u && res ? { u, res } : null);
  if (u && !res) { try { port.postMessage({ t: "status", u, status: "volume needs a minute or day chart" }); } catch (e) { /* gone */ } }
  volSync();
  if (!u || !res) return;
  if (!(await tokenValid())) { try { port.postMessage({ t: "status", u, status: "Fyers login needed" }); } catch (e) { /* gone */ } return; }
  const id = `${u}|${res}`;
  let sr = vol.series.get(id);
  if (!sr) vol.series.set(id, (sr = { u, res, bars: new Map(), state: "new", pending: [] }));
  // Reuse candles already here while the stream has kept them current; otherwise one history call.
  // Market closed: candles loaded after the close never change, so they are kept until the next open.
  const open = marketOpen();
  const fresh = sr.state === "ready" && (open ? vol.u === u && fyIsLive(vol.topic) && Date.now() - sr.since < 6 * 36e5 : sr.closedLoad || Date.now() - sr.since < 15 * 60000);
  if (sr.state === "loading") return;
  if (fresh) return volSendFull(sr);
  // Market closed and the tab still shows its candles (it only reconnected, e.g. the background restarted): nothing
  // new can come, so no Fyers call. Loaded at the next open by volSync.
  if (!open && have) { sr.state = "kept"; try { port.postMessage({ t: "status", u, status: "market closed" }); } catch (e) { /* gone */ } return; }
  await volLoad(sr);
}
function volSync() {
  const wanted = [...vol.ports.values()].filter(Boolean);
  // Candles nobody looks at any more are dropped (the next look fetches them again)
  for (const [id, sr] of vol.series) if (!wanted.some((w) => w.u === sr.u && w.res === sr.res) && sr.state !== "loading") {
    if (!sr.idleAt) sr.idleAt = Date.now(); else if (Date.now() - sr.idleAt > 10 * 60000) vol.series.delete(id);
  } else {
    delete sr.idleAt;
    if (sr.state === "kept" && marketOpen()) volLoad(sr).catch(() => {}); // market opened: today's candles
  }
  const u = wanted.at(-1)?.u || null; // one stream: the index the latest tab asked for
  clearTimeout(vol.closeTimer);
  if (u && marketOpen()) { volFollow(u).catch(() => {}); return; }
  // Nobody needs it: stop following after a short grace (a timeframe change re-asks at once)
  vol.closeTimer = setTimeout(() => { if (![...vol.ports.values()].some(Boolean) || !marketOpen()) volFollow(null).catch(() => {}); }, 20000);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "vol") return;
  vol.ports.set(port, null);
  port.onMessage.addListener((m) => { if (m && "want" in m) volWant(port, m.want).catch(() => {}); });
  port.onDisconnect.addListener(() => { vol.ports.delete(port); volSync(); });
});
// Logged out of Fyers: stop the stream and forget the candles
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.token || ch.token.newValue) return;
  volFollow(null).catch(() => {}); vol.series.clear();
  for (const [port, w] of vol.ports) if (w) try { port.postMessage({ t: "status", u: w.u, status: "Fyers login needed" }); } catch (e) { /* gone */ }
});
// Market opens / closes while a chart is open: start or stop the stream (the existing one-minute alarm wakes us)
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "trend") volSync(); });
