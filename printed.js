// Printed-calendar data (Vakya tithi / nakshatra times, yogam, festivals, today's rasi palan),
// read from Dinamalar's daily calendar page and kept in chrome.storage.local.
// Used only when "Printed calendar times" is on in settings; without it everything is calculated.
'use strict';
const Printed = (() => {
  const SRC = 'https://www.dinamalar.com/dailycalendar/';
  const RASI_ID = ['mesham', 'rishabam', 'mithunam', 'kadakam', 'simmam', 'kanni', 'thulam',
    'viruchigam', 'thanusu', 'makaram', 'kumbam', 'meenam'];
  const DAY = 86400000, KEEP = 300;
  const p2 = (n) => String(n).padStart(2, '0');
  const keyOf = (c) => `${c.y}-${p2(c.m)}-${p2(c.d)}`;
  const mem = {}; // 'dm:<date>' / 'rp:<date>' -> stored value
  const busy = {};
  const tried = {}; // read from the web at most once per date while the popup is open

  const txt = (v) => (v == null || v === 'select' ? '' : String(v).replace(/\s+/g, ' ').trim());

  // Page -> the small set of fields we use.
  function parse(html, key) {
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return null;
    const r = JSON.parse(m[1])?.props?.pageProps?.responseDaily;
    const d = r?.data;
    const out = {};
    if (d && d.todaydate === key) {
      out.day = {
        at: Date.now(),
        tn: txt(d.thithi1) || txt(d.thithi), tp: txt(d.thithidate), tt: txt(d.thithitime),
        nn: txt(d.natchathiram), np: txt(d.natchathiram1), nt: txt(d.natchathiram2),
        yg: txt(d.yogam), mo: txt(d.tamilmonth), md: +d.tamildate || 0,
        hm: txt(d.muslimmonth), hd: +d.muslimdate || 0,
        sp: [txt(d.dayspl), txt(d.dayspl1)].filter(Boolean),
        imp: [txt(d.important)].filter(Boolean),
        kari: d.karinal === 1, muh: d.subamugurthanaal === 1 ? txt(d.subamugurthanaal1) || ' ' : '',
        vas: d.vaastu === 1 ? txt(d.vaastutime) || ' ' : '',
      };
    }
    // The page always carries the rasi palan of the day it was opened.
    const rows = r?.todayrasi?.data || [];
    const tday = rows[0]?.tday?.split('/');
    if (tday && tday.length === 3) {
      const words = RASI_ID.map((id) => txt(rows.find((x) => x.id === id)?.rvalue));
      if (words.every(Boolean)) out.rasi = { key: `${tday[2]}-${tday[1]}-${tday[0]}`, words };
    }
    return out;
  }

  async function save(items) {
    Object.assign(mem, items);
    await chrome.storage.local.set(items);
    // Keep storage small: drop the oldest saved days.
    const all = await chrome.storage.local.get(null);
    const days = Object.keys(all).filter((k) => k.startsWith('dm:')).sort((a, b) => (all[a].at || 0) - (all[b].at || 0));
    if (days.length > KEEP) await chrome.storage.local.remove(days.slice(0, days.length - KEEP));
  }

  // Saved data for a date: { day, rasi } (either may be missing).
  function get(c) {
    const k = keyOf(c);
    return { day: mem[`dm:${k}`], rasi: mem[`rp:${k}`] };
  }

  // Saved data only (no web): quick, so the first drawing already shows it.
  async function load(c) {
    const k = keyOf(c);
    try { Object.assign(mem, await chrome.storage.local.get([`dm:${k}`, `rp:${k}`])); } catch (e) { /* draw without it */ }
  }

  // Make sure the date's data is loaded (storage first, then the web). Resolves true if new data came in.
  function need(c, today) {
    const k = keyOf(c);
    if (busy[k]) return busy[k];
    busy[k] = (async () => {
      try {
        const ids = [`dm:${k}`, `rp:${k}`];
        const had = !!mem[ids[0]];
        Object.assign(mem, await chrome.storage.local.get(ids));
        const day = mem[ids[0]];
        // Past days never change; recent and future days are read again after 3 days.
        const fresh = day && (k < keyOf(today) || Date.now() - day.at < 3 * DAY);
        if (tried[k] || (fresh && (mem[ids[1]] || k !== keyOf(today)))) return !had && !!day;
        tried[k] = 1;
        const res = await fetch(SRC + k, { credentials: 'omit', cache: 'no-store' });
        if (!res.ok) return !had && !!day;
        const got = parse(await res.text(), k);
        const items = {};
        if (got?.day) items[ids[0]] = got.day;
        if (got?.rasi) items[`rp:${got.rasi.key}`] = got.rasi.words;
        if (Object.keys(items).length) await save(items);
        return true;
      } catch (e) {
        return false;
      } finally {
        delete busy[k];
      }
    })();
    return busy[k];
  }

  return { get, load, need, keyOf };
})();
