// Background service worker: Fyers login, OI and trend fetches (asked for by the open Kite tab), OI snapshot storage.
const API = "https://api-t1.fyers.in";

const SYMBOLS = {
  NIFTY: "NSE:NIFTY50-INDEX",
  BANKNIFTY: "NSE:NIFTYBANK-INDEX",
  FINNIFTY: "NSE:FINNIFTY-INDEX",
  MIDCPNIFTY: "NSE:MIDCPNIFTY-INDEX",
  SENSEX: "BSE:SENSEX-INDEX",
};

const DEFAULTS = {
  enabled: true,
  appId: "",
  secret: "",
  underlying: "NIFTY",
  autoDetect: true,
  strikeCount: 5,
  intervalSec: 30,
  expiryTs: "", // "" = nearest expiry
  opacity: 96, // %
  deltaMode: "5", // minutes as string, or "open" / "prev"
  trendRes: "5", // candle minutes for the Trend view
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

function marketOpen() {
  const { mins, weekday } = istParts();
  if (weekday === "Sat" || weekday === "Sun") return false;
  return mins >= 9 * 60 + 10 && mins <= 15 * 60 + 35; // small buffer around 9:15–15:30
}

// Auto logout: 15:36 IST on weekdays, and at midnight for a login made after that (or at the weekend).
const CLOSE_MINS = 15 * 60 + 36;
async function checkSession() {
  const { token, tokenDate, tokenAt } = await get(["token", "tokenDate", "tokenAt"]);
  if (!token) return;
  const now = istParts();
  const loginMins = tokenAt ? istParts(new Date(tokenAt)).mins : 0;
  const weekend = now.weekday === "Sat" || now.weekday === "Sun";
  if (tokenDate !== now.date || (!weekend && now.mins >= CLOSE_MINS && loginMins < CLOSE_MINS)) await logout();
}
function scheduleSessionCheck() {
  const day = 864e5, ist = 5.5 * 36e5, now = Date.now();
  const midnight = Math.floor((now + ist) / day) * day - ist; // today 00:00 IST
  const when = [midnight + CLOSE_MINS * 60000 + 2000, midnight + day + 2000].find((t) => t > now);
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
  await chrome.storage.local.remove(["token", "tokenDate", "tokenAt", "snapshot", "history", "trend", "trendError", "trendTry", "levels", "levelsTry"]);
  await setStatus("logged_out");
  // Clear Fyers' login cookies too; otherwise the next "Login" silently re-uses the old session.
  try {
    await chrome.browsingData.remove(
      { origins: ["https://api-t1.fyers.in", "https://login.fyers.in", "https://fyers.in", "https://myapi.fyers.in"] },
      { cookies: true, localStorage: true }
    );
  } catch (_) { /* not critical */ }
}

// ---------- data ----------
const median = (a) => (a.length < 3 ? null : [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]);
// How often Fyers' OI really changes: time of the last change, and the gaps between changes (last 20).
// A gap counts only if we kept fetching all the way through it (no pause over 95 s, e.g. a hidden tab).
function noteOiChange(h, point) {
  const prev = h.points.at(-1);
  if (!prev) return;
  if (point.at - prev.at > 95000) h.paused = true;
  const changed = Object.keys(point.oi).some((k) => prev.oi[k] && (prev.oi[k][0] !== point.oi[k][0] || prev.oi[k][1] !== point.oi[k][1]));
  if (!changed) return;
  if (h.lastChg && !h.paused) h.gaps = [...(h.gaps || []), point.at - h.lastChg].slice(-20);
  h.lastChg = point.at;
  h.paused = false;
}

async function fetchChain() {
  const s = await settings();
  const { token } = await get("token");
  const symbol = SYMBOLS[s.underlying] || SYMBOLS.NIFTY;
  const q = new URLSearchParams({
    symbol,
    strikecount: String(Math.min(Math.max(+s.strikeCount || 10, 1), 50)),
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
  const expiries = (d.expiryData || []).map((e) => ({ label: e.date, ts: String(e.expiry) }));
  const expiryLabel =
    expiries.find((e) => e.ts === s.expiryTs)?.label || expiries[0]?.label || "";

  // History: one OI point per fetch for today's underlying+expiry, used for "Last N mins" change.
  const key = `${istParts().date}|${s.underlying}|${expiryLabel}`;
  const { history } = await get("history");
  const h = history && history.key === key ? history : { key, points: [] };
  const point = { at: Date.now(), oi: {}, t: [d.callOi || 0, d.putOi || 0], v: d.indiavixData?.ltp ?? null }; // t = chain totals, for PCR change; v = India VIX
  for (const r of Object.values(rows)) point.oi[r.strike] = [r.ce?.oi || 0, r.pe?.oi || 0];
  noteOiChange(h, point);
  h.points.push(point);
  // Keep the first point (for "since first fetch") + the last ~3 hrs (longest change window), max 400 points (3 hrs at 30 s)
  const cutoff = point.at - 185 * 60000;
  h.points = [h.points[0], ...h.points.slice(1).filter((p) => p.at >= cutoff)];
  if (h.points.length > 400) h.points.splice(1, h.points.length - 400);
  await set({ history: h });

  return {
    underlying: s.underlying,
    spot,
    expiries,
    expiryLabel,
    callOi: d.callOi,
    putOi: d.putOi,
    vix: d.indiavixData?.ltp ?? null,
    rows: Object.values(rows).sort((a, b) => b.strike - a.strike),
    historyKey: key,
    at: point.at,
    oiChangedAt: h.lastChg || null,
    oiGap: median(h.gaps || []),
  };
}

// ---------- trend (candles from Fyers history API) ----------
const TREND_DAYS = { "1": 4, "3": 6, "5": 8, "15": 15, "30": 25, "60": 45 };

function sma(a, n, i) { let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k]; return s / n; }
function ema(a, n) {
  const out = new Array(a.length).fill(null), k = 2 / (n + 1);
  if (a.length < n) return out;
  out[n - 1] = sma(a, n, n - 1);
  for (let i = n; i < a.length; i++) out[i] = a[i] * k + out[i - 1] * (1 - k);
  return out;
}
// Wilder smoothing; skips leading nulls
function rma(a, n) {
  const out = new Array(a.length).fill(null);
  let start = a.findIndex((x) => x != null);
  if (start < 0 || a.length - start < n) return out;
  let s = 0; for (let i = start; i < start + n; i++) s += a[i];
  out[start + n - 1] = s / n;
  for (let i = start + n; i < a.length; i++) out[i] = (out[i - 1] * (n - 1) + a[i]) / n;
  return out;
}

function computeTrend(candles) {
  const H = candles.map((c) => c[2]), L = candles.map((c) => c[3]), C = candles.map((c) => c[4]);
  const n = C.length, last = n - 1;
  if (n < 40) throw new Error("Not enough candles for trend yet");

  const tr = C.map((_, i) => i === 0 ? H[i] - L[i]
    : Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1])));

  // SuperTrend (10, 3)
  const atr10 = rma(tr, 10);
  let fu = null, fl = null, dir = 1, st = null;
  for (let i = 0; i < n; i++) {
    if (atr10[i] == null) continue;
    const mid = (H[i] + L[i]) / 2, ub = mid + 3 * atr10[i], lb = mid - 3 * atr10[i];
    if (fu == null) { fu = ub; fl = lb; }
    else {
      fu = (ub < fu || C[i - 1] > fu) ? ub : fu;
      fl = (lb > fl || C[i - 1] < fl) ? lb : fl;
    }
    dir = dir === 1 ? (C[i] < fl ? -1 : 1) : (C[i] > fu ? 1 : -1);
    st = dir === 1 ? fl : fu;
  }

  // EMA 9 / 21
  const e9 = ema(C, 9)[last], e21 = ema(C, 21)[last];

  // DMI / ADX (14)
  const pdm = [null], mdm = [null], tr1 = [null];
  for (let i = 1; i < n; i++) {
    const up = H[i] - H[i - 1], dn = L[i - 1] - L[i];
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
    tr1.push(tr[i]);
  }
  const sTr = rma(tr1, 14), sP = rma(pdm, 14), sM = rma(mdm, 14);
  const pdi = sP.map((v, i) => v == null || !sTr[i] ? null : (100 * v) / sTr[i]);
  const mdi = sM.map((v, i) => v == null || !sTr[i] ? null : (100 * v) / sTr[i]);
  const dx = pdi.map((p, i) => p == null || mdi[i] == null || p + mdi[i] === 0 ? null : (100 * Math.abs(p - mdi[i])) / (p + mdi[i]));
  const adx = rma(dx, 14)[last];

  // Day open = first candle of the last session in the data
  const lastDay = istParts(new Date(candles[last][0] * 1000)).date;
  const first = candles.find((c) => istParts(new Date(c[0] * 1000)).date === lastDay);
  const dayOpen = first[1];

  const r2 = (x) => Math.round(x * 100) / 100;
  const votes = [
    { label: "SuperTrend (10,3)", up: dir === 1, detail: `SuperTrend ${r2(st)} · price ${dir === 1 ? "above" : "below"}` },
    { label: "EMA 9 vs 21", up: e9 > e21, detail: `EMA9 ${r2(e9)} · EMA21 ${r2(e21)}` },
    { label: "+DI vs −DI", up: pdi[last] > mdi[last], detail: `+DI ${r2(pdi[last])} · −DI ${r2(mdi[last])}` },
    { label: "Price vs day open", up: C[last] > dayOpen, detail: `Open ${r2(dayOpen)} · now ${r2(C[last])}` },
  ];
  return {
    lastTs: candles[last][0] * 1000, close: C[last], adx: r2(adx ?? 0), votes,
    score: votes.reduce((s, v) => s + (v.up ? 1 : -1), 0),
  };
}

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

