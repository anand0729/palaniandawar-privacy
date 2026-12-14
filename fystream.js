// The one Fyers live data stream (WebSocket) of the extension, shared by everything that needs live prices:
// futures volume (volfeed.js) and gap-alert candles (gapfeed.js). Fyers suggests few connections per login, and a
// trading bot on the same login may hold its own, so the extension never opens more than this one.
// The stream is not a REST call, so it doesn't use the per-minute / per-day API limit.
// Each user registers once (fyUser) and then says which stream topics it wants (fyWant). It hears:
//   tick(topic, vals, mult, prec)  a price update (vals: raw fields, as Fyers sends them)
//   subscribed(topic, ok)          Fyers' answer to a topic it asked for
//   live(downMs)                   logged in; downMs = how long the stream was down before (0 = not known)
//   status(text)                   about the stream itself ("connecting", "live", "stream closed, reconnecting", …)
// Loaded by background.js before volfeed.js and gapfeed.js; uses that file's get, marketOpen and tokenValid.

const FY_WS = "wss://socket.fyers.in/hsm/v1-5/prod";
const FY_SEG = { 1010: "nse_cm", 1011: "nse_fo", 1012: "cde_fo", 1020: "nse_com", 1120: "mcx_fo", 1210: "bse_cm", 1211: "bse_fo", 1212: "bcs_fo" };
const FY_CHANNEL = 11;
const FY_NONE = -2147483648; // "no value" in the stream

function fyJwtKey(token) { // the stream logs in with the hsm_key inside the access token (as Fyers' own JS library does)
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).hsm_key || "";
  } catch (e) { return ""; }
}

// ---------- binary messages (Fyers HSM protocol, as Fyers' own libraries send them) ----------
function fyFrame(type, fields) { // fields: [id, Uint8Array][]
  const size = 4 + fields.reduce((n, [, d]) => n + 3 + d.length, 0);
  const b = new Uint8Array(size), dv = new DataView(b.buffer);
  dv.setUint16(0, size - 2); b[2] = type; b[3] = fields.length;
  let o = 4;
  for (const [id, d] of fields) { b[o] = id; dv.setUint16(o + 1, d.length); b.set(d, o + 3); o += 3 + d.length; }
  return b;
}
const fyText = (s) => new TextEncoder().encode(s);
const fyBits = (bits) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(bits)); return b; };
const fyAuthMsg = (key) => fyFrame(1, [[1, fyText(key)], [2, fyText("P")], [3, Uint8Array.of(1)], [4, fyText("JS_API")]]);
function fyTopicsMsg(type, topics) { // type 4 = subscribe, 5 = unsubscribe (same layout)
  const parts = topics.map(fyText), list = new Uint8Array(2 + parts.reduce((n, p) => n + 1 + p.length, 0));
  new DataView(list.buffer).setUint16(0, parts.length);
  let o = 2;
  for (const p of parts) { list[o] = p.length; list.set(p, o + 1); o += 1 + p.length; }
  return fyFrame(type, [[1, list], [2, Uint8Array.of(FY_CHANNEL)]]);
}
const fyPauseMsg = () => fyFrame(7, [[1, fyBits(0x7ffff7fe)]]);      // every channel but ours, like Fyers' library
const fyResumeMsg = () => fyFrame(8, [[1, fyBits(1 << FY_CHANNEL)]]);
const fyAckMsg = (n) => { const d = new Uint8Array(4); new DataView(d.buffer).setUint32(0, n); return fyFrame(3, [[1, d]]); };
const FY_PING = Uint8Array.of(0, 1, 11);

