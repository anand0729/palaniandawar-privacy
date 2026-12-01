// Background service worker: Fyers login, polling during market hours, OI snapshot storage.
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
  strikeCount: 10,
  intervalSec: 60,
  expiryTs: "", // "" = nearest expiry
  layout: "horizontal", // or "vertical"
  opacity: 96, // %
  deltaMode: "5", // minutes as string, or "open" / "prev"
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
  if (!s.appId || !s.secret) throw new Error("Set your Fyers App ID and Secret in Options first.");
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

  await set({ token: j.access_token, tokenDate: istParts().date });
  await setStatus("logged_in");
  await refresh(true);
}

async function logout() {
  await chrome.storage.local.remove(["token", "tokenDate", "snapshot", "history"]);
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
async function fetchChain() {
  const s = await settings();
  const { token } = await get("token");
  const symbol = SYMBOLS[s.underlying] || SYMBOLS.NIFTY;
  const q = new URLSearchParams({
    symbol,
    strikecount: String(Math.min(Math.max(+s.strikeCount || 10, 1), 50)),
    timestamp: s.expiryTs || "",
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
      oi: o.oi || 0, ch: o.oich || 0, ltp: o.ltp, symbol: o.symbol,
    };
  }
  const expiries = (d.expiryData || []).map((e) => ({ label: e.date, ts: String(e.expiry) }));
  const expiryLabel =
    expiries.find((e) => e.ts === s.expiryTs)?.label || expiries[0]?.label || "";

  // History: one OI point per fetch for today's underlying+expiry, used for "Last N mins" change.
  const key = `${istParts().date}|${s.underlying}|${expiryLabel}`;
  const { history } = await get("history");
  const h = history && history.key === key ? history : { key, points: [] };
  const point = { at: Date.now(), oi: {} };
  for (const r of Object.values(rows)) point.oi[r.strike] = [r.ce?.oi || 0, r.pe?.oi || 0];
  h.points.push(point);
  if (h.points.length > 420) h.points.splice(1, h.points.length - 420); // keep first point (open) + recent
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
  };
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
    await set({ snapshot });
    await setStatus("ok");
  } catch (e) {
    await setStatus(e.auth ? "need_login" : "error", { message: String(e.message || e) });
  } finally {
    busy = false;
  }
}

async function schedule() {
  const s = await settings();
  await chrome.alarms.clear("poll");
  // Alarms can't fire more often than once a minute; the open Kite tab drives faster refreshes.
  chrome.alarms.create("poll", { periodInMinutes: Math.max(1, Math.round((+s.intervalSec || 60) / 60)) });
}

// ---------- events ----------
chrome.runtime.onInstalled.addListener(async () => {
  const s = await get(Object.keys(DEFAULTS));
  await set({ ...DEFAULTS, ...s });
  await schedule();
});
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener((a) => a.name === "poll" && refresh());

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.intervalSec) schedule();
  if (ch.underlying || ch.expiryTs || ch.strikeCount) refresh(true);
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    try {
      if (msg.type === "login") await login();
      else if (msg.type === "logout") await logout();
      else if (msg.type === "refresh") await refresh(true);
      else if (msg.type === "tick") await refresh(false);
      else if (msg.type === "setUnderlying") {
        const s = await settings();
        if (s.autoDetect && SYMBOLS[msg.value] && msg.value !== s.underlying) {
          await set({ underlying: msg.value, expiryTs: "" });
        }
      } else if (msg.type === "redirectUrl") return reply({ ok: true, url: chrome.identity.getRedirectURL() });
      reply({ ok: true });
    } catch (e) {
      await setStatus("error", { message: String(e.message || e) });
      reply({ ok: false, error: String(e.message || e) });
    }
  })();
  return true; // async reply
});