async function fetchTrend() {
  const s = await settings();
  const res = String(s.trendRes || "5");
  const candles = await fetchCandles(s, res, TREND_DAYS[res] || 8);
  return { underlying: s.underlying, res, at: Date.now(), ...computeTrend(candles) };
}

// ---------- price levels for the chart: previous session's high/low, and today's first 15 minutes' high/low ----------
const OR_READY = 9 * 60 + 31; // the 9:15–9:30 candle is final by then
function computeLevels(candles, now = istParts()) { // candles = 15-min
  const list = candles.map((c) => ({ ...istParts(new Date(c[0] * 1000)), h: c[2], l: c[3] }));
  const prevDate = list.filter((c) => c.date < now.date).at(-1)?.date;
  const prev = list.filter((c) => c.date === prevDate);
  const or = now.mins >= OR_READY ? list.find((c) => c.date === now.date && c.mins === 9 * 60 + 15) : null;
  return {
    date: now.date, prevDate: prevDate || "",
    pdh: prev.length ? Math.max(...prev.map((c) => c.h)) : null,
    pdl: prev.length ? Math.min(...prev.map((c) => c.l)) : null,
    orh: or ? or.h : null, orl: or ? or.l : null,
  };
}
// Normally two Fyers calls a day per index: one before 9:31 (previous day) and one after it (first 15 minutes).
async function levelsDue() {
  const s = await settings();
  const now = istParts();
  const { levels, levelsTry } = await get(["levels", "levelsTry"]);
  const key = `${s.underlying}|${now.date}`;
  const have = levels && levels.underlying === s.underlying && levels.date === now.date;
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

// Fyers is called for the trend only when the Trend view asks, and at most once per candle:
// a new call is made only after the next candle has closed (e.g. every 5 min on 5-min candles).
const CANDLE_ANCHOR = Date.UTC(2020, 0, 1, 3, 45); // 09:15 IST; every resolution divides a day
function nextCandleClose(t, res) {
  const step = (+res || 5) * 60000;
  return CANDLE_ANCHOR + Math.floor((t - CANDLE_ANCHOR) / step + 1) * step + 5000; // +5 s so the candle is final
}
// Last attempt is kept in storage: the service worker sleeps between ticks and would forget it.
async function trendDue() {
  const s = await settings();
  const res = String(s.trendRes || "5"), key = `${s.underlying}|${res}`;
  const { trend, trendError, trendTry } = await get(["trend", "trendError", "trendTry"]);
  const triedAt = trendTry?.key === key ? trendTry.at : 0; // index or candle size changed → fetch now
  if (Date.now() - triedAt < 60000) return false; // never more than once a minute
  if (!trend || trend.underlying !== s.underlying || trend.res !== res) return true; // nothing for this index/candle size yet
  if (trendError) return true; // last call failed → retry (the 1-minute gate above still applies)
  if (!marketOpen()) return false; // market closed → candles don't change
  return Date.now() >= nextCandleClose(trend.at, res);
}

let trendBusy = false;
async function updateTrend(force = false) {
  if (trendBusy) return;
  trendBusy = true; // set before any await so two calls can't both go to Fyers
  try {
    if (!(await tokenValid())) return;
    if (!force && !(await trendDue())) return;
    const s = await settings();
    await set({ trendTry: { at: Date.now(), key: `${s.underlying}|${String(s.trendRes || "5")}` } });
    const trend = await fetchTrend();
    if (!(await tokenValid())) return; // logged out meanwhile
    await set({ trend, trendError: "" });
  } catch (e) {
    if (e.auth) await setStatus("need_login");
    await set({ trendError: String(e.message || e) });
  } finally { trendBusy = false; }
}

let busy = false, lastFetch = 0;
async function refresh(force = false) {
  if (busy) return;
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
  }
}

// ---------- events ----------
// Runs each time the worker wakes; messages wait for it, so an old token is never used.
const sessionReady = checkSession().catch(() => {});
scheduleSessionCheck();
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "session") return;
  await checkSession();
  scheduleSessionCheck();
});
chrome.runtime.onStartup.addListener(() => {}); // wakes the worker when Chrome starts
// No background timer: the open Kite tab asks for data ("tick") only while the OI view is visible,
// so Fyers isn't called when nobody is looking.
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
  await set({ ...DEFAULTS, ...s });
});

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.underlying || ch.expiryTs || ch.strikeCount) refresh(true);
  if (ch.trendRes) updateTrend();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    try {
      await sessionReady;
      if (msg.type === "login") await login();
      else if (msg.type === "logout") await logout();
      else if (msg.type === "refresh") await refresh(true);
      else if (msg.type === "tick") await refresh(false);
      else if (msg.type === "trend") await updateTrend(msg.value === "force");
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
