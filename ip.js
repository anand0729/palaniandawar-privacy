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

// "More info": location and internet provider of an IP.
// Tried in order: ipwho.is first, ipinfo.io if it does not answer.
const str = (v) => (typeof v === "string" ? v.trim() : "");
const INFO_SOURCES = [
  {
    name: "ipwho.is",
    url: (ip) => "https://ipwho.is/" + ip,
    parse: (d) => {
      if (d.success === false) throw new Error(str(d.message) || "failed");
      return {
        city: str(d.city), region: str(d.region), countryCode: str(d.country_code),
        country: str(d.country), isp: str(d.connection && d.connection.isp),
        timezone: str(d.timezone && d.timezone.id),
      };
    },
  },
  {
    name: "ipinfo.io",
    url: (ip) => "https://ipinfo.io/" + ip + "/json",
    parse: (d) => {
      if (d.bogon || d.error) throw new Error("failed");
      return {
        city: str(d.city), region: str(d.region), countryCode: str(d.country),
        country: "", isp: str(d.org).replace(/^AS\d+\s+/, ""),
        timezone: str(d.timezone),
      };
    },
  },
];

async function getIPInfo(ip) {
  if (!isIPv4(ip) && !isIPv6(ip)) throw new Error("Bad IP");
  for (const src of INFO_SOURCES) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(src.url(ip), { signal: ctrl.signal, cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const info = src.parse(await res.json());
      if (!info.country && /^[A-Z]{2}$/.test(info.countryCode)) {
        try {
          info.country = new Intl.DisplayNames(["en"], { type: "region" }).of(info.countryCode);
        } catch (_) {
          info.country = info.countryCode;
        }
      }
      if (info.country || info.isp) return { ...info, source: src.name };
    } catch (_) {
      // try the next service
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("All info services failed");
}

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
