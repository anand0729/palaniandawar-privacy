// Background service worker: Fyers login, OI and price-level fetches (asked for by the open Kite tab), OI snapshot storage.
// Also the Kite Connect login (your own app) and the positions / holdings / orders the AVG window asks for.
const API = "https://api-t1.fyers.in";
const KITE = "https://api.kite.trade";

// Count every Fyers REST call made today (OI, candles, volume, gap alert, login). The free Fyers plan is shared
// with the trading bot, so the extension stops at its own daily limit (Settings → "Fyers calls per day", default 800);
// the panel shows the count as a thin red bar. Login is never blocked. The live stream is not a REST call and is not counted.
const FY_MAX_DEF = 800;
let fyUse = null; // { date, n }
let fyUseQ = Promise.resolve();
const rawFetch = self.fetch.bind(self);
self.fetch = (url, opts) => {
  const u = String(url?.url ?? url);
  if (!u.startsWith(API)) return rawFetch(url, opts);
  const turn = fyUseQ.then(() => countFyCall(u.includes("/validate-authcode")));
  fyUseQ = turn.catch(() => {});
  return turn.then(() => rawFetch(url, opts));
};
async function countFyCall(isLogin) {
  const date = istParts().date;
  const v = await get(["fyUse", "fyMax"]);
  if (!fyUse) fyUse = v.fyUse || { date, n: 0 };
  if (fyUse.date !== date) fyUse = { date, n: 0 };
  const max = Math.round(+v.fyMax) > 0 ? Math.round(+v.fyMax) : FY_MAX_DEF;
  if (!isLogin && fyUse.n >= max) throw new Error(`Fyers daily limit reached (${max} calls). OI updates start again tomorrow, or raise the limit in Settings.`);
  fyUse = { date, n: fyUse.n + 1 };
  await set({ fyUse });
}

const SYMBOLS = {
  NIFTY: "NSE:NIFTY50-INDEX",
  BANKNIFTY: "NSE:NIFTYBANK-INDEX",
  SENSEX: "BSE:SENSEX-INDEX",
};

const TREND_STRIKES = 7; // Trending OI window: 7 below + ATM + 7 above = 15 strikes
const PAIN_STRIKES = 20; // max pain: ATM ± 20, from the same call

const DEFAULTS = {
  enabled: true,
  appId: "",
  secret: "",
  kiteKey: "", // Kite Connect API key and secret (for AVG)
  kiteSecret: "",
  underlying: "NIFTY",
  autoDetect: true,
  strikeCount: 5,
  intervalSec: 30,
  fyMax: 800, // Fyers REST calls a day the extension may use (the bot shares the account)
  expiryTs: "", // "" = nearest expiry
  opacity: 96, // %
  deltaMode: "3", // minutes as string, or "prev" (full day: vs previous close)
  mktOpen: "09:15", // market hours, India time (Settings → Market data)
  mktClose: "15:30",
};

// ---------- helpers ----------
const get = (keys) => chrome.storage.local.get(keys);
const set = (obj) => chrome.storage.local.set(obj);

async function settings() {
  const s = await get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...s };
}

function istParts(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false,
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    mins: (+p.hour % 24) * 60 + +p.minute,
    weekday: p.weekday,
  };
}

// Market holiday: found from the OI data already fetched (spot and total OI frozen for 10 min after 9:20), no extra call.
let holidayDate = "";
const loadHoliday = () => get("holiday").then((v) => { holidayDate = v.holiday?.date || ""; });
// Market hours (India time, Mon–Fri) from Settings → Market data: 9:15 am–3:30 pm unless changed there.
// Only when the extension fetches and listens; candle times still start at the exchange's 9:15.
const MKT_DEF = { o: 9 * 60 + 15, c: 15 * 60 + 30 };
let mkt = { ...MKT_DEF };
const timeMins = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
function setMkt(o, c) {
  const a = timeMins(o), b = timeMins(c);
  mkt = a != null && b != null && a < b ? { o: a, c: b } : { ...MKT_DEF };
}
const loadMkt = () => get(["mktOpen", "mktClose"]).then((v) => setMkt(v.mktOpen ?? "09:15", v.mktClose ?? "15:30"));
function marketOpen() {
  const { mins, weekday, date } = istParts();
  if (weekday === "Sat" || weekday === "Sun" || holidayDate === date) return false;
  return mins >= mkt.o - 5 && mins <= mkt.c + 5; // small buffer around the market hours
}