// ---------- who wants what ----------
const fy = {
  users: new Map(),  // name → { topics: [topic], on: { tick, subscribed, live, status } }
  feed: null,        // the open stream: { ws, subs: Map(lowercase topic → { topic, id, mult, prec, ok }), byId, asks, ... }
  connecting: false, retry: 0, retryTimer: null, closeTimer: null, lastLive: 0,
};
function fyUser(name, on) { fy.users.set(name, { topics: [], on }); }
function fyWant(name, topics) {
  fy.users.get(name).topics = topics.filter(Boolean);
  fySync();
}
function fyIsLive(topic) { // subscribed and confirmed on an open stream
  const f = fy.feed;
  return !!(topic && f?.authed && f.subs.get(topic.toLowerCase())?.ok);
}
function fyTopics() { // every topic someone wants, once (Fyers names are matched without case)
  const m = new Map();
  for (const u of fy.users.values()) for (const t of u.topics) m.set(t.toLowerCase(), t);
  return m;
}
const fyWanted = () => fyTopics().size > 0 && marketOpen();
function fyEmit(ev, ...args) {
  for (const u of fy.users.values()) try { u.on[ev]?.(...args); } catch (e) { /* one user's bug doesn't stop the others */ }
}

function fySync() {
  clearTimeout(fy.closeTimer);
  if (fyWanted()) { if (fy.feed) fyResub(); else fyConnect().catch(() => {}); return; }
  // Nobody needs the stream: close it after a short grace (a timeframe change re-asks at once)
  fy.closeTimer = setTimeout(() => { if (!fyWanted()) fyClose(); }, 20000);
}

// ---------- the connection ----------
async function fyConnect() {
  clearTimeout(fy.retryTimer); fy.retryTimer = null;
  if (fy.feed || fy.connecting || !fyWanted()) return;
  fy.connecting = true; // set before any wait, so two quick calls can't open two connections
  try {
    if (!(await tokenValid())) return;
    const { token } = await get("token");
    const key = fyJwtKey(token || "");
    if (!key) return fyEmit("status", "Fyers login has no stream key; log in again");
    if (fy.feed || !fyWanted()) return;
    const ws = new WebSocket(FY_WS);
    ws.binaryType = "arraybuffer";
    const f = fy.feed = { ws, subs: new Map(), byId: new Map(), asks: [], ack: 0, upd: 0, ping: null, authed: false,
                          lastMsg: Date.now(), downFrom: fy.lastLive };
    fyEmit("status", "connecting");
    const authWait = setTimeout(() => { if (!f.authed) ws.close(); }, 10000);
    ws.onopen = () => {
      ws.send(fyAuthMsg(key));
      f.ping = setInterval(() => { if (ws.readyState === 1) ws.send(FY_PING); }, 10000);
    };
    ws.onmessage = (e) => { f.lastMsg = Date.now(); if (e.data instanceof ArrayBuffer) fyOnMessage(f, new DataView(e.data)); };
    ws.onerror = () => {};
    ws.onclose = () => {
      clearTimeout(authWait); clearInterval(f.ping);
      if (fy.feed !== f) return;
      fy.feed = null; fy.lastLive = f.lastMsg;
      fyEmit("status", f.authed ? "stream closed, reconnecting" : "stream login refused, retrying");
      fyRetry();
    };
  } finally { fy.connecting = false; }
}
function fyRetry() {
  if (fy.retryTimer || !fyWanted()) return;
  const wait = Math.min(60, 2 ** Math.min(fy.retry++, 6)) * 1000; // 1 s, 2 s, 4 s … up to a minute
  fy.retryTimer = setTimeout(() => { fy.retryTimer = null; fyConnect().catch(() => {}); }, wait);
}
function fyClose() {
  const f = fy.feed;
  if (!f) return;
  fy.feed = null; fy.lastLive = f.lastMsg;
  clearInterval(f.ping);
  try { f.ws.close(); } catch (e) { /* already closed */ }
  fyEmit("status", "");
}
// Subscribe the topics now wanted, drop the others (no reconnect needed when a chart changes)
function fyResub() {
  const f = fy.feed;
  if (!f?.authed || f.ws.readyState !== 1) return;
  const want = fyTopics();
  const drop = [...f.subs.keys()].filter((k) => !want.has(k));
  if (drop.length) {
    f.ws.send(fyTopicsMsg(5, drop.map((k) => f.subs.get(k).topic)));
    for (const k of drop) { f.byId.delete(f.subs.get(k).id); f.subs.delete(k); }
  }
  const add = [...want].filter(([k]) => !f.subs.has(k)).map(([, t]) => t);
  if (!add.length) return;
  for (const t of add) f.subs.set(t.toLowerCase(), { topic: t, id: null, mult: 1, prec: 2, ok: false });
  f.asks.push(add); // Fyers answers each subscribe in turn
  f.ws.send(fyTopicsMsg(4, add));
}

