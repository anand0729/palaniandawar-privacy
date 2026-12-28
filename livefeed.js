// Live prices for the Kite tab from the extension's one shared Fyers stream (fystream.js): the index price (for Signal's
// 15 Min / Prev Day / Max pain readings and the support / resistance and 15-min alerts), the price of the strike
// Signal names, and the other indexes the user's own price alerts (My alerts) are set on. Without it these use the spot and option prices of the last OI refresh (30 s or more old).
// No REST call at all: index stream names are fixed, and an option's comes from its Fyers number in the option chain
// the panel already has. The stream is not a REST call either, so nothing here uses the API limit.
// Paper trade's open positions, waiting orders and the strikes it shows are followed the same way (pt = Kite tokens).
// Loaded by background.js after fystream.js, so it uses their marketOpen and fyUser, fyWant, FY_SEG, FY_NONE.

const LIVE_INDEX = { NIFTY: "if|nse_cm|Nifty 50", BANKNIFTY: "if|nse_cm|Nifty Bank", SENSEX: "if|bse_cm|SENSEX" };
const live = {
  ports: new Map(),  // Kite tab port → { u, opt, idxTopic, optTopic, more, pt, topics } it wants (more = My alerts' indexes)
  last: new Map(),   // topic → latest price
  dirty: new Set(), sendTimer: null, closeTimer: null,
};
function liveOptTopic(tok) { // Fyers number of an F&O contract (e.g. 101125121640380) → its stream name
  const t = String(tok || ""), seg = FY_SEG[t.slice(0, 4)];
  return /^\d{11,}$/.test(t) && seg ? `sf|${seg}|${t.slice(10)}` : null;
}
// Kite's instrument number is the exchange's own × 256 + the segment, and the exchange's own number is in Fyers' stream name
const LIVE_SEG = { 1: "nse_cm", 2: "nse_fo", 4: "bse_cm", 5: "bse_fo" }, LIVE_KITE_IDX = { 256265: "NIFTY", 260105: "BANKNIFTY", 265: "SENSEX" };
function liveKiteTopic(tok) {
  if (LIVE_KITE_IDX[tok]) return LIVE_INDEX[LIVE_KITE_IDX[tok]];
  return Number.isInteger(tok) && tok > 255 && LIVE_SEG[tok & 255] ? `sf|${LIVE_SEG[tok & 255]}|${Math.floor(tok / 256)}` : null;
}
function liveSync() {
  const wanted = [...live.ports.values()].filter(Boolean);
  const topics = [...new Set(wanted.flatMap((w) => w.topics))];
  for (const t of live.last.keys()) if (!topics.includes(t)) live.last.delete(t); // old prices are not sent later
  clearTimeout(live.closeTimer);
  if (topics.length && marketOpen()) return fyWant("live", topics);
  // Nobody needs it: stop following after a short grace (a tab reload re-asks at once)
  live.closeTimer = setTimeout(() => { if (![...live.ports.values()].some(Boolean) || !marketOpen()) fyWant("live", []); }, 20000);
}
fyUser("live", {
  tick(topic, vals, mult, prec) {
    if (vals[0] === FY_NONE || ![...live.ports.values()].some((w) => w?.topics.includes(topic))) return;
    const v = vals[0] / (10 ** prec * mult);
    if (live.last.get(topic) === v) return;
    live.last.set(topic, v);
    live.dirty.add(topic);
    if (!live.sendTimer) live.sendTimer = setTimeout(liveSend, 1000); // at most once a second
  },
  status(text) { // stream down: the tabs go back to the last OI refresh's prices until it is back
    if (text === "live") return;
    live.last.clear();
    for (const port of live.ports.keys()) livePost(port);
  },
});
function livePost(port) {
  const w = live.ports.get(port);
  if (!w) return;
  const ix = Object.fromEntries(w.more.map((u) => [u, live.last.get(LIVE_INDEX[u]) ?? null]));
  const pt = {};
  for (const [tok, topic] of w.pt) if (live.last.has(topic)) pt[tok] = live.last.get(topic);
  try { port.postMessage({ t: "px", u: w.u, idx: live.last.get(w.idxTopic) ?? null, opt: w.opt, optPx: live.last.get(w.optTopic) ?? null, ix, pt }); } catch (e) { /* tab gone */ }
}
function liveSend() {
  live.sendTimer = null;
  for (const [port, w] of live.ports) if (w?.topics.some((t) => live.dirty.has(t))) livePost(port);
  live.dirty.clear();
}
function liveWant(port, want) {
  const u = LIVE_INDEX[want?.u] ? want.u : null, opt = liveOptTopic(want?.opt) ? String(want.opt) : "";
  const more = [...new Set((Array.isArray(want?.more) ? want.more : []).filter((x) => Object.hasOwn(LIVE_INDEX, x)))];
  const pt = (Array.isArray(want?.pt) ? want.pt : []).slice(0, 120).map((t) => [t, liveKiteTopic(t)]).filter((x) => x[1]);
  const w = u ? { u, opt, idxTopic: LIVE_INDEX[u], optTopic: liveOptTopic(opt), more, pt } : null;
  if (w) w.topics = [...new Set([w.idxTopic, w.optTopic, ...more.map((x) => LIVE_INDEX[x]), ...pt.map((x) => x[1])].filter(Boolean))];
  live.ports.set(port, w);
  liveSync();
  livePost(port); // what is already known, at once
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "live") return;
  live.ports.set(port, null);
  port.onMessage.addListener((m) => { if (m && "want" in m) liveWant(port, m.want); });
  port.onDisconnect.addListener(() => { live.ports.delete(port); liveSync(); });
});
// Market opens / closes while a tab is open: follow or stop (the existing one-minute alarm wakes us)
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "trend") liveSync(); });
// Logged out of Fyers: forget the prices
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.token || ch.token.newValue) return;
  live.last.clear(); fyWant("live", []);
});
