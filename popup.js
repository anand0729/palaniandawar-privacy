const $ = (id) => document.getElementById(id);
const refreshBtn = $("refresh");

const COPY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

function timeAgo(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
  const d = Math.round(h / 24);
  return d + (d === 1 ? " day ago" : " days ago");
}

function setIP(key, ip, note, noteWarn = false) {
  const el = $(key);
  el.className = "ip";
  el.textContent = ip;
  $(key + "note").textContent = note;
  $(key + "note").className = noteWarn ? "note warn" : "note";
  document.querySelector(`.copy[data-target="${key}"]`).disabled = false;
}

function setEmpty(key, message) {
  const el = $(key);
  el.className = "ip empty";
  el.textContent = message;
  $(key + "note").textContent = "";
  document.querySelector(`.copy[data-target="${key}"]`).disabled = true;
}

function setLoading() {
  moreBtn.disabled = true;
  refreshBtn.classList.add("spin");
  refreshBtn.disabled = true;
  for (const key of ["v4", "v6"]) {
    $(key).className = "ip";
    $(key).innerHTML = '<div class="skeleton"></div>';
    $(key + "note").textContent = "";
    document.querySelector(`.copy[data-target="${key}"]`).disabled = true;
  }
}

async function load() {
  setLoading();
  try {
    await render();
  } finally {
    refreshBtn.classList.remove("spin");
    refreshBtn.disabled = false;
  }
}

async function render() {
  const [v4, v6] = await Promise.allSettled([getIPv4(), getIPv6()]);

  if (v4.status === "fulfilled") {
    await recordIPv4(v4.value.ip);
    setIP("v4", v4.value.ip, "");
  } else {
    const { lastIPv4, checkedAt } = await chrome.storage.local.get(["lastIPv4", "checkedAt"]);
    if (lastIPv4) setIP("v4", lastIPv4, "offline · last seen " + timeAgo(checkedAt), true);
    else setEmpty("v4", "Could not load. Check your connection.");
  }

  if (v6.status === "fulfilled") setIP("v6", v6.value.ip, "");
  else {
    setEmpty("v6", "Not available on this network");
    $("v6note").textContent = "not available";
  }

  // "More info" works with whichever IP is live (offline last-seen IP does not count).
  const liveIP = v4.status === "fulfilled" || v6.status === "fulfilled";
  moreBtn.disabled = !liveIP;
  if (!liveIP) {
    moreBtn.setAttribute("aria-expanded", "false");
    infoBox.hidden = true;
  } else if (moreBtn.getAttribute("aria-expanded") === "true") showInfo();

  const state = await chrome.storage.local.get(["prevIPv4", "changedAt", "unseen", "checkedAt"]);
  $("updated").textContent = state.checkedAt ? "Checked " + timeAgo(state.checkedAt) : "";

  if (state.unseen && state.prevIPv4) {
    $("alertText").innerHTML = "";
    $("alertText").append("Was ");
    const code = document.createElement("code");
    code.textContent = state.prevIPv4;
    $("alertText").append(code, " · " + timeAgo(state.changedAt));
    $("alert").hidden = false;
    $("history").textContent = "";
    await chrome.storage.local.set({ unseen: false });
    await clearBadge();
  } else {
    $("alert").hidden = true;
    $("history").textContent = state.changedAt ? "Last change " + timeAgo(state.changedAt) : "";
  }
}

for (const btn of document.querySelectorAll(".copy")) {
  btn.innerHTML = COPY_ICON;
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($(btn.dataset.target).textContent);
    } catch (_) {
      return;
    }
    btn.innerHTML = CHECK_ICON;
    btn.classList.add("done");
    btn.title = "Copied!";
    setTimeout(() => {
      btn.innerHTML = COPY_ICON;
      btn.classList.remove("done");
      btn.title = btn.getAttribute("aria-label");
    }, 1500);
  });
}

// "More info" box: location and provider of IPv4 (or IPv6 if no IPv4), looked up only when asked.
// Kept in session storage (cleared when Chrome closes) so reopening is instant.
const moreBtn = $("moreBtn");
const infoBox = $("info");

function currentIP() {
  for (const key of ["v4", "v6"]) {
    const t = $(key).classList.contains("empty") ? "" : $(key).textContent;
    if (key === "v4" ? isIPv4(t) : isIPv6(t)) return t;
  }
  return "";
}

function flag(code) {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) + " ";
}

function infoRow(label, value) {
  if (!value) return;
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = label;
  dd.textContent = value;
  infoBox.append(dt, dd);
}

function infoMsg(text, warn = false) {
  const p = document.createElement("div");
  p.className = warn ? "msg warn" : "msg";
  p.textContent = text;
  infoBox.replaceChildren(p);
}

async function showInfo() {
  const ip = currentIP();
  if (!ip) return infoMsg("No IP address found yet.");
  let { ipInfo } = await chrome.storage.session.get("ipInfo");
  if (!ipInfo || ipInfo.ip !== ip) {
    infoBox.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    try {
      ipInfo = { ip, ...(await getIPInfo(ip)) };
      await chrome.storage.session.set({ ipInfo });
    } catch (_) {
      return infoMsg("Could not load info. Try again later.", true);
    }
  }
  if (currentIP() !== ip || moreBtn.getAttribute("aria-expanded") !== "true") return;
  infoBox.replaceChildren();
  const place = [ipInfo.city, ipInfo.region].filter(Boolean).join(", ");
  infoRow("Network area", place);
  infoRow("Country", (flag(ipInfo.countryCode) + ipInfo.country).trim());
  infoRow("Provider", ipInfo.isp);
  infoRow("Time zone", ipInfo.timezone);
  const src = document.createElement("div");
  src.className = "src";
  src.textContent = "This is where your provider's network is, not your exact place.";
  infoBox.append(src);
}

moreBtn.addEventListener("click", () => {
  const open = moreBtn.getAttribute("aria-expanded") !== "true";
  moreBtn.setAttribute("aria-expanded", String(open));
  infoBox.hidden = !open;
  if (open) showInfo();
});

// IPv6 box: closed by default, remembers if the user opened it.
const v6toggle = $("v6toggle");
function setV6Open(open) {
  v6toggle.setAttribute("aria-expanded", String(open));
  $("v6body").hidden = !open;
}
v6toggle.addEventListener("click", () => {
  const open = v6toggle.getAttribute("aria-expanded") !== "true";
  setV6Open(open);
  chrome.storage.local.set({ v6open: open });
});
chrome.storage.local.get("v6open").then(({ v6open }) => setV6Open(!!v6open));

$("version").textContent = "v" + chrome.runtime.getManifest().version;
refreshBtn.addEventListener("click", load);
load();
