const $ = (id) => document.getElementById(id);
const DEF = {
  appId: "", secret: "", kiteKey: "", kiteSecret: "",
  underlying: "NIFTY", strikeCount: 5, intervalSec: 30, fyMax: 800, autoDetect: true, enabled: true, opacity: 96,
  mktOpen: "09:15", mktClose: "15:30", // market hours, India time, Mon–Fri
  chartOi: true, chartVol: true, chartVwap: true, gapBoxIdx: true, // on the Kite index chart
  srAlert: true, orbAlert: true, scalpAlert: false, gapAlert: false, gapUnit: "pts", gapPts: 10, gapPct: 0.02,
  avgWarn: true, lossWarn: true, lossMax: 25000, // loss warnings (need the Kite Connect login)
  alertSound: "beep", alertSecs: 5,
};
const KEYS = Object.keys(DEF); // nothing is stored until Save is pressed
const NUM = { strikeCount: [1, 50, 1], fyMax: [10, 100000, 1], gapPts: [0.5, 1000, 0.01], gapPct: [0.001, 10, 0.001], lossMax: [500, 100000000, 1] }; // number boxes: smallest, largest, rounded to

for (const [id, name] of PalaniSound.list) $("alertSound").add(new Option(name, id));
for (const n of PalaniSound.LENGTHS) $("alertSecs").add(new Option(n + " sec", n));

const isBox = (k) => $(k).type === "checkbox";
const read = (k) => (isBox(k) ? $(k).checked : $(k).value);
function put(k, v) {
  v = v ?? DEF[k];
  if (k in NUM && !(+v > 0)) v = DEF[k];
  if (isBox(k)) $(k).checked = v;
  else $(k).value = v;
  shown(k);
}
function shown(k) { // what depends on a value
  if (k === "opacity") $("opv").textContent = $(k).value + "%";
  if (k === "gapAlert") $("gapRow").hidden = $("gapBoxRow").hidden = !$(k).checked; // gap boxes only exist with the gap alert on
  if (k === "lossWarn") $("lossRow").hidden = !$(k).checked;
  if (k === "gapUnit") { $("gapPts").hidden = $(k).value !== "pts"; $("gapPct").hidden = $(k).value !== "pct"; }
}

// ---------- unsaved changes ----------
let base = {}, loaded = false, timer;
const dirty = () => KEYS.some((k) => read(k) !== base[k]);
function note(text, cls = "") { clearTimeout(timer); $("saved").textContent = text; $("saved").className = cls; }
function check() {
  if (!loaded) return;
  const d = dirty();
  $("save").disabled = !d;
  note(d ? "Unsaved changes" : "");
}
for (const k of KEYS) $(k).addEventListener("input", () => { shown(k); check(); });
addEventListener("beforeunload", (e) => { if (loaded && dirty()) e.preventDefault(); });

// Values are put on the page only after the password is right.
async function load() {
  const v = await chrome.storage.local.get(KEYS);
  for (const k of KEYS) put(k, v[k]);
  for (const k of KEYS) base[k] = read(k);
  loaded = true;
  $("conn").open = !setUp();
  status();
}

