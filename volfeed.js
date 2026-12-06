// Live futures volume for the Kite index chart. NIFTY / BANKNIFTY / SENSEX are indices: nobody trades them, so their
// own volume is 0. This uses the current month's futures volume instead (your own Fyers login, nothing shared).
//   Past candles: one Fyers history call when an index chart opens or its timeframe changes.
//   The candle being formed: Fyers' live data stream (WebSocket); each trade is added the moment it happens.
//   The stream is not a REST call, so it doesn't use the per-minute / per-day API limit.
// Runs only while a Kite tab asks for it (Volume on, index chart open); the stream only in market hours.
// Loaded by background.js (importScripts), so it uses that file's API, get, set, settings, istParts, marketOpen, tokenValid.

const VOL_WS = "wss://socket.fyers.in/hsm/v1-5/prod";
const VOL_ROOT = { NIFTY: "NSE:NIFTY", BANKNIFTY: "NSE:BANKNIFTY", SENSEX: "BSE:SENSEX" };
const VOL_MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const VOL_SEG = { 1010: "nse_cm", 1011: "nse_fo", 1012: "cde_fo", 1020: "nse_com", 1120: "mcx_fo", 1210: "bse_cm", 1211: "bse_fo", 1212: "bcs_fo" };
const VOL_CHANNEL = 11;
const VOL_NONE = -2147483648; // "no value" in the stream
const VOL_DAYS = (res) => (res === "D" ? 365 : res <= 1 ? 4 : res <= 5 ? 8 : res <= 15 ? 20 : 60); // history fetched once per chart

const vol = {
  ports: new Map(),   // Kite tab port → { u, res } it wants
  series: new Map(),  // "NIFTY|5" → { u, res, sym, bars: Map(key → { v, o, c }), state, since, pending, err }
  feed: null,         // the open stream: { ws, u, sym, topic, cum, ltp, ... }
  retry: 0, retryTimer: null, closeTimer: null, sendTimer: null,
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
function volJwtKey(token) { // the stream logs in with the hsm_key inside the access token (as Fyers' own JS library does)
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).hsm_key || "";
  } catch (e) { return ""; }
}

// ---------- binary messages (Fyers HSM protocol, as Fyers' own libraries send them) ----------
function volFrame(type, fields) { // fields: [id, Uint8Array][]
  const size = 4 + fields.reduce((n, [, d]) => n + 3 + d.length, 0);
  const b = new Uint8Array(size), dv = new DataView(b.buffer);
  dv.setUint16(0, size - 2); b[2] = type; b[3] = fields.length;
  let o = 4;
  for (const [id, d] of fields) { b[o] = id; dv.setUint16(o + 1, d.length); b.set(d, o + 3); o += 3 + d.length; }
  return b;
}
const volText = (s) => new TextEncoder().encode(s);
const volBits = (bits) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(bits)); return b; };
const volAuthMsg = (key) => volFrame(1, [[1, volText(key)], [2, volText("P")], [3, Uint8Array.of(1)], [4, volText("JS_API")]]);
function volSubMsg(topics) {
  const parts = topics.map(volText), list = new Uint8Array(2 + parts.reduce((n, p) => n + 1 + p.length, 0));
  new DataView(list.buffer).setUint16(0, parts.length);
  let o = 2;
  for (const p of parts) { list[o] = p.length; list.set(p, o + 1); o += 1 + p.length; }
  return volFrame(4, [[1, list], [2, Uint8Array.of(VOL_CHANNEL)]]);
}
const volPauseMsg = () => volFrame(7, [[1, volBits(0x7ffff7fe)]]);      // every channel but ours, like Fyers' library
const volResumeMsg = () => volFrame(8, [[1, volBits(1 << VOL_CHANNEL)]]);
const volAckMsg = (n) => { const d = new Uint8Array(4); new DataView(d.buffer).setUint32(0, n); return volFrame(3, [[1, d]]); };
const VOL_PING = Uint8Array.of(0, 1, 11);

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
  const seg = VOL_SEG[fy.slice(0, 4)];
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
    for (const [t, o, , , c, v] of j.candles || []) {
      const k = volKey(t, sr.res), b = bars.get(k);
      if (b) { b.v += v || 0; b.c = c; } else bars.set(k, { v: v || 0, o, c });
    }
    Object.assign(sr, { sym, bars, since, state: "ready" });
    for (const p of sr.pending) if (p.at >= since) volAdd(sr, p); // trades that came in while this was loading
    sr.pending = [];
  } catch (e) {
    sr.state = "error"; sr.err = String(e.message || e);
  }
  volSendFull(sr);
}

