const $ = (id) => document.getElementById(id);
const LABELS = {
  ok: "✅ Live",
  logged_in: "✅ Logged in",
  need_login: "🔑 Today's Fyers login needed",
  logged_out: "Logged out",
  market_closed: "🌙 Market closed (shows last data)",
  error: "⚠ Error",
};

async function show() {
  const { enabled, status, tokenDate } = await chrome.storage.local.get(["enabled", "status", "tokenDate"]);
  $("en").checked = enabled !== false;
  const s = status?.status;
  $("st").textContent =
    (LABELS[s] || "…") + (status?.message ? ` — ${status.message}` : "") +
    (tokenDate ? `\nToken date: ${tokenDate}` : "");
}

$("en").onchange = (e) => chrome.storage.local.set({ enabled: e.target.checked });
$("login").onclick = async () => {
  $("st").textContent = "Opening Fyers login…";
  const r = await chrome.runtime.sendMessage({ type: "login" });
  if (!r?.ok) $("st").textContent = "⚠ " + (r?.error || "Login failed");
  show();
};
$("ref").onclick = () => chrome.runtime.sendMessage({ type: "refresh" }).then(show);
$("out").onclick = async () => {
  $("out").textContent = "Logging out…";
  await chrome.runtime.sendMessage({ type: "logout" });
  $("out").textContent = "Logged out ✓";
  setTimeout(() => ($("out").textContent = "Log out"), 2000);
  show();
};
chrome.storage.onChanged.addListener(show);
show();