// Trending OI is recorded in the market hours only, not the buffer around them
function trendHours() {
  const { mins } = istParts();
  return marketOpen() && mins >= mkt.o && mins <= mkt.c;
}

// Auto logout: 15:36 IST on weekdays, and at midnight for a login made after that (or at the weekend).
const closeMins = () => mkt.c + 6; // auto logout: 6 minutes after the close (3:36 pm by default)
async function checkSession() {
  const { token, tokenDate, tokenAt, kiteToken, kiteDate } = await get(["token", "tokenDate", "tokenAt", "kiteToken", "kiteDate"]);
  const now = istParts();
  if (kiteToken && kiteDate !== now.date) await kiteForget(); // Kite's token stops working the next morning
  if (!token) return;
  const loginMins = tokenAt ? istParts(new Date(tokenAt)).mins : 0;
  const weekend = now.weekday === "Sat" || now.weekday === "Sun";
  if (tokenDate !== now.date || (!weekend && now.mins >= closeMins() && loginMins < closeMins())) await logout();
}
function scheduleSessionCheck() {
  const day = 864e5, ist = 5.5 * 36e5, now = Date.now();
  const midnight = Math.floor((now + ist) / day) * day - ist; // today 00:00 IST
  const when = [midnight + closeMins() * 60000 + 2000, midnight + day + 2000].find((t) => t > now);
  chrome.alarms.create("session", { when });
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function tokenValid() {
  const { token, tokenDate } = await get(["token", "tokenDate"]);
  return !!token && tokenDate === istParts().date;
}

async function setStatus(status, extra = {}) {
  await set({ status: { status, at: Date.now(), ...extra } });
}

// ---------- login (official Fyers OAuth page) ----------
async function login() {
  const s = await settings();
  if (!s.appId || !s.secret) throw new Error("Set your Fyers App ID and Secret in Settings first (toolbar icon).");
  const redirect = chrome.identity.getRedirectURL();
  const state = crypto.randomUUID();
  const url =
    `${API}/api/v3/generate-authcode?client_id=${encodeURIComponent(s.appId)}` +
    `&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&state=${state}`;

  const result = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
  const u = new URL(result);
  if (u.searchParams.get("state") !== state) throw new Error("Login state mismatch.");
  const code = u.searchParams.get("auth_code");
  if (!code) throw new Error("No auth code returned: " + (u.searchParams.get("message") || result));

  const appIdHash = await sha256Hex(`${s.appId}:${s.secret}`);
  const r = await fetch(`${API}/api/v3/validate-authcode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "authorization_code", appIdHash, code }),
  });
  const j = await r.json();
  if (j.s !== "ok" || !j.access_token) throw new Error("Token exchange failed: " + (j.message || r.status));

  await set({ token: j.access_token, tokenDate: istParts().date, tokenAt: Date.now() });
  await setStatus("logged_in");
  await refresh(true);
}

async function logout() {
  await chrome.storage.local.remove(["token", "tokenDate", "tokenAt", "snapshot", "history", "trendOi", "levels", "levelsTry"]);
  await setStatus("logged_out");
  // Clear Fyers' login cookies too; otherwise the next "Login" silently re-uses the old session.
  try {
    await chrome.browsingData.remove(
      { origins: ["https://api-t1.fyers.in", "https://login.fyers.in", "https://fyers.in", "https://myapi.fyers.in"] },
      { cookies: true, localStorage: true }
    );
  } catch (_) { /* not critical */ }
}

// ---------- Kite Connect (your own app at developers.kite.trade): login, then read positions / holdings / orders ----------
// Read-only: nothing here places, changes or cancels an order.
// silent: tried by itself when you click AVG to open it; works only if Kite lets it through without asking (e.g. you're already
// logged in on Kite's website), else it quietly gives up and the Kite login button stays
let kiteSilentAt = 0, kiteBusy = null;
async function kiteSilentLogin() {
  const s = await settings();
  if (!s.kiteKey || !s.kiteSecret) return false;
  const { kiteToken, kiteDate, kiteOutDate } = await get(["kiteToken", "kiteDate", "kiteOutDate"]);
  const today = istParts().date;
  if (kiteToken && kiteDate === today) return true;
  if (kiteOutDate === today || kiteBusy || Date.now() - kiteSilentAt < 10 * 60e3) return false; // you logged out today / tried just now
  kiteSilentAt = Date.now();
  kiteBusy = kiteLogin(false).finally(() => { kiteBusy = null; });
  try { await kiteBusy; return true; } catch (e) { return false; }
}
async function kiteLogin(interactive = true) {
  if (interactive && kiteBusy) { // a silent try is running: wait for it; if it worked, no window needed
    await kiteBusy.catch(() => {});
    const { kiteToken, kiteDate } = await get(["kiteToken", "kiteDate"]);
    if (kiteToken && kiteDate === istParts().date) return;
  }
  const s = await settings();
  if (!s.kiteKey || !s.kiteSecret) throw new Error("Set your Kite API key and secret in Settings first (toolbar icon).");
  const state = crypto.randomUUID();
  const url = `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(s.kiteKey)}` +
    `&redirect_params=${encodeURIComponent("state=" + state)}`;
  const result = await chrome.identity.launchWebAuthFlow(interactive ? { url, interactive: true }
    : { url, interactive: false, abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 10000 });
  const u = new URL(result);
  if (u.searchParams.get("state") !== state) throw new Error("Kite login state mismatch.");
  const rt = u.searchParams.get("request_token");
  if (u.searchParams.get("status") !== "success" || !rt) throw new Error("Kite login failed.");
  const r = await fetch(`${KITE}/session/token`, {
    method: "POST",
    headers: { "X-Kite-Version": "3", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ api_key: s.kiteKey, request_token: rt, checksum: await sha256Hex(s.kiteKey + rt + s.kiteSecret) }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.status !== "success" || !j.data?.access_token) throw new Error("Kite login failed: " + (j.message || `HTTP ${r.status}`));
  await set({ kiteToken: j.data.access_token, kiteDate: istParts().date });
  await chrome.storage.local.remove("kiteOutDate");
}
const kiteForget = () => (riskAsk = null, chrome.storage.local.remove(["kiteToken", "kiteDate", "kiteLots"]));
async function kiteLogout() {
  const { kiteKey } = await settings();
  const { kiteToken } = await get("kiteToken");
  await kiteForget();
  await set({ kiteOutDate: istParts().date }); // no silent login again today after you log out
  if (kiteKey && kiteToken) { // end the session at Kite too; Kite's own website login is not touched
    const q = new URLSearchParams({ api_key: kiteKey, access_token: kiteToken });
    await fetch(`${KITE}/session/token?${q}`, { method: "DELETE", headers: { "X-Kite-Version": "3" } }).catch(() => {});
  }
}
// Kite answers errors as JSON; only a TokenException means the login is gone (a 403 can also be "not in your plan")
async function kiteFetch(path) {
  const { kiteKey } = await settings();
  const { kiteToken, kiteDate } = await get(["kiteToken", "kiteDate"]);
  const auth = () => Object.assign(new Error("Kite login needed"), { auth: true });
  if (!kiteToken || kiteDate !== istParts().date) throw auth();
  const r = await fetch(KITE + path, { cache: "no-store", headers: { "X-Kite-Version": "3", Authorization: `token ${kiteKey}:${kiteToken}` } });
  if (r.ok && !/json/i.test(r.headers.get("content-type") || "")) return { text: await r.text() }; // CSV (instrument list)
  const j = await r.json().catch(() => ({}));
  if (j.error_type === "TokenException") { await kiteForget(); throw auth(); }
  if (j.status !== "success") throw new Error(j.message || `HTTP ${r.status}`);
  return { data: j.data };
}
const kiteGet = async (path) => (await kiteFetch(path)).data;

// Lot size of an F&O instrument, from Kite's instrument list (a large file, so: fetched only for an instrument not seen
// today, and every contract of that underlying is kept for the day, so other strikes need no new download)
function csvRow(line) { // one CSV line → fields ("quoted, with commas" allowed)
  const out = [];
  let f = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { f += c; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(f); f = ""; }
    else f += c;
  }
  out.push(f);
  return out;
}
const lotLoads = {};
async function kiteLot({ token, exch }) {
  const ex = /^(NFO|BFO|MCX|CDS|BCD)\b/.exec(String(exch || ""))?.[1];
  if (!Number.isInteger(token)) throw new Error("No instrument");
  if (!ex) return 1; // shares: lot of 1
  const today = istParts().date;
  const cached = async () => { const { kiteLots } = await get("kiteLots"); return kiteLots?.date === today ? kiteLots.map : {}; };
  const have = await cached();
  if (have[token]) return have[token];
  lotLoads[ex] ||= kiteFetch(`/instruments/${ex}`).finally(() => delete lotLoads[ex]);
  const { text } = await lotLoads[ex];
  if (typeof text !== "string") throw new Error("Kite instrument list not readable");
  const lines = text.split(/\r?\n/), head = csvRow(lines[0]);
  const [iTok, iName, iLot] = ["instrument_token", "name", "lot_size"].map((c) => head.indexOf(c));
  if (iTok < 0 || iName < 0 || iLot < 0) throw new Error("Kite instrument list not readable");
  const at = text.indexOf("\n" + token + ",");
  if (at < 0) throw new Error("Instrument not in Kite's list");
  const end = text.indexOf("\n", at + 1);
  const name = csvRow(text.slice(at + 1, end < 0 ? text.length : end).replace(/\r$/, ""))[iName];
  const map = await cached(); // again: another load may have added to it meanwhile
  // Also note the index lots (NIFTY / BANKNIFTY / SENSEX, nearest expiry) from the same list, so paper trade's
  // fallback follows NSE / BSE lot changes. No extra download.
  const iExp = head.indexOf("expiry"), idx = {};
  for (const line of lines) {
    const ix = /^\d+,\d+,"?(NIFTY|BANKNIFTY|SENSEX)\d/.exec(line)?.[1];
    if (!ix && !line.includes(name)) continue;
    const f = csvRow(line);
    if (f[iName] === name && +f[iLot] > 0) map[+f[iTok]] = +f[iLot];
    const e = f[iExp] || "";
    if (ix && f[iName] === ix && +f[iLot] > 0 && e >= today && (!idx[ix] || e < idx[ix].e)) idx[ix] = { e, lot: +f[iLot] };
  }
  const { idxLots = {} } = await get("idxLots");
  for (const [k, v] of Object.entries(idx)) idxLots[k] = v.lot;
  await set({ kiteLots: { date: today, map }, idxLots });
  return map[token] || 1;
}
// Only what the AVG window needs: entries for one instrument
async function kiteAvg(token) {
  if (!Number.isInteger(token)) throw new Error("No instrument");
  const [pos, hld, ord] = await Promise.allSettled([kiteGet("/portfolio/positions"), kiteGet("/portfolio/holdings"), kiteGet("/orders")]);
  const all = [pos, hld, ord];
  const authErr = all.find((x) => x.status === "rejected" && x.reason?.auth);
  if (authErr) throw authErr.reason;
  if (all.every((x) => x.status === "rejected")) throw all[0].reason;
  const mine = (x, list) => (x.status === "fulfilled" ? (list(x.value) || []).filter((e) => e.instrument_token === token) : null);
  return { pos: mine(pos, (d) => d.net), hld: mine(hld, (d) => d), ord: mine(ord, (d) => d) };
}

// AVG window's money line: available cash and used margin of the equity segment (read-only, like the Funds page)
async function kiteMargin() {
  const d = (await kiteGet("/user/margins/equity")) || {};
  const n = (v) => (Number.isFinite(+v) ? +v : null);
  return { cash: n(d.available?.live_balance), used: n(d.utilised?.debits) };
}

// Loss warnings: today's positions, only the numbers they need. Several Kite tabs share one answer (4 s), so more tabs
// make no more calls. day = profit / loss of the day in rupees, worked out as Kite does (m2m, at the last price).
let riskAt = 0, riskAsk = null;
function kiteRisk() {
  if (riskAsk && Date.now() - riskAt < 4000) return riskAsk;
  riskAt = Date.now();
  const ask = kiteGet("/portfolio/positions").then((d) => (d?.net || []).map((p) => {
    const lp = +p.last_price || 0, mult = +p.multiplier || 1, qty = +p.quantity || 0;
    const calc = +p.sell_m2m - +p.buy_m2m + qty * lp * mult;
    return { id: `${p.instrument_token}|${p.product}`, sym: String(p.tradingsymbol || ""), qty, avg: +p.average_price || 0, lp, mult,
      day: Number.isFinite(calc) && (lp > 0 || !qty) ? calc : +p.m2m || 0 };
  }));
  riskAsk = ask;
  ask.catch(() => { if (riskAsk === ask) riskAsk = null; }); // failed: the next ask tries again
  return ask;
}

// ---------- data ----------

async function fetchChain() {
  const s = await settings();
  const { token } = await get("token");
  const symbol = SYMBOLS[s.underlying] || SYMBOLS.NIFTY;
  const range = Math.min(Math.max(+s.strikeCount || 10, 1), 50); // panel: ATM ± range
  const q = new URLSearchParams({
    symbol,
    strikecount: String(Math.max(range, TREND_STRIKES, PAIN_STRIKES)), // one call covers the panel, Trending OI and max pain
    timestamp: s.expiryTs || "",
    greeks: "1", // delta comes with the same call
  });
  const r = await fetch(`${API}/data/options-chain-v3?${q}`, {
    headers: { Authorization: `${s.appId}:${token}` },
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || [-8, -15, -16, -17].includes(j.code)) {
    await chrome.storage.local.remove(["token", "tokenDate"]);
    throw Object.assign(new Error("Session expired. Please log in again."), { auth: true });
  }
  if (j.s !== "ok" || !j.data) throw new Error(j.message || `HTTP ${r.status}`);

  const d = j.data;
  const rows = {};
  let spot = null;
  for (const o of d.optionsChain || []) {
    if (!o.option_type) { spot = o.ltp; continue; } // underlying row
    const k = o.strike_price;
    rows[k] ||= { strike: k };
    rows[k][o.option_type === "CE" ? "ce" : "pe"] = {
      oi: o.oi || 0, ch: o.oich || 0, ltp: o.ltp, symbol: o.symbol, fyToken: String(o.fyToken || o.fytoken || ""),
      bid: o.bid || 0, ask: o.ask || 0, vol: o.volume || 0, delta: o.greeks?.delta ?? null,
    };
  }
  // Strikes sorted low → high; ATM = the strike nearest the spot. The panel keeps its own range, Trending OI uses ATM ± 7.
  const all = Object.values(rows).sort((a, b) => a.strike - b.strike);
  let atm = 0;
  if (spot != null) all.forEach((r, i) => { if (Math.abs(r.strike - spot) < Math.abs(all[atm].strike - spot)) atm = i; });
  else atm = Math.floor(all.length / 2);
  const near = (n) => all.slice(Math.max(0, atm - n), atm + n + 1);
  // Max pain: the strike where option buyers together would lose the most (writers pay the least) if expiry closed there
  let maxPain = null, least = Infinity;
  for (const k of all) {
    let pay = 0;
    for (const r of all) pay += (r.ce?.oi || 0) * Math.max(0, k.strike - r.strike) + (r.pe?.oi || 0) * Math.max(0, r.strike - k.strike);
    if (pay < least) { least = pay; maxPain = k.strike; }
  }
  const panel = new Set(near(range));
  for (const r of all) if (!panel.has(r)) delete rows[r.strike];
  const trendRows = near(TREND_STRIKES);

  const expiries = (d.expiryData || []).slice(0, 3).map((e) => ({ label: e.date, ts: String(e.expiry) }));
  const expiryLabel =
    expiries.find((e) => e.ts === s.expiryTs)?.label || expiries[0]?.label || "";

  // History: one OI point per fetch for today's underlying+expiry, used for "Last N mins" change.
  const key = `${istParts().date}|${s.underlying}|${expiryLabel}`;
  const { history } = await get("history");
  const h = history && history.key === key ? history : { key, points: [] };
  await checkHoliday(spot, d.callOi || 0, d.putOi || 0);
  const point = { at: Date.now(), oi: {}, t: [d.callOi || 0, d.putOi || 0], v: d.indiavixData?.ltp ?? null }; // t = chain totals, for PCR change; v = India VIX
  for (const r of Object.values(rows)) point.oi[r.strike] = [r.ce?.oi || 0, r.pe?.oi || 0];
  // Market hours only: a fetch after the close (login, index change, refresh button) must not add a point, or it
  // would push the session's last hour out and "Last N mins" would only say "waiting for the next update".
  if (marketOpen()) {
    h.points.push(point);
    // Keep the first point + the last hour or so (longest timed change window), max 400 points
    const cutoff = point.at - 65 * 60000;
    h.points = [h.points[0], ...h.points.slice(1).filter((p) => p.at >= cutoff)];
    if (h.points.length > 400) h.points.splice(1, h.points.length - 400);
    await set({ history: h });
  }

  // Trending OI: total Call / Put OI change vs the previous day's close over 15 strikes (ATM ± 7), plus total
  // Call / Put OI for PCR; one point per fetch in market hours, kept for the whole day. Same Fyers call, nothing extra.
  if (trendHours()) {
    // Kept per index + expiry for the day, so switching index and back doesn't lose the morning
    const { trendOi } = await get("trendOi");
    const day = istParts().date;
    const tr = trendOi?.date === day && trendOi.byKey ? trendOi : { date: day, byKey: {} };
    const pts = (tr.byKey[key] ||= []);
    let c = 0, p = 0, co = 0, po = 0;
    for (const r of trendRows) { c += r.ce?.ch || 0; p += r.pe?.ch || 0; co += r.ce?.oi || 0; po += r.pe?.oi || 0; }
    pts.push({ at: point.at, c, p, co, po, s: spot });
    if (pts.length > 1500) pts.splice(0, pts.length - 1500); // a day of 15 s fetches
    await set({ trendOi: tr });
  }

  return {
    underlying: s.underlying,
    spot,
    expiries,
    expiryLabel,
    callOi: d.callOi,
    putOi: d.putOi,
    vix: d.indiavixData?.ltp ?? null,
    maxPain,
    rows: Object.values(rows).sort((a, b) => b.strike - a.strike),
    historyKey: key,
    at: point.at,
  };
}

async function checkHoliday(spot, co, po) {
  const { date, mins } = istParts();
  const { holiday, still } = await get(["holiday", "still"]);
  if (holiday?.date === date) { // a manual refresh shows the price moving: not a holiday after all
    if (spot != null && spot !== holiday.spot) { await chrome.storage.local.remove("holiday"); holidayDate = ""; }
    return;
  }
  if (!marketOpen() || mins < mkt.o + 5 || spot == null) return;
  const same = still?.date === date && still.spot === spot && still.co === co && still.po === po;
  if (!same) return set({ still: { date, spot, co, po, since: Date.now() } });
  if (Date.now() - still.since < 10 * 60000) return;
  holidayDate = date;
  await set({ holiday: { date, spot } });
  const { trendOi } = await get("trendOi");
  if (trendOi?.date === date) await chrome.storage.local.remove("trendOi"); // flat holiday points, not real
}

// ---------- candles (Fyers history API) ----------
async function fetchCandles(s, res, days) {
  const { token } = await get("token");
  const from = istParts(new Date(Date.now() - days * 864e5)).date;
  const q = new URLSearchParams({
    symbol: SYMBOLS[s.underlying] || SYMBOLS.NIFTY, resolution: res, date_format: "1",
    range_from: from, range_to: istParts().date, cont_flag: "1",
  });
  const r = await fetch(`${API}/data/history?${q}`, { headers: { Authorization: `${s.appId}:${token}` } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || [-8, -15, -16, -17].includes(j.code)) {
    await chrome.storage.local.remove(["token", "tokenDate"]);
    throw Object.assign(new Error("Session expired. Please log in again."), { auth: true });
  }
  if (j.s !== "ok" || !j.candles?.length) throw new Error(j.message || `No candles (HTTP ${r.status})`);
  return j.candles;
}

// ---------- price levels for the chart: previous session's high/low, and today's first 15 minutes' high/low ----------
const OR_READY = 9 * 60 + 31; // the 9:15–9:30 candle is final by then
function computeLevels(candles, now = istParts()) { // candles = 15-min
  const list = candles.map((c) => ({ ...istParts(new Date(c[0] * 1000)), h: c[2], l: c[3] }));
  const prevDate = list.filter((c) => c.date < now.date).at(-1)?.date;
  const prev = list.filter((c) => c.date === prevDate);
  // Finished candles of the latest session, [end time, close]: they tell the futures − index gap for the VWAP line when
  // it wasn't measured live (the official closing price can be far from the last traded one, so that can't be used)
  const lastDate = list.at(-1)?.date, sec = Date.now() / 1000;
  const closes = candles.filter((c, i) => list[i].date === lastDate && c[0] + 900 <= sec).slice(-4).map((c) => [c[0] + 900, c[4]]);
  const or = now.mins >= OR_READY ? list.find((c) => c.date === now.date && c.mins === 9 * 60 + 15) : null;
  return {
    date: now.date, prevDate: prevDate || "",
    pdh: prev.length ? Math.max(...prev.map((c) => c.h)) : null,
    pdl: prev.length ? Math.min(...prev.map((c) => c.l)) : null,
    orh: or ? or.h : null, orl: or ? or.l : null, closes,
  };
}
// Normally two Fyers calls a day per index: one before 9:31 (previous day) and one after it (first 15 minutes).
async function levelsDue() {
  const s = await settings();
  const now = istParts();
  const { levels, levelsTry } = await get(["levels", "levelsTry"]);
  const key = `${s.underlying}|${now.date}`;
  const have = levels && levels.underlying === s.underlying && levels.date === now.date && levels.closes; // no closes: saved by a version before 3.23
  const since = levelsTry?.key === key ? Date.now() - levelsTry.at : Infinity;
  if (since < 60000) return false;
  if (!have) return true;
  if (levels.orh != null || now.mins < OR_READY || !marketOpen()) return false;
  // First 15 minutes still missing: retry every minute at first, then every 15 min (e.g. a market holiday)
  return levelsTry?.mins < OR_READY || now.mins <= 9 * 60 + 45 || since >= 15 * 60000;
}
let levelsBusy = false;
async function updateLevels() {
  if (levelsBusy) return;
  levelsBusy = true;
  try {
    if (!(await tokenValid()) || !(await levelsDue())) return;
    const s = await settings(), now = istParts();
    await set({ levelsTry: { at: Date.now(), mins: now.mins, key: `${s.underlying}|${now.date}` } });
    const lv = computeLevels(await fetchCandles(s, "15", 12)); // 12 days covers long holidays
    if (!(await tokenValid())) return; // logged out meanwhile
    await set({ levels: { underlying: s.underlying, ...lv } });
  } catch (e) {
    if (e.auth) await setStatus("need_login");
  } finally { levelsBusy = false; }
}

let busy = false, lastFetch = 0, again = false;
async function refresh(force = false) {
  if (busy) { if (force) again = true; return; } // e.g. index switched mid-fetch: run once more right after (the next tick then skips, so no extra call)
  if (!force && Date.now() - lastFetch < 20000) return; // several Kite tabs open → don't spam the API
  busy = true;
  try {
    const s = await settings();
    if (!s.enabled && !force) return;
    if (!(await tokenValid())) { await setStatus("need_login"); return; }
    if (!marketOpen() && !force) { await setStatus("market_closed"); return; }
    lastFetch = Date.now();
    const snapshot = await fetchChain();
    if (!(await tokenValid())) return; // logged out meanwhile
    await set({ snapshot });
    await setStatus("ok");
  } catch (e) {
    await setStatus(e.auth ? "need_login" : "error", { message: String(e.message || e) });
  } finally {
    busy = false;
    if (again) { again = false; refresh(true); }
  }
}

// ---------- events ----------
// Runs each time the worker wakes; messages wait for it, so an old token is never used.
const sessionReady = loadMkt().then(() => Promise.all([checkSession(), loadHoliday()])).catch(() => {});
sessionReady.then(scheduleSessionCheck);
// Trending OI keeps filling with no Kite tab open: once a minute in market hours, while logged in, the background
// fetches the chain itself, unless a fetch already happened in the last 55 s (an open Kite tab asks every 30 s+),
// so an open tab adds no extra calls. Only the index selected last is recorded.
chrome.alarms.get("trend").then((a) => { if (!a) chrome.alarms.create("trend", { periodInMinutes: 1 }); });
async function trendTick() {
  if (!trendHours() || !(await tokenValid()) || !(await settings()).enabled) return;
  const { snapshot } = await get("snapshot");
  if (snapshot?.at && Date.now() - snapshot.at < 55000) return;
  await refresh(false);
}
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "trend") return sessionReady.then(trendTick).catch(() => {}); // old login cleared first
  if (a.name !== "session") return;
  await checkSession();
  scheduleSessionCheck();
});
chrome.runtime.onStartup.addListener(() => {}); // wakes the worker when Chrome starts
// Optional my-config.json in the extension folder: fills settings that are still blank, so removing and
// adding the extension again doesn't need the App ID and Secret typed in. Never include it in a shared zip.
async function fileConfig(s) {
  let text;
  try { text = await (await fetch(chrome.runtime.getURL("my-config.json"))).text(); } catch (e) { return; } // no file
  try {
    const c = JSON.parse(text);
    for (const k of Object.keys(DEFAULTS)) {
      const v = typeof c[k] === "string" ? c[k].trim() : c[k];
      if (typeof v === typeof DEFAULTS[k] && v !== "" && (s[k] == null || s[k] === "")) s[k] = v;
    }
  } catch (e) { await setStatus("error", { message: "my-config.json has a typing mistake; settings not loaded from it." }); }
}
chrome.runtime.onInstalled.addListener(async (d) => {
  const s = await get(Object.keys(DEFAULTS));
  await fileConfig(s);
  const old = d.reason === "update" ? String(d.previousVersion) : "";
  if (old.startsWith("2.0") && s.strikeCount === 10) s.strikeCount = 5; // 2.1: default range ±10 → ±5
  if ((old.startsWith("2.0") || old.startsWith("2.1")) && +s.intervalSec === 60) s.intervalSec = 30; // 2.2: refresh 60 s → 30 s
  // 2.9: choices no longer offered go back to a valid one
  if (s.underlying && !SYMBOLS[s.underlying]) s.underlying = "NIFTY";
  if (["120", "180", "open"].includes(String(s.deltaMode))) s.deltaMode = "prev";
  const [ma, mi] = old.split(".").map(Number);
  if (old && (ma < 3 || (ma === 3 && mi < 10)) && String(s.deltaMode) === "5") s.deltaMode = "3"; // 3.10: default 5 → 3 min
  // 3.31: Chart / Volume / VWAP / Gap buttons left the panel; all on by default, switched off only in Settings → Chart
  if (old && (ma < 3 || (ma === 3 && mi < 31))) await chrome.storage.local.remove(["chartOi", "chartVol", "chartVwap", "gapBoxIdx"]);
  await chrome.storage.local.remove("panelCompact"); // 3.31.1: the ±3 button is gone
  if (d.reason === "update") s.expiryTs = ""; // nearest
  await set({ ...DEFAULTS, ...s });
  // 3.0: Trend and Depth windows removed, AVG no longer reads Kite orders: drop what they saved
  await chrome.storage.local.remove(["trendRes", "trend", "trendError", "trendTry", "panelTR", "panelDP", "winPosTR", "winPosDP", "winSizeTR", "winSizeDP"]);
});

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.underlying || ch.expiryTs || ch.strikeCount) refresh(true);
  if (ch.mktOpen || ch.mktClose) loadMkt().then(scheduleSessionCheck).catch(() => {}); // new market hours in Settings
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    try {
      await sessionReady;
      // Kite (AVG): its own answers and errors, so the Fyers status in the panel isn't touched
      if (["kiteLogin", "kiteSilent", "kiteLogout", "kiteAvg", "kiteLot", "kiteMargin", "kiteRisk"].includes(msg.type)) {
        try {
          if (msg.type === "kiteSilent") return reply({ ok: await kiteSilentLogin() });
          if (msg.type === "kiteLogin") await kiteLogin();
          else if (msg.type === "kiteLogout") await kiteLogout();
          else if (msg.type === "kiteLot") return reply({ ok: true, lot: await kiteLot(msg.value || {}) });
          else if (msg.type === "kiteMargin") return reply({ ok: true, data: await kiteMargin() });
          else if (msg.type === "kiteRisk") return reply({ ok: true, data: await kiteRisk() });
          else return reply({ ok: true, data: await kiteAvg(msg.value) });
          return reply({ ok: true });
        } catch (e) {
          const m = String(e.message || e);
          return reply({ ok: false, auth: !!e.auth, cancelled: /did not approve/i.test(m), error: m });
        }
      }
      if (msg.type === "login") await login();
      else if (msg.type === "logout") await logout();
      else if (msg.type === "refresh") await refresh(true);
      else if (msg.type === "tick") await refresh(false);
      else if (msg.type === "levels") await updateLevels();
      else if (msg.type === "setUnderlying") {
        const s = await settings();
        if (s.autoDetect && SYMBOLS[msg.value] && msg.value !== s.underlying) {
          await set({ underlying: msg.value, expiryTs: "" });
        }
      } else if (msg.type === "redirectUrl") return reply({ ok: true, url: chrome.identity.getRedirectURL() });
      reply({ ok: true });
    } catch (e) {
      // Login window closed without logging in: not an error, just stay logged out
      if (msg.type === "login" && /did not approve/i.test(String(e.message || e))) return reply({ ok: false, cancelled: true, error: "Login cancelled" });
      await setStatus("error", { message: String(e.message || e) });
      reply({ ok: false, error: String(e.message || e) });
    }
  })();
  return true; // async reply
});

// The one Fyers live stream (WebSocket), shared by the two files below
importScripts("fystream.js");
// Live futures volume for the Kite index chart (Fyers history + live stream), in its own file
importScripts("volfeed.js");
// Gap alert: candles of the chart selected in Kite (Fyers history + live stream), in its own file
importScripts("gapfeed.js");
// Live index price and Signal's strike price for the Kite tab (live stream only), in its own file
importScripts("livefeed.js");