// ---------- connections: folded to one status line once the keys are saved ----------
const has = (a, b) => !!base[a] + !!base[b]; // 0 = not set up, 1 = half filled, 2 = saved
const setUp = () => has("appId", "secret") === 2 && has("kiteKey", "kiteSecret") !== 1; // Kite Connect is optional
async function status() {
  const v = await chrome.storage.local.get(["token", "tokenDate", "kiteToken", "kiteDate"]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  for (const [id, n, on] of [["stF", has("appId", "secret"), v.token && v.tokenDate === today], ["stK", has("kiteKey", "kiteSecret"), v.kiteToken && v.kiteDate === today]]) {
    $(id).className = "st" + (n < 2 ? "" : on ? " on" : " off");
    $(id).lastElementChild.textContent = n < 2 ? "Not set up" : on ? "Connected" : "Not logged in";
  }
  $("kOutRow").hidden = !(v.kiteToken && v.kiteDate === today); // Kite logout lives here, not in the AVG window
}
// Ends the Kite Connect login now (it also ends by itself at midnight); no hidden auto-login again today
$("kOut").onclick = async () => {
  $("kOut").disabled = true;
  try { await chrome.runtime.sendMessage({ type: "kiteLogout" }); } catch (e) { /* background busy: status shows the truth */ }
  $("kOut").disabled = false;
  status();
};

$("save").onclick = async () => {
  if (!lock && !(await askNew(true))) return; // first Save: choose the password
  for (const k of SECRETS) $(k).value = $(k).value.trim();
  // Market hours: both times needed, opening before closing; otherwise nothing is saved
  const tm = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(t); return m ? +m[1] * 60 + +m[2] : null; };
  const mo = tm($("mktOpen").value), mc = tm($("mktClose").value);
  if (mo == null || mc == null || mo >= mc) return note("Market opens must be before market closes", "err");
  for (const [k, [lo, hi, step]] of Object.entries(NUM)) { // empty: back to the saved number
    const n = parseFloat($(k).value);
    $(k).value = isFinite(n) ? Math.min(hi, Math.max(lo, +(Math.round(n / step) * step).toFixed(3))) : base[k];
  }
  const vals = Object.fromEntries(KEYS.map((k) => [k, read(k)]));
  try {
    // Only what changed here, so a pick made in the panel meanwhile isn't undone.
    const changed = Object.fromEntries(KEYS.filter((k) => vals[k] !== base[k]).map((k) =>
      [k, typeof DEF[k] === "number" ? +vals[k] : vals[k]]));
    if (changed.underlying) changed.expiryTs = ""; // the old index's expiry doesn't fit the new one
    await chrome.storage.local.set(changed);
    base = vals;
    check();
    if (SECRETS.some((k) => k in changed) && setUp()) $("conn").open = false;
    status();
    if ((await pushSync()) && !dirty()) { note("Saved ✓", "ok"); timer = setTimeout(check, 2500); }
  } catch (e) { note("Could not save: " + (e.message || e), "err"); }
};

// Changed in the panel while this page is open: show it here too, unless it was edited here (Save decides).
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !loaded) return;
  for (const k of KEYS) {
    if (!ch[k]) continue;
    const untouched = read(k) === base[k];
    const mine = read(k);
    put(k, ch[k].newValue);
    base[k] = read(k);
    if (!untouched) put(k, mine);
  }
  if (["token", "kiteToken", ...SECRETS].some((k) => k in ch)) status();
  if (dirty() || !$("saved").className) check();
  else $("save").disabled = true; // leaves "Saved ✓" showing
});