// ---------- the live stream ----------
function volStreamWanted(u) {
  return [...vol.ports.values()].some((w) => w?.u === u) && marketOpen();
}
async function volConnect(u) {
  clearTimeout(vol.retryTimer); vol.retryTimer = null;
  if (vol.feed && vol.feed.u === u && vol.feed.ws.readyState <= 1) return; // already open / opening
  if (vol.connecting === u) return; // a start for this index is already under way
  volClose();
  vol.connecting = u;
  try { await volOpen(u); } finally { if (vol.connecting === u) vol.connecting = null; }
}
async function volOpen(u) {
  if (!volStreamWanted(u) || !(await tokenValid())) return;
  let fut;
  try { fut = await volFutures(u); } catch (e) { volStatus(u, String(e.message || e)); return volRetry(u); }
  if (!volStreamWanted(u) || vol.feed) return; // asked for something else meanwhile
  const { token } = await get("token");
  const key = volJwtKey(token || "");
  if (!key) return volStatus(u, "Fyers login has no stream key; log in again");
  const ws = new WebSocket(VOL_WS);
  ws.binaryType = "arraybuffer";
  const f = vol.feed = { ws, u, sym: fut.sym, topic: fut.topic, topicId: null, mult: 1, prec: 2, cum: null, ltp: null,
                         ack: 0, upd: 0, ping: null, authed: false, lastMsg: Date.now(), gapFrom: vol.lastLive?.[u] || 0 };
  volStatus(u, "connecting");
  const authWait = setTimeout(() => { if (!f.authed) ws.close(); }, 10000);
  ws.onopen = () => {
    ws.send(volAuthMsg(key));
    f.ping = setInterval(() => { if (ws.readyState === 1) ws.send(VOL_PING); }, 10000);
  };
  ws.onmessage = (e) => {
    f.lastMsg = Date.now();
    if (e.data instanceof ArrayBuffer) volOnMessage(f, new DataView(e.data));
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    clearTimeout(authWait); clearInterval(f.ping);
    if (vol.feed !== f) return;
    vol.feed = null;
    vol.lastLive = { ...(vol.lastLive || {}), [u]: f.lastMsg };
    volStatus(u, f.authed ? "stream closed, reconnecting" : "stream login refused, retrying");
    volRetry(u);
  };
}
function volRetry(u) {
  if (vol.retryTimer || !volStreamWanted(u)) return;
  const wait = Math.min(60, 2 ** Math.min(vol.retry++, 6)) * 1000; // 1 s, 2 s, 4 s … up to a minute
  vol.retryTimer = setTimeout(() => { vol.retryTimer = null; volConnect(u).catch(() => {}); }, wait);
}
function volClose() {
  const f = vol.feed;
  if (!f) return;
  vol.feed = null;
  clearInterval(f.ping);
  vol.statusBy = { ...(vol.statusBy || {}), [f.u]: "" }; // no longer "live"
  try { f.ws.close(); } catch (e) { /* already closed */ }
}

