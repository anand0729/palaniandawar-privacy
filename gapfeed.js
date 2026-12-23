// Gap alert data: the candles of the chart selected in Kite, from the user's own Fyers login (nothing is read from
// the Kite chart's prices).
//   Past candles: one Fyers history call when a chart opens or its timeframe changes.
//   New candles: built from the extension's one shared Fyers live stream (fystream.js), so a new candle costs no API
//   call. The stream is not a REST call, so it doesn't use the per-minute / per-day API limit, which Fyers counts for
//   the whole account (shared with any other app on the same Fyers login, e.g. a trading bot).
//   Each symbol is looked up once a day (Fyers symbol-token call) to know its stream name.
// At most GAP_MAX charts are followed, and this file never makes more than GAP_PER_MIN calls a minute.
// Loaded by background.js after fystream.js and volfeed.js, so it uses their API, get, settings, istParts, marketOpen,
// tokenValid, volKey, volResOf, volIstDate and fyUser, fyWant, FY_SEG, FY_NONE.

const GAP_PER_MIN = 10, GAP_MAX = 3;
const GAP_RES = new Set([1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 120, 180, 240]); // Fyers' own minute timeframes
// Index stream names, as Fyers' own library names them
const GAP_INDEX = { "NSE:NIFTY50-INDEX": "Nifty 50", "NSE:NIFTYBANK-INDEX": "Nifty Bank", "BSE:SENSEX-INDEX": "SENSEX",
                    "NSE:FINNIFTY-INDEX": "Nifty Fin Service", "NSE:MIDCPNIFTY-INDEX": "NIFTY MID SELECT" };
const gap = {
  ports: new Map(),  // Kite tab port → { fy, res } it wants
  series: new Map(), // "NSE:NIFTY50-INDEX|5" → { fy, res, bars: Map(key → [key, o, h, l, c]), state, since, pending, err }
  calls: [],         // times of the API calls made in the last minute
  topics: {},        // fy → { topic, date } (looked up once a day)
  closeTimer: null, sendTimer: null, dirty: new Set(),
};

const gapKey = (t, res) => (res === "D" ? volIstDate(t) : volKey(t, res));
function gapBudget() {
  const now = Date.now();
  gap.calls = gap.calls.filter((t) => now - t < 60000);
  if (gap.calls.length >= GAP_PER_MIN) return false;
  gap.calls.push(now);
  return true;
}
const gapWait = () => new Promise((ok) => setTimeout(ok, 6000));
async function gapCall(fn) { // waits (up to a minute) for room under this file's own per-minute cap
  for (let i = 0; i < 10 && !gapBudget(); i++) await gapWait();
  return fn();
}

// ---------- past candles (Fyers history API, once per chart) ----------
async function gapLoad(sr) {
  sr.state = "loading"; sr.err = ""; sr.pending = [];
  const since = Date.now();
  try {
    if (!(await tokenValid())) throw new Error("Fyers login needed");
    const s = await settings();
    const { token } = await get("token");
    const now = Math.floor(since / 1000);
    const native = sr.res === "D" || GAP_RES.has(sr.res);
    const q = new URLSearchParams({
      symbol: sr.fy, resolution: native ? String(sr.res) : "1", date_format: "0", cont_flag: "1",
      range_from: String(now - (sr.res === "D" ? 30 : sr.res <= 15 ? 5 : 12) * 86400), range_to: String(now),
    });
    const r = await gapCall(() => fetch(`${API}/data/history?${q}`, { headers: { Authorization: `${s.appId}:${token}` } }));
    const j = await r.json().catch(() => ({}));
    if (j.s !== "ok") throw new Error(j.message || `Fyers history failed (HTTP ${r.status})`);
    const bars = new Map(); // Kite's 4, 25, 75 … min candles are built from 1-min ones, starting 9:15 like Kite's
    for (const [t, o, h, l, c] of j.candles || []) {
      const k = gapKey(t, sr.res), b = bars.get(k);
      if (b) { b[2] = Math.max(b[2], h); b[3] = Math.min(b[3], l); b[4] = c; } else bars.set(k, [k, o, h, l, c]);
    }
    Object.assign(sr, { bars, since, state: "ready" });
    for (const p of sr.pending) if (p.at >= since) gapAdd(sr, p); // prices that came in while this was loading
  } catch (e) {
    sr.state = "error"; sr.err = String(e.message || e); sr.errAt = Date.now(); sr.fails = (sr.fails || 0) + 1;
  }
  sr.pending = [];
  gapSendFull(sr);
}