// ---------- password ----------
// Only a salted hash is stored. This hides the page; it doesn't encrypt the values, because login needs them without the password.
const LOCK = "settingsLock", ITER = 600000, MIN = 6;
let lock = null, mode = "", done = null; // done = resolves askNew()
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hash(pw, salt, iter) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: iter }, key, 256));
}
function setPage(open) {
  $("gate").hidden = open;
  document.querySelector("main").hidden = document.querySelector(".top").hidden = !open;
  $("chg").textContent = lock ? "Change" : "Set";
}
function gate(m, canCancel = false) {
  if (done) { done(false); done = null; }
  mode = m;
  const ask = m === "ask";
  $("gT").textContent = ask ? "Settings locked" : lock ? "Change password" : "Create a password";
  $("gP").textContent = ask ? "Enter your password to open Settings." : `It will be asked every time Settings is opened. At least ${MIN} characters.`;
  $("gGo").textContent = ask ? "Unlock" : "Save password";
  $("pw").autocomplete = ask ? "current-password" : "new-password";
  $("pw2").hidden = ask;
  $("gCancel").hidden = !canCancel;
  $("gForgot").hidden = !ask;
  $("gForgot").textContent = "Forgot password?";
  $("gForgot").className = "ln";
  $("pw").value = $("pw2").value = $("gErr").textContent = "";
  for (const [f, b] of [["secret", "eye"], ["kiteSecret", "eye2"]]) { $(f).type = "password"; $(b).textContent = "Show"; }
  setPage(false);
  $("pw").focus();
}
// Asks for a new password; true = saved, false = cancelled.
function askNew(canCancel) {
  gate("new", canCancel);
  return new Promise((r) => (done = r));
}
function finish(ok) {
  const d = done;
  done = null;
  $("pw").value = $("pw2").value = "";
  setPage(true);
  d?.(ok);
}
let checking = false;
document.querySelector("#gate form").onsubmit = async (e) => {
  e.preventDefault();
  if (checking) return;
  const pw = $("pw").value, m = mode;
  if (m === "new") {
    if (pw.length < MIN) return ($("gErr").textContent = `Use at least ${MIN} characters.`);
    if (pw !== $("pw2").value) return ($("gErr").textContent = "The two passwords don't match.");
  }
  checking = $("gGo").disabled = true;
  $("gErr").textContent = "";
  try {
    if (m === "ask") {
      if ((await hash(pw, lock.salt, lock.iter)) !== lock.hash) {
        $("pw").value = "";
        $("gErr").textContent = "Wrong password.";
        $("pw").focus();
      } else {
        encKey = await deriveKey(pw, lock);
        const had = await pullSync(); // settings saved on another computer, if newer
        if (!loaded) await load();
        finish(true);
        if (!had) await pushSync(); // nothing synced yet (first time after this update): send this computer's
      }
    } else {
      const salt = crypto.randomUUID();
      const l = { salt, iter: ITER, hash: await hash(pw, salt, ITER) };
      if (mode !== m) return; // locked meanwhile
      await chrome.storage.local.set({ [LOCK]: l });
      lock = l;
      encKey = await deriveKey(pw, l);
      if (!loaded) await load();
      finish(true);
      await pushSync(); // scrambled again with the new password
      if (document.hidden) gate("ask");
    }
  } catch (err) { $("gErr").textContent = "Something went wrong: " + (err.message || err); }
  finally { checking = $("gGo").disabled = false; }
};
$("gCancel").onclick = () => finish(false);
$("chg").onclick = async () => {
  if (await askNew(true)) { note("Password saved ✓", "ok"); timer = setTimeout(check, 2500); }
};
// Forgot: erase what the password protects. Second click confirms.
$("gForgot").onclick = async () => {
  if (!$("gForgot").classList.contains("warn")) {
    $("gForgot").textContent = "This logs you out and erases your Fyers App ID and Secret ID and your Kite API key and secret here, and removes the synced copy. Click again to continue.";
    $("gForgot").className = "ln warn";
    return;
  }
  try {
    await chrome.runtime.sendMessage({ type: "logout" });
    await chrome.runtime.sendMessage({ type: "kiteLogout" });
    await chrome.storage.local.remove(["appId", "secret", "kiteKey", "kiteSecret", LOCK, "syncAt"]);
    await chrome.storage.sync.remove(SYNC_KEYS);
    loaded = false; // no "unsaved changes" warning
    location.reload();
  } catch (err) { $("gErr").textContent = "Could not reset: " + (err.message || err); }
};
// Lock again when you leave the tab: the toolbar button returns to an open Settings tab instead of opening a new one.
// Typed but unsaved values stay.
document.addEventListener("visibilitychange", () => { if (document.hidden && lock && mode) gate("ask"); });

(async () => {
  const v = await chrome.storage.local.get([LOCK, "appId", "secret", "kiteKey", "kiteSecret", "syncAt"]);
  lock = v[LOCK] || null;
  // New computer, or the password was changed on another one: use the synced password
  const sy = await chrome.storage.sync.get([LOCK, "syncAt"]).catch(() => ({}));
  if (sy[LOCK]?.salt && (!lock || (sy.syncAt || 0) > (v.syncAt || 0))) {
    lock = sy[LOCK];
    await chrome.storage.local.set({ [LOCK]: lock });
  }
  if (lock) return gate("ask");
  if (v.appId || v.secret || v.kiteKey || v.kiteSecret) return void askNew(false); // saved before passwords existed: choose one now
  await load();
  mode = "open";
  setPage(true);
})();