function volOnMessage(f, dv) {
  if (dv.byteLength < 3) return;
  const type = dv.getUint8(2);
  if (type === 1) { // login answer: "K" = ok, then how often to acknowledge
    const n = dv.getUint16(5);
    const ok = n >= 1 && dv.getUint8(7) === 0x4b;
    if (!ok) { volStatus(f.u, "Fyers refused the stream login"); f.ws.close(); return; }
    f.authed = true;
    const o = 7 + n + 1;
    if (dv.byteLength >= o + 6) f.ack = dv.getUint32(o + 2);
    f.ws.send(volSubMsg([f.topic]));
    f.ws.send(volPauseMsg());
    f.ws.send(volResumeMsg());
    return;
  }
  if (type === 4) { // subscribe answer
    if (dv.byteLength > 7 && dv.getUint8(7) === 0x4b) {
      vol.retry = 0;
      // Stream was down for a while: trades in the gap are unknown, so the open charts reload their candles once.
      if (f.gapFrom && Date.now() - f.gapFrom > 60000) for (const sr of vol.series.values()) if (sr.u === f.u && sr.state === "ready") volLoad(sr);
      volStatus(f.u, "live");
    } else volStatus(f.u, "Fyers refused the subscription");
    return;
  }
  if (type === 6) volOnData(f, dv);
}

function volOnData(f, dv) {
  if (dv.byteLength < 9) return;
  if (f.ack > 0 && ++f.upd >= f.ack) { f.upd = 0; f.ws.send(volAckMsg(dv.getUint32(3))); }
  const count = dv.getUint16(7);
  let o = 9;
  const i32 = () => { const v = dv.getInt32(o); o += 4; return v; };
  for (let n = 0; n < count && o < dv.byteLength; n++) {
    const kind = dv.getUint8(o); o += 1;
    const topicId = dv.getUint16(o); o += 2;
    if (kind === 83) { // first full picture of the symbol
      const len = dv.getUint8(o); o += 1;
      const name = new TextDecoder().decode(new Uint8Array(dv.buffer, o, len)); o += len;
      const fc = dv.getUint8(o); o += 1;
      const vals = []; for (let i = 0; i < fc; i++) vals.push(i32());
      o += 2;
      const mult = dv.getUint16(o); o += 2;
      const prec = dv.getUint8(o); o += 1;
      for (let i = 0; i < 3; i++) { const sl = dv.getUint8(o); o += 1 + sl; } // exchange, token, symbol
      if (name !== f.topic) continue;
      f.topicId = topicId; f.mult = mult || 1; f.prec = prec;
      volTick(f, vals[0], vals[1], vals[2]);
    } else if (kind === 85) { // changes
      const fc = dv.getUint8(o); o += 1;
      const vals = []; for (let i = 0; i < fc; i++) vals.push(i32());
      if (topicId === f.topicId) volTick(f, vals[0], vals[1], vals[2]);
    } else if (kind === 76) { // lite mode (price only)
      i32();
    } else return; // unknown block: stop reading this message
  }
}

// One update: total volume traded today → the part that is new goes into its candle.
function volTick(f, ltpRaw, cumRaw, lttRaw) {
  if (ltpRaw !== VOL_NONE) f.ltp = ltpRaw / (10 ** f.prec * f.mult);
  if (cumRaw === VOL_NONE) return;
  const now = Date.now() / 1000;
  const t = lttRaw !== VOL_NONE && Math.abs(lttRaw - now) < 86400 ? lttRaw : now;
  if (f.cum == null || cumRaw < f.cum) { f.cum = cumRaw; return; } // first value (or a new day): just the starting point
  const d = cumRaw - f.cum;
  f.cum = cumRaw;
  if (d <= 0 && f.ltp == null) return;
  const p = { t, d, ltp: f.ltp, at: Date.now() };
  for (const sr of vol.series.values()) {
    if (sr.u !== f.u) continue;
    if (sr.state === "loading") sr.pending.push(p);
    else if (sr.state === "ready") { volAdd(sr, p); vol.dirty.add(sr); }
  }
  if (!vol.sendTimer && vol.dirty.size) vol.sendTimer = setTimeout(volSendDirty, 300); // at most ~3 updates a second
}
function volAdd(sr, { t, d, ltp }) {
  const k = volKey(t, sr.res);
  let b = sr.bars.get(k);
  if (!b) sr.bars.set(k, (b = { v: 0, o: ltp, c: ltp }));
  b.v += Math.max(0, d);
  if (ltp != null) { b.c = ltp; if (b.o == null) b.o = ltp; }
  sr.last = k;
}

