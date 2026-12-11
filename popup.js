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
    setIP("v4", v4.value.ip, "via " + v4.value.source);
  } else {
    const { lastIPv4, checkedAt } = await chrome.storage.local.get(["lastIPv4", "checkedAt"]);
    if (lastIPv4) setIP("v4", lastIPv4, "offline · last seen " + timeAgo(checkedAt), true);
    else setEmpty("v4", "Could not load. Check your connection.");
  }

  if (v6.status === "fulfilled") setIP("v6", v6.value.ip, "via " + v6.value.source);
  else setEmpty("v6", "Not available on this network");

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

refreshBtn.addEventListener("click", load);
load();