// ---------- stream name of a symbol (Fyers symbol-token, once a day) ----------
async function gapTopic(fy) {
  const today = istParts().date;
  const known = gap.topics[fy];
  if (known?.date === today) { if (known.topic) return known.topic; throw new Error(known.err); } // a failed lookup isn't repeated today
  const s = await settings();
  const { token } = await get("token");
  const r = await gapCall(() => fetch(`${API}/data/symbol-token`, {
    method: "POST",
    headers: { Authorization: `${s.appId}:${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ symbols: [fy] }),
  }));
  const j = await r.json().catch(() => ({}));
  if (j.s !== "ok") throw new Error(j.message || `Fyers symbol lookup failed (HTTP ${r.status})`);
  const tok = String(j.validSymbol?.[fy] || "");
  const seg = FY_SEG[tok.slice(0, 4)];
  if (!tok || !seg) { gap.topics[fy] = { topic: null, err: `Fyers doesn't know ${fy}`, date: today }; throw new Error(gap.topics[fy].err); }
  const topic = GAP_INDEX[fy] ? `if|${seg}|${GAP_INDEX[fy]}` : `sf|${seg}|${tok.slice(10)}`;
  gap.topics[fy] = { topic, date: today };
  return topic;
}

// ---------- the live stream (shared, in fystream.js) ----------
const gapWantedFys = () => [...new Set(gapWanted().map((w) => w.fy))];
const gapFyOf = (topic) => Object.keys(gap.topics).find((fy) => gap.topics[fy].topic?.toLowerCase() === topic.toLowerCase());
// Tell the stream which symbols to follow: the charts now wanted, in market hours
async function gapFollow() {
  clearTimeout(gap.closeTimer);
  const fys = gapWantedFys();
  if (!fys.length || !marketOpen()) {
    // Nobody needs it: stop following after a short grace (a timeframe change re-asks at once)
    gap.closeTimer = setTimeout(() => { if (!gapWantedFys().length || !marketOpen()) fyWant("gap", []); }, 20000);
    return;
  }
  if (!(await tokenValid())) return;
  const topics = [];
  for (const fy of fys) {
    try { topics.push(await gapTopic(fy)); } catch (e) { gapStatus(String(e.message || e), fy); }
  }
  if (String(fys) !== String(gapWantedFys())) return; // changed meanwhile: that change follows on its own
  fyWant("gap", topics);
}
fyUser("gap", {
  tick(topic, vals, mult, prec) { const fy = gapFyOf(topic); if (fy) gapTick(fy, vals[0], vals[2], mult, prec); },
  subscribed(topic, ok) { const fy = gapFyOf(topic); if (fy) gapStatus(ok ? "live" : "Fyers refused the subscription", fy); },
  live(downMs) {
    // Stream was down for a while: prices in between are unknown, so the charts reload their candles once
    if (downMs > 60000) for (const sr of gap.series.values()) if (sr.state === "ready") gapLoad(sr);
  },
  status(text) { gapStatus(text); },
});

// One price update (first field = last price; third = its time, for shares / F&O and for indices alike)
function gapTick(fy, ltpRaw, tRaw, mult, prec) {
  if (ltpRaw === FY_NONE) return;
  const ltp = ltpRaw / (10 ** prec * mult), now = Date.now() / 1000;
  const t = tRaw !== FY_NONE && Math.abs(tRaw - now) < 86400 ? tRaw : now;
  const open = Math.floor((t + 19800) / 86400) * 86400 - 19800 + 555 * 60;
  if (t < open || t >= open + 375 * 60) return; // pre-open and after the close are not candles
  const p = { t, ltp, at: Date.now() };
  for (const sr of gap.series.values()) {
    if (sr.fy !== fy) continue;
    if (sr.state === "loading") sr.pending.push(p);
    else if (sr.state === "ready" && gapAdd(sr, p)) gapSendFull(sr); // a new candle: send at once (a gap can show)
    else if (sr.state === "ready") gap.dirty.add(sr);
  }
  if (!gap.sendTimer && gap.dirty.size) gap.sendTimer = setTimeout(gapSendDirty, 1000); // at most once a second
}
function gapAdd(sr, { t, ltp }) { // true = this price started a new candle
  const k = gapKey(t, sr.res), b = sr.bars.get(k);
  if (b) { b[2] = Math.max(b[2], ltp); b[3] = Math.min(b[3], ltp); b[4] = ltp; return false; }
  sr.bars.set(k, [k, ltp, ltp, ltp, ltp]);
  return true;
}

// ---------- talking to the Kite tabs ----------
// The latest session's candles plus the one before it (so the opening gap can be seen)
function gapRows(sr) {
  const keys = [...sr.bars.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (sr.res === "D") return keys.slice(-30).map((k) => sr.bars.get(k));
  const day = keys.length ? volIstDate(keys[keys.length - 1]) : "";
  let i = keys.length;
  while (i > 0 && volIstDate(keys[i - 1]) === day) i--;
  return keys.slice(Math.max(0, i - 1)).map((k) => sr.bars.get(k));
}
const gapStatusOf = (fy) => gap.statusBy?.[fy] ?? gap.statusAll ?? "";
function gapPost(sr, msg) {
  for (const [port, w] of gap.ports) if (w && w.fy === sr.fy && w.res === sr.res) {
    try { port.postMessage(msg); } catch (e) { /* tab gone */ }
  }
}
function gapSendFull(sr) {
  gap.dirty.delete(sr);
  gapPost(sr, { t: "gap", fy: sr.fy, res: sr.res, bars: gapRows(sr), err: sr.err || "", status: marketOpen() && gapStatusOf(sr.fy) !== "live" ? gapStatusOf(sr.fy) : "" });
}
function gapSendDirty() { // only the candle being formed changed
  gap.sendTimer = null;
  for (const sr of gap.dirty) {
    let last = null;
    for (const k of sr.bars.keys()) if (last == null || k > last) last = k;
    if (last != null) gapPost(sr, { t: "gapBar", fy: sr.fy, res: sr.res, bar: sr.bars.get(last) });
  }
  gap.dirty.clear();
}
function gapStatus(text, fy) { // fy = about one symbol, else about the stream
  if (fy) gap.statusBy = { ...(gap.statusBy || {}), [fy]: text };
  else { gap.statusAll = text; gap.statusBy = {}; }
  for (const [port, w] of gap.ports) if (w && (!fy || w.fy === fy)) {
    try { port.postMessage({ t: "gapStatus", fy: w.fy, res: w.res, status: text === "live" ? "" : text }); } catch (e) { /* gone */ }
  }
}

// Charts the tabs want; only the latest GAP_MAX of them are followed
function gapWanted() {
  const out = [];
  for (const w of [...gap.ports.values()].reverse()) if (w && !out.some((o) => o.fy === w.fy && o.res === w.res)) out.push(w);
  return out.slice(0, GAP_MAX);
}
function gapSync() {
  const wanted = gapWanted();
  // Candles nobody looks at any more are dropped (the next look fetches them again)
  for (const [id, sr] of gap.series) if (!wanted.some((w) => w.fy === sr.fy && w.res === sr.res) && sr.state !== "loading") {
    gap.series.delete(id); gap.dirty.delete(sr);
  } else if (sr.state === "error" && sr.fails < 3 && Date.now() - sr.errAt > 60000) gapLoad(sr); // e.g. a network blip: try again (twice)
  else if (sr.state === "kept" && marketOpen()) gapLoad(sr); // market opened: today's candles
  for (const w of wanted) {
    const id = `${w.fy}|${w.res}`;
    if (gap.series.has(id)) continue;
    const sr = { fy: w.fy, res: w.res, bars: new Map(), state: "new", pending: [], err: "", since: 0 };
    gap.series.set(id, sr);
    // Market closed and the tab still has its candles (it only reconnected, e.g. the background restarted): no gap
    // can ring until the next open, so no Fyers call; loaded at the open
    if (!marketOpen() && w.have) sr.state = "kept";
    else gapLoad(sr);
  }
  gapFollow().catch(() => {});
}

function gapWant(port, want) {
  const fy = /^(NSE|BSE):[A-Z0-9&_-]+$/.test(want?.fy || "") ? want.fy : null, res = volResOf(want?.res);
  gap.ports.set(port, fy && res ? { fy, res, have: want?.have === true } : null);
  gapSync();
  const sr = fy && res && gap.series.get(`${fy}|${res}`);
  if (sr && sr.state === "ready") gapSendFull(sr); // already here: send what we have
  if (fy && res && !sr) try { port.postMessage({ t: "gap", fy, res, bars: [], err: "", status: `more than ${GAP_MAX} charts open` }); } catch (e) { /* gone */ }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "gap") return;
  gap.ports.set(port, null);
  port.onMessage.addListener((m) => { if (m && "want" in m) gapWant(port, m.want); });
  port.onDisconnect.addListener(() => { gap.ports.delete(port); gapSync(); });
});
// Market opens / closes while a chart is open: start or stop the stream (the existing one-minute alarm wakes us)
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "trend") gapSync(); });
// Logged out of Fyers: stop the stream and forget the candles
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.token || ch.token.newValue) return;
  fyWant("gap", []); gap.series.clear(); gap.topics = {};
});