function fyOnMessage(f, dv) {
  if (dv.byteLength < 3) return;
  const type = dv.getUint8(2);
  if (type === 1) { // login answer: "K" = ok, then how often to acknowledge
    const n = dv.getUint16(5);
    if (!(n >= 1 && dv.getUint8(7) === 0x4b)) { fyEmit("status", "Fyers refused the stream login"); f.ws.close(); return; }
    f.authed = true;
    const o = 7 + n + 1;
    if (dv.byteLength >= o + 6) f.ack = dv.getUint32(o + 2);
    f.ws.send(fyPauseMsg());
    f.ws.send(fyResumeMsg());
    fy.retry = 0;
    fyEmit("live", f.downFrom ? Date.now() - f.downFrom : 0);
    fyEmit("status", "live");
    fyResub();
    return;
  }
  if (type === 4) { // subscribe answer
    const ok = dv.byteLength > 7 && dv.getUint8(7) === 0x4b;
    for (const t of f.asks.shift() || []) {
      const s = f.subs.get(t.toLowerCase());
      if (!s) continue; // dropped meanwhile
      s.ok = ok;
      fyEmit("subscribed", s.topic, ok);
    }
    return;
  }
  if (type === 6) fyOnData(f, dv);
}
function fyOnData(f, dv) {
  if (dv.byteLength < 9) return;
  if (f.ack > 0 && ++f.upd >= f.ack) { f.upd = 0; f.ws.send(fyAckMsg(dv.getUint32(3))); }
  const count = dv.getUint16(7);
  let o = 9;
  const i32 = () => { const v = dv.getInt32(o); o += 4; return v; };
  for (let n = 0; n < count && o < dv.byteLength; n++) {
    const kind = dv.getUint8(o); o += 1;
    const id = dv.getUint16(o); o += 2;
    if (kind === 83) { // first full picture of a topic: its name tells which one it is
      const len = dv.getUint8(o); o += 1;
      const name = new TextDecoder().decode(new Uint8Array(dv.buffer, o, len)); o += len;
      const fc = dv.getUint8(o); o += 1;
      const vals = []; for (let i = 0; i < fc; i++) vals.push(i32());
      o += 2;
      const mult = dv.getUint16(o); o += 2;
      const prec = dv.getUint8(o); o += 1;
      for (let i = 0; i < 3; i++) { const sl = dv.getUint8(o); o += 1 + sl; } // exchange, token, symbol
      const key = name.toLowerCase(), s = f.subs.get(key);
      if (!s) continue;
      Object.assign(s, { id, mult: mult || 1, prec });
      f.byId.set(id, key);
      fyEmit("tick", s.topic, vals, s.mult, s.prec);
    } else if (kind === 85) { // changes
      const fc = dv.getUint8(o); o += 1;
      const vals = []; for (let i = 0; i < fc; i++) vals.push(i32());
      const s = f.subs.get(f.byId.get(id));
      if (s) fyEmit("tick", s.topic, vals, s.mult, s.prec);
    } else if (kind === 76) { // lite mode (price only)
      i32();
    } else return; // unknown block: stop reading this message
  }
}

// Market opens / closes: start or stop the stream (the existing one-minute alarm wakes us)
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "trend") fySync(); });
// Logged out of Fyers: stop the stream at once
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.token || ch.token.newValue) return;
  clearTimeout(fy.retryTimer); fy.retryTimer = null;
  fyClose();
});
