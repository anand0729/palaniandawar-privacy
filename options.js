const $ = (id) => document.getElementById(id);
const DEF = {
  appId: "", secret: "", kiteKey: "", kiteSecret: "", underlying: "NIFTY", strikeCount: 5, intervalSec: 30, autoDetect: true, alertSound: "beep", alertSecs: 5, // need Save
  enabled: true, opacity: 96, deltaMode: "5", // apply at once
};
const LIVE = ["enabled", "opacity", "deltaMode"];
const SAVED = Object.keys(DEF).filter((k) => !LIVE.includes(k));

for (const [id, name] of PalaniSound.list) $("alertSound").add(new Option(name, id));
for (const n of PalaniSound.LENGTHS) $("alertSecs").add(new Option(n + " sec", n));

const isBox = (k) => $(k).type === "checkbox";
const read = (k) => (isBox(k) ? $(k).checked : $(k).value);
function put(k, v) {
  v = v ?? DEF[k];
  if (isBox(k)) $(k).checked = v;
  else $(k).value = v;
  if (k === "opacity") $("opv").textContent = $(k).value + "%";
}

// ---------- unsaved changes ----------
let base = {}, loaded = false, timer;
const dirty = () => SAVED.some((k) => read(k) !== base[k]);
function note(text, cls = "") { clearTimeout(timer); $("saved").textContent = text; $("saved").className = cls; }
function check() {
  if (!loaded) return;
  const d = dirty();
  $("save").disabled = !d;
  note(d ? "Unsaved changes" : "");
}
for (const k of SAVED) $(k).addEventListener("input", check);
addEventListener("beforeunload", (e) => { if (loaded && dirty()) e.preventDefault(); });

// Values are put on the page only after the password is right.
async function load() {
  const v = await chrome.storage.local.get(Object.keys(DEF));
  for (const k of Object.keys(DEF)) put(k, v[k]);
  for (const k of SAVED) base[k] = read(k);
  loaded = true;
}

$("save").onclick = async () => {
  if (!lock && !(await askNew(true))) return; // first Save: choose the password
  for (const k of ["appId", "secret", "kiteKey", "kiteSecret"]) $(k).value = $(k).value.trim();
  $("strikeCount").value = Math.min(50, Math.max(1, parseInt($("strikeCount").value, 10) || 5));
  const vals = Object.fromEntries(SAVED.map((k) => [k, read(k)]));
  try {
    // Only what changed here, so a pick made in the panel meanwhile isn't undone.
    const changed = Object.fromEntries(SAVED.filter((k) => vals[k] !== base[k]).map((k) =>
      [k, ["strikeCount", "intervalSec", "alertSecs"].includes(k) ? +vals[k] : vals[k]]));
    if (changed.underlying) changed.expiryTs = ""; // the old index's expiry doesn't fit the new one
    await chrome.storage.local.set(changed);
    base = vals;
    check();
    if (!dirty()) { note("Saved ✓", "ok"); timer = setTimeout(() => note(""), 2500); }
  } catch (e) { note("Could not save: " + (e.message || e), "err"); }
};

// ---------- settings that apply at once ----------
for (const k of LIVE) {
  $(k).addEventListener("input", () => {
    if (k === "opacity") $("opv").textContent = $(k).value + "%";
    chrome.storage.local.set({ [k]: k === "opacity" ? +$(k).value : read(k) });
  });
}
// Changed in the panel while this page is open: show it here too, unless it is being edited here.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !loaded) return;
  for (const k of Object.keys(DEF)) {
    if (!ch[k] || (LIVE.includes(k) && document.activeElement === $(k))) continue;
    if (LIVE.includes(k)) { put(k, ch[k].newValue); continue; }
    const untouched = read(k) === base[k];
    const mine = read(k);
    put(k, ch[k].newValue);
    base[k] = read(k);
    if (!untouched) put(k, mine);
  }
  if (dirty()) check();
  else $("save").disabled = true;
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
  document.querySelector("main").hidden = document.querySelector(".bar").hidden = !open;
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
        if (!loaded) await load();
        finish(true);
      }
    } else {
      const salt = crypto.randomUUID();
      const l = { salt, iter: ITER, hash: await hash(pw, salt, ITER) };
      if (mode !== m) return; // locked meanwhile
      await chrome.storage.local.set({ [LOCK]: l });
      lock = l;
      if (!loaded) await load();
      finish(true);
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
    $("gForgot").textContent = "This logs you out and erases your Fyers App ID and Secret ID and your Kite API key and secret. Click again to continue.";
    $("gForgot").className = "ln warn";
    return;
  }
  try {
    await chrome.runtime.sendMessage({ type: "logout" });
    await chrome.runtime.sendMessage({ type: "kiteLogout" });
    await chrome.storage.local.remove(["appId", "secret", "kiteKey", "kiteSecret", LOCK]);
    loaded = false; // no "unsaved changes" warning
    location.reload();
  } catch (err) { $("gErr").textContent = "Could not reset: " + (err.message || err); }
};
// Lock again when you leave the tab: the toolbar button returns to an open Settings tab instead of opening a new one.
// Typed but unsaved values stay.
document.addEventListener("visibilitychange", () => { if (document.hidden && lock && mode) gate("ask"); });

(async () => {
  const v = await chrome.storage.local.get([LOCK, "appId", "secret", "kiteKey", "kiteSecret"]);
  lock = v[LOCK] || null;
  if (lock) return gate("ask");
  if (v.appId || v.secret || v.kiteKey || v.kiteSecret) return void askNew(false); // saved before passwords existed: choose one now
  await load();
  mode = "open";
  setPage(true);
})();

// ---------- alert sound: play / stop ----------
let playing = 0;
function playIcon() {
  const t = playing ? "Stop" : "Play";
  $("play").innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${playing ? "M5 5h14v14H5z" : "M7 4l13 8-13 8z"}"/></svg>`;
  $("play").title = t;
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
$("ver").textContent = "· v" + chrome.runtime.getManifest().version;
chrome.runtime.sendMessage({ type: "redirectUrl" }).then(
  (r) => { $("redir").textContent = $("redir2").textContent = r?.url || "?"; },
  () => { $("redir").textContent = $("redir2").textContent = "?"; });
for (const [code, btn] of [["redir", "copy"], ["redir2", "copy2"]]) {
  $(btn).onclick = async () => {
    try { await navigator.clipboard.writeText($(code).textContent); $(btn).textContent = "Copied"; }
    catch (e) { $(btn).textContent = "Failed"; }
    setTimeout(() => ($(btn).textContent = "Copy"), 1500);
  };
}
for (const [field, btn] of [["secret", "eye"], ["kiteSecret", "eye2"]]) {
  $(btn).onclick = () => {
    const show = $(field).type === "password";
    $(field).type = show ? "text" : "password";
    $(btn).textContent = show ? "Hide" : "Show";
  };
}
