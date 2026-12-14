// Live prices for the Kite tab from the extension's one shared Fyers stream (fystream.js): the index price (for Signal's
// 15 Min / Prev Day / Max pain readings and the support / resistance and 15-min alerts) and the price of the strike
// Signal names. Without it these use the spot and option prices of the last OI refresh (30 s or more old).
// No REST call at all: index stream names are fixed, and an option's comes from its Fyers number in the option chain
// the panel already has. The stream is not a REST call either, so nothing here uses the API limit.
// Loaded by background.js after fystream.js, so it uses their marketOpen and fyUser, fyWant, FY_SEG, FY_NONE.

const LIVE_INDEX = { NIFTY: "if|nse_cm|Nifty 50", BANKNIFTY: "if|nse_cm|Nifty Bank", SENSEX: "if|bse_cm|SENSEX" };
const live = {
  ports: new Map(),  // Kite tab port → { u, opt, idxTopic, optTopic } it wants
  last: new Map(),   // topic → latest price
  dirty: new Set(), sendTimer: null, closeTimer: null,
};
function liveOptTopic(tok) { // Fyers number of an F&O contract (e.g. 101125121640380) → its stream name
  const t = String(tok || ""), seg = FY_SEG[t.slice(0, 4)];
  return /^\d{11,}$/.test(t) && seg ? `sf|${seg}|${t.slice(10)}` : null;
}
function liveSync() {
  const wanted = [...live.ports.values()].filter(Boolean);
  const topics = [...new Set(wanted.flatMap((w) => [w.idxTopic, w.optTopic]).filter(Boolean))];
  for (const t of live.last.keys()) if (!topics.includes(t)) live.last.delete(t); // old prices are not sent later
  clearTimeout(live.closeTimer);
  if (topics.length && marketOpen()) return fyWant("live", topics);
  // Nobody needs it: stop following after a short grace (a tab reload re-asks at once)
  live.closeTimer = setTimeout(() => { if (![...live.ports.values()].some(Boolean) || !marketOpen()) fyWant("live", []); }, 20000);
}
fyUser("live", {
  tick(topic, vals, mult, prec) {
    if (vals[0] === FY_NONE || ![...live.ports.values()].some((w) => w && (w.idxTopic === topic || w.optTopic === topic))) return;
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
  try { port.postMessage({ t: "px", u: w.u, idx: live.last.get(w.idxTopic) ?? null, opt: w.opt, optPx: live.last.get(w.optTopic) ?? null }); } catch (e) { /* tab gone */ }
}
function liveSend() {
  live.sendTimer = null;
  for (const [port, w] of live.ports) if (w && (live.dirty.has(w.idxTopic) || live.dirty.has(w.optTopic))) livePost(port);
  live.dirty.clear();
}
function liveWant(port, want) {
  const u = LIVE_INDEX[want?.u] ? want.u : null, opt = liveOptTopic(want?.opt) ? String(want.opt) : "";
  live.ports.set(port, u ? { u, opt, idxTopic: LIVE_INDEX[u], optTopic: liveOptTopic(opt) } : null);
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