// ---------- sync to your other computers (Chrome sync: same Google account, Chrome sync on) ----------
// Plain settings sync as they are. The Fyers App ID / Secret and Kite API key / secret are encrypted with your settings
// password (AES-GCM, key made from the password with PBKDF2), so Google only stores scrambled text. On another computer,
// opening Settings and typing the password once fills everything in. Login tokens never sync: each computer logs in itself.
const SECRETS = ["appId", "secret", "kiteKey", "kiteSecret"];
const PLAIN = KEYS.filter((k) => !SECRETS.includes(k));
const SYNC_KEYS = [LOCK, "syncSecrets", "syncSettings", "syncAt"];
let encKey = null; // only in this page's memory, while it is unlocked
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(pw, l) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(l.salt + "|sync"), iterations: l.iter },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function pushSync() {
  if (!encKey || !lock) return true; // no password yet: kept on this computer only
  try {
    const v = await chrome.storage.local.get(KEYS);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const secret = JSON.stringify(Object.fromEntries(SECRETS.map((k) => [k, v[k] ?? ""])));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, encKey, new TextEncoder().encode(secret));
    const at = Date.now();
    await chrome.storage.sync.set({ [LOCK]: lock, syncSecrets: { iv: b64(iv), data: b64(data) },
      syncSettings: Object.fromEntries(PLAIN.map((k) => [k, v[k] ?? DEF[k]])), syncAt: at });
    await chrome.storage.local.set({ syncAt: at });
    return true;
  } catch (e) { note("Saved here, but not synced: " + (e.message || e), "err"); return false; }
}
// true = sync holds settings (applied here if newer); false = nothing synced yet
async function pullSync() {
  try {
    const s = await chrome.storage.sync.get(SYNC_KEYS);
    const { syncAt = 0 } = await chrome.storage.local.get("syncAt");
    if (!encKey || !s.syncSecrets) return false;
    if (s[LOCK]?.salt !== lock?.salt || (s.syncAt || 0) <= syncAt) return true; // already up to date
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.syncSecrets.iv) }, encKey, unb64(s.syncSecrets.data));
    const sec = JSON.parse(new TextDecoder().decode(plain));
    const vals = {};
    for (const k of PLAIN) if (s.syncSettings && k in s.syncSettings && typeof s.syncSettings[k] === typeof DEF[k]) vals[k] = s.syncSettings[k];
    for (const k of SECRETS) if (typeof sec[k] === "string") vals[k] = sec[k];
    await chrome.storage.local.set({ ...vals, syncAt: s.syncAt });
    note("Settings synced from your other computer ✓", "ok");
    timer = setTimeout(() => note(""), 3000);
    return true;
  } catch (e) { note("Could not read synced settings: " + (e.message || e), "err"); return true; } // don't overwrite it
}

// ---------- alert sound: play / stop ----------
let playing = 0;
function playIcon() {
  const t = playing ? "Stop" : "Play";
  $("play").innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${playing ? "M5 5h14v14H5z" : "M7 4l13 8-13 8z"}"/></svg>`;
  $("play").setAttribute("aria-label", t + " alert sound");
}
function stopSound() { clearTimeout(playing); playing = 0; PalaniSound.stop(); playIcon(); }
$("play").onclick = () => {
  if (playing) return stopSound();
  const secs = PalaniSound.preview($("alertSound").value, +$("alertSecs").value);
  playing = setTimeout(stopSound, secs * 1000 + 200);
  playIcon();
};
for (const k of ["alertSound", "alertSecs"]) $(k).addEventListener("change", stopSound);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopSound(); });
playIcon();

// ---------- small helpers ----------
$("ver").textContent = "v" + chrome.runtime.getManifest().version;
chrome.runtime.sendMessage({ type: "redirectUrl" }).then(
  (r) => { $("redir").textContent = r?.url || "?"; },
  () => { $("redir").textContent = "?"; });
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("redir").textContent); $("copy").textContent = "Copied"; }
  catch (e) { $("copy").textContent = "Failed"; }
  setTimeout(() => ($("copy").textContent = "Copy"), 1500);
};
for (const [field, btn] of [["secret", "eye"], ["kiteSecret", "eye2"]]) {
  $(btn).onclick = () => {
    const show = $(field).type === "password";
    $(field).type = show ? "text" : "password";
    $(btn).textContent = show ? "Hide" : "Show";
  };
}
