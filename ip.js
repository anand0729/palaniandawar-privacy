// Shared by popup.js and background.js.

// Tried in order: if the first service fails, the next one is used.
const IPV4_SOURCES = [
  { name: "ipify", url: "https://api.ipify.org?format=json", json: true },
  { name: "icanhazip", url: "https://ipv4.icanhazip.com" },
];
const IPV6_SOURCES = [
  { name: "ipify", url: "https://api6.ipify.org?format=json", json: true },
  { name: "icanhazip", url: "https://ipv6.icanhazip.com" },
];

const IPV4_RE =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const isIPv4 = (s) => IPV4_RE.test(s);
const isIPv6 = (s) => s.includes(":") && /^[0-9a-fA-F:.]+$/.test(s);

async function fetchFrom(src, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(src.url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return src.json ? String((await res.json()).ip) : (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

async function getIP(sources, isValid) {
  for (const src of sources) {
    try {
      const ip = await fetchFrom(src);
      if (isValid(ip)) return { ip, source: src.name };
    } catch (_) {
      // try the next service
    }
  }
  throw new Error("All IP services failed");
}

const getIPv4 = () => getIP(IPV4_SOURCES, isIPv4);
const getIPv6 = () => getIP(IPV6_SOURCES, isIPv6);

// Saves the IPv4 and marks a change if it differs from the last one seen.
async function recordIPv4(ip) {
  const { lastIPv4 } = await chrome.storage.local.get("lastIPv4");
  const now = Date.now();
  if (lastIPv4 && lastIPv4 !== ip) {
    await chrome.storage.local.set({
      lastIPv4: ip,
      prevIPv4: lastIPv4,
      changedAt: now,
      unseen: true,
      checkedAt: now,
    });
    await showBadge();
  } else {
    await chrome.storage.local.set({ lastIPv4: ip, checkedAt: now });
  }
}

async function showBadge() {
  await chrome.action.setBadgeBackgroundColor({ color: "#e8710a" });
  await chrome.action.setBadgeText({ text: "!" });
  await chrome.action.setTitle({ title: "My IP — your IP changed" });
}

async function clearBadge() {
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({ title: "My IP – IPv4 & IPv6" });
}