// ---------- talking to the Kite tabs ----------
const volRow = (k, b) => [k, b.v, b.c == null || b.o == null || b.c >= b.o ? 1 : 0];
function volSendFull(sr) {
  const bars = [...sr.bars].map(([k, b]) => volRow(k, b));
  for (const [port, w] of vol.ports) if (w?.u === sr.u && w.res === sr.res) {
    try { port.postMessage({ t: "full", u: sr.u, res: sr.res, sym: sr.sym || "", bars, err: sr.err || "", status: volStatusOf(sr.u) }); } catch (e) { /* tab gone */ }
  }
}
function volSendDirty() {
  vol.sendTimer = null;
  for (const sr of vol.dirty) {
    const keys = [...sr.bars.keys()];
    const at = keys.indexOf(sr.last);
    const rows = keys.slice(Math.max(0, at - 1), at + 1).map((k) => volRow(k, sr.bars.get(k))); // this candle and the one before
    for (const [port, w] of vol.ports) if (w?.u === sr.u && w.res === sr.res) {
      try { port.postMessage({ t: "bars", u: sr.u, res: sr.res, bars: rows }); } catch (e) { /* tab gone */ }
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
  const u = VOL_ROOT[want?.u] ? want.u : null, res = volResOf(want?.res);
  vol.ports.set(port, u && res ? { u, res } : null);
  if (u && !res) { try { port.postMessage({ t: "status", u, status: "volume needs a minute or day chart" }); } catch (e) { /* gone */ } }
  volSync();
  if (!u || !res) return;
  if (!(await tokenValid())) { try { port.postMessage({ t: "status", u, status: "Fyers login needed" }); } catch (e) { /* gone */ } return; }
  const id = `${u}|${res}`;
  let sr = vol.series.get(id);
  if (!sr) vol.series.set(id, (sr = { u, res, bars: new Map(), state: "new", pending: [] }));
  // Reuse candles already here while the stream has kept them current; otherwise one history call.
  const fresh = sr.state === "ready" && (vol.feed?.u === u && vol.feed.authed || !marketOpen()) && Date.now() - sr.since < (marketOpen() ? 6 * 36e5 : 15 * 60000);
  if (sr.state === "loading") return;
  if (fresh) volSendFull(sr); else await volLoad(sr);
}
function volSync() {
  const wanted = [...vol.ports.values()].filter(Boolean);
  // Candles nobody looks at any more are dropped (the next look fetches them again)
  for (const [id, sr] of vol.series) if (!wanted.some((w) => w.u === sr.u && w.res === sr.res) && sr.state !== "loading") {
    if (!sr.idleAt) sr.idleAt = Date.now(); else if (Date.now() - sr.idleAt > 10 * 60000) vol.series.delete(id);
  } else delete sr.idleAt;
  const u = wanted.at(-1)?.u || null; // one stream: the index the latest tab asked for
  clearTimeout(vol.closeTimer);
  if (u && marketOpen()) { if (vol.feed?.u !== u) volConnect(u).catch(() => {}); return; }
  // Nobody needs the stream: close it after a short grace (a timeframe change re-asks at once)
  vol.closeTimer = setTimeout(() => { if (![...vol.ports.values()].some(Boolean) || !marketOpen()) volClose(); }, 20000);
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
  volClose(); vol.series.clear();
  for (const [port, w] of vol.ports) if (w) try { port.postMessage({ t: "status", u: w.u, status: "Fyers login needed" }); } catch (e) { /* gone */ }
});
// Market opens / closes while a chart is open: start or stop the stream (the existing one-minute alarm wakes us)
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "trend") volSync(); });
