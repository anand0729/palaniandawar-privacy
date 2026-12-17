'use strict';
const A = window.Astro;
const $ = (id) => document.getElementById(id);

// id: [lat, lon, Tamil name, English name]
const CITIES = {
  chennai: [13.0827, 80.2707, 'சென்னை', 'Chennai'], madurai: [9.9252, 78.1198, 'மதுரை', 'Madurai'],
  coimbatore: [11.0168, 76.9558, 'கோயம்புத்தூர்', 'Coimbatore'], trichy: [10.7905, 78.7047, 'திருச்சி', 'Tiruchirappalli'],
  salem: [11.6643, 78.146, 'சேலம்', 'Salem'], tirunelveli: [8.7139, 77.7567, 'திருநெல்வேலி', 'Tirunelveli'],
  thanjavur: [10.787, 79.1378, 'தஞ்சாவூர்', 'Thanjavur'], vellore: [12.9165, 79.1325, 'வேலூர்', 'Vellore'],
  puducherry: [11.9416, 79.8083, 'புதுச்சேரி', 'Puducherry'], kanyakumari: [8.0883, 77.5385, 'கன்னியாகுமரி', 'Kanyakumari'],
  palani: [10.45, 77.52, 'பழனி', 'Palani'], bengaluru: [12.9716, 77.5946, 'பெங்களூரு', 'Bengaluru'],
  mumbai: [19.076, 72.8777, 'மும்பை', 'Mumbai'], delhi: [28.6139, 77.209, 'டெல்லி', 'Delhi'],
};
const THEMES = {
  maroon: ['#8b1c1c', '#6a1212'], blue: ['#1d4e89', '#133763'], green: ['#1f6f43', '#144d2e'],
  purple: ['#5b2a86', '#3f1c5e'], saffron: ['#c25a00', '#8a3f00'], teal: ['#0f6e6e', '#0a4d4d'],
  graphite: ['#3a3a3a', '#1f1f1f'],
};
// section id -> UI word
const SECTIONS = [['special', 'special'], ['pan', 'secPan'], ['times', 'secTimes'], ['gowri', 'gowri'],
  ['info', 'info'], ['chart', 'chart'], ['palan', 'palan'], ['kural', 'kural']];
const DEFAULTS = {
  city: 'chennai', lang: 'ta', view: 'compact', theme: 'maroon', accent: '', dark: false, width: 700, scale: 100, clock: 12,
  show: Object.fromEntries(SECTIONS.map(([k]) => [k, true])),
};

let prefs = structuredClone(DEFAULTS);
let N = TD; // name lists for the chosen language
let cur; // {y, m, d}

const pad = (n) => String(n).padStart(2, '0');
const istParts = (ms) => { const x = new Date(ms + A.IST); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), mi: x.getUTCMinutes() }; };
const todayIST = () => { const p = istParts(Date.now()); return { y: p.y, m: p.m, d: p.d }; };
const shift = (c, n) => { const x = new Date(Date.UTC(c.y, c.m - 1, c.d + n)); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; };
const strip = (html) => html.replace(/<[^>]+>/g, '');
const en = () => prefs.lang === 'en';
// UI word, with {placeholders} filled in.
function t(key, vars = {}) {
  return UI[key][en() ? 1 : 0].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
}
const cityName = (id) => CITIES[id][en() ? 3 : 2];

// ---------- time formatting ----------
function hm(h, mi) { return prefs.clock === 24 ? `${pad(h)}:${pad(mi)}` : `${h % 12 || 12}:${pad(mi)}`; }
function clock(ms) { const p = istParts(Math.round(ms / 60000) * 60000); return hm(p.h, p.mi); }
const hours = (h) => hm(Math.floor(h), Math.round((h % 1) * 60));
const range = (r) => (r ? `${hours(r[0])} - ${hours(r[1])}` : '—');
// Tamil: "நாளை அதிகாலை 2:10"; English: "tomorrow 2:10 am"
function when(ms) {
  const p = istParts(Math.round(ms / 60000) * 60000);
  const part = p.h < 6 ? 'dawn' : p.h < 12 ? 'morning' : p.h < 16 ? 'noon' : p.h < 19 ? 'evening' : 'night2';
  const next = Date.UTC(p.y, p.m - 1, p.d) > Date.UTC(cur.y, cur.m - 1, cur.d) ? `${t('nextDay')} ` : '';
  if (en()) return `<span class="tp">${next}</span>${hm(p.h, p.mi)}${prefs.clock === 12 ? ` <span class="tp">${t(part)}</span>` : ''}`;
  return `<span class="tp">${next}${t(part)}</span> ${hm(p.h, p.mi)}`;
}
const till = (ms) => t('till', { t: when(ms) });
// Nazhigai.vinadi after sunrise (1 nazhigai = 24 min, 1 vinadi = 24 s).
function nazhigai(ms, rise) {
  const v = Math.round((ms - rise) / 24000);
  return `${Math.floor(v / 60)}.${pad(v % 60)}`;
}

// ---------- names ----------
const tithiName = (i) => (i === 14 ? N.PURNIMA : i === 29 ? N.AMAVASAI : N.TITHI[i % 15]);
const karanaName = (k) => (k === 0 ? N.KARANA4[0] : k >= 57 ? N.KARANA4[k - 56] : N.KARANA7[(k - 1) % 7]);

// One panchangam tile: current value + end time (and nazhigai), then what follows.
function tile(label, list, name, p) {
  const [first, ...rest] = list;
  const full = first.end >= p.nextSunrise;
  const then = rest.map((s) => `<b>${name(s.idx)}</b>${s.end < p.nextSunrise ? ` ${strip(till(s.end))}` : ''}`).join(', ');
  return `<div class="card tile"><div class="lbl"><span>${label}</span>${full ? '' : `<span>${t('naz')} ${nazhigai(first.end, p.sunrise)}</span>`}</div>`
    + `<div class="main"><span class="name">${name(first.idx)}</span>`
    + `<span class="till">${full ? `<span class="tp">${t('allDay')}</span>` : till(first.end)}</span></div>`
    + `<div class="then">${then ? `${t('then')} ${then}` : '&nbsp;'}</div></div>`;
}
// "Kadagam till 9:13 am, then Simmam"
function short(list, name, nextRise) {
  return list.map((s, i) => (i ? `${t('then')} ` : '') + `<b>${name(s.idx)}</b>`
    + (s.end < nextRise && i < list.length - 1 ? ` ${strip(till(s.end))}` : '')).join(', ');
}

function specialDays(p, tm) {
  const out = [];
  const ti = p.tithi[0].idx, n = p.nakshatra[0].idx;
  if (tm.day === 1) out.push(tm.month === 0 ? t('newYear') : tm.month === 9 ? t('pongal') : t('monthStart', { m: N.TMONTH[tm.month] }));
  if (ti === 29) out.push(N.AMAVASAI);
  if (ti === 14) out.push(N.PURNIMA);
  if (ti === 10 || ti === 25) out.push(t('ekadasi'));
  if (ti === 5) out.push(t('sashti'));
  if (ti === 3) out.push(t('chaturthi'));
  if (p.tithiAtSunset === 18) out.push(t('sankatahara'));
  if (p.tithiAtSunset === 12 || p.tithiAtSunset === 27) out.push(t('pradosham'));
  if (ti === 7 || ti === 22) out.push(t('ashtami'));
  if (ti === 8 || ti === 23) out.push(t('navami'));
  if (n === 2) out.push(t('krithigai'));
  if (n === 21) out.push(t('thiruvonam'));
  return out;
}

function gowriSlots(order, start, end) {
  const len = (end - start) / 8;
  return [...order].map((c, i) => ({ c, s: start + i * len, e: start + (i + 1) * len }))
    .filter((x) => TD.GOWRI_GOOD.includes(x.c))
    .map((x) => `<span class="slot">${N.GOWRI_NAME[x.c]} <b>${clock(x.s)}-${clock(x.e)}</b></span>`).join('');
}

// Amirtha / Siddha / Marana yogam for each nakshatra part of the day (merged when the same).
function tamilYoga(wd, naks, nextRise) {
  const parts = [];
  for (const s of naks) {
    const n28 = s.idx <= 20 ? s.idx : s.idx + 1; // 28-star count (Abhijit after Uthiradam)
    const c = TD.TY[(n28 - TD.TY_START[wd] + 28) % 28];
    if (parts.length && parts[parts.length - 1].idx === c) parts[parts.length - 1].end = s.end;
    else parts.push({ idx: c, end: s.end });
  }
  return short(parts, (c) => N.TY_NAME[c], nextRise);
}

// South Indian chart: rasi index -> [row, col]
const CELL = [[1, 2], [1, 3], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1], [1, 1]];
function chart(g, lagnaRasi) {
  const cells = Array.from({ length: 12 }, () => []);
  cells[lagnaRasi].push(`<span class="lg">${t('asc')}</span>`);
  for (const [k, ab] of N.GRAHA) cells[Math.floor(g[k] / 30)].push(`<span>${ab}</span>`);
  return cells.map((c, r) => `<div style="grid-row:${CELL[r][0]};grid-column:${CELL[r][1]}">${c.join('')}<span class="rn">${N.RASI_SHORT[r]}</span></div>`).join('')
    + `<div class="mid">${t('rasiBox')}<br><small>${t('atSunrise')}</small></div>`;
}

// ---------- main render ----------
function render() {
  const { y, m, d } = cur;
  const [lat, lon] = CITIES[prefs.city];
  const p = A.panchangam(y, m, d, { lat, lon });
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const tm = { month: p.tamilMonth, day: p.tamilDay };
  const noon = Date.UTC(y, m - 1, d, 6, 30);
  const nr = p.nextSunrise;

  // Tamil year starts at Chithirai 1; Margazhi to Panguni days in Jan–Apr belong to the previous year.
  const tYearStart = (tm.month >= 8 && m <= 4) ? y - 1 : y;
  const tYear = N.YEARS[((tYearStart - 1987) % 60 + 60) % 60];
  const valar = p.tithi[0].idx < 15;
  const rIdx = Math.floor(tm.month / 2);
  const ayanam = tm.month >= 3 && tm.month <= 8 ? t('dakshina') : t('uttara');

  const parts = (cal, ms) => new Intl.DateTimeFormat(`en-u-ca-${cal}`, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatToParts(new Date(ms));
  const num = (arr, type) => +arr.find((x) => x.type === type).value.replace(/\D/g, '');
  // Indian moon sighting is usually one day behind the Umm al-Qura (Saudi) calendar.
  const hij = parts('islamic-umalqura', noon - A.DAY);
  const saka = parts('indian', noon);

  const t0 = todayIST();
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t0.y, t0.m - 1, t0.d)) / A.DAY);
  const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / A.DAY) + 1;
  const yearLen = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;

  // hero
  $('dnum').textContent = d;
  $('rel').textContent = diff === 0 ? t('today') : diff === -1 ? t('yesterday') : diff === 1 ? t('tomorrow') : '';
  $('wday').textContent = N.WEEK_FULL[wd];
  $('gmonth').textContent = `${N.GMONTH[m - 1]} ${y}`;
  $('eng').textContent = en() ? `${TD.WEEK_FULL[wd]} · ${d} ${TD.GMONTH[m - 1]}`
    : new Date(noon).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('today').disabled = diff === 0;
  $('tmonth').textContent = N.TMONTH[tm.month];
  $('tday').textContent = tm.day;
  $('tyear').textContent = t('yearLine', { y: tYear, r: N.RASI[tm.month] });
  $('paksha').textContent = valar ? t('valar') : t('theipirai');
  $('nokku').textContent = N.NOKKU_NAME[TD.NOKKU[p.nakshatra[0].idx]];
  $('ruthu').textContent = t('ruthuLine', { a: ayanam, r: N.RUTHU[rIdx], s: N.SEASON[rIdx] });

  const sp = specialDays(p, tm);
  $('sec-special').dataset.empty = sp.length ? '' : '1';
  $('sec-special').innerHTML = sp.map((s) => `<span>${s}</span>`).join('');

  $('sec-pan').innerHTML = tile(t('tithi'), p.tithi, tithiName, p)
    + tile(t('nakshatra'), p.nakshatra, (i) => N.NAK[i], p)
    + tile(t('yogam'), p.yoga, (i) => N.YOGA[i], p)
    + tile(t('karanam'), p.karana, karanaName, p);

  $('rise').textContent = clock(p.sunrise);
  $('set').textContent = clock(p.sunset);
  $('rahu').textContent = range(TD.RAHU[wd]);
  $('yama').textContent = range(TD.YAMA[wd]);
  $('kuli').textContent = range(TD.KULI[wd]);
  // Fixed weekday good times, as printed in Tamil sheet calendars.
  $('nallaAm').textContent = range(TD.NALLA_AM[wd]);
  $('nallaPm').textContent = range(TD.NALLA_PM[wd]);
  $('gnnAm').textContent = range(TD.GNN_AM[wd]);
  $('gnnPm').textContent = range(TD.GNN_PM[wd]);
  $('karanaT').textContent = range(TD.KARANA_T[wd]);
  // Abhijit: 8th of the 15 day muhurthams. Brahma: 96 to 48 minutes before sunrise.
  const muh = (p.sunset - p.sunrise) / 15;
  $('abhijit').textContent = `${clock(p.sunrise + 7 * muh)} - ${clock(p.sunrise + 8 * muh)}`;
  $('brahma').textContent = `${clock(p.sunrise - 96 * 60000)} - ${clock(p.sunrise - 48 * 60000)}`;

  $('gday').innerHTML = gowriSlots(TD.GOWRI_DAY[wd], p.sunrise, p.sunset);
  $('gnight').innerHTML = gowriSlots(TD.GOWRI_NIGHT[wd], p.sunset, nr);

  // Lagnam at sunrise and how long it remains (irruppu).
  const lagFn = (ms) => A.lagna(ms, lat, lon);
  let lagRasi = Math.floor(lagFn(p.sunrise) / 30);
  let lagEnd = A.crossing(lagFn, ((lagRasi + 1) % 12) * 30, p.sunrise + 1000);
  if (lagEnd - p.sunrise < 120000) { // sign changes right at sunrise: the next lagnam rules the day
    lagRasi = (lagRasi + 1) % 12;
    lagEnd = A.crossing(lagFn, ((lagRasi + 1) % 12) * 30, lagEnd + 60000);
  }
  const thy = A.thyajyam(p.sunrise, nr).map((x) => `${strip(when(x.start))} - ${clock(x.end)}`).join(', ') || '—';
  const chStars = [...new Set(p.nakshatra.map((s) => N.NAK[(s.idx + 13) % 27]))].join(', ');

  $('info').innerHTML = [
    [t('tyogam'), tamilYoga(wd, p.nakshatra, nr)],
    [t('lagnam'), `<b>${N.RASI[lagRasi]}</b> · ${t('irruppu', { n: nazhigai(lagEnd, p.sunrise), t: strip(when(lagEnd)) })}`],
    [t('thyajyam'), thy],
    [t('chandra'), `<b>${chStars}</b> <small>(${strip(short(p.moonRasi, (i) => N.RASI[(i + 5) % 12], nr))})</small>`],
    [t('moon'), short(p.moonRasi, (i) => N.RASI[i], nr)],
    [t('soolam'), `<b>${N.SOOLAM[wd][0]}</b> · ${t('parikaram')}: ${N.SOOLAM[wd][1]}`],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  $('chart').innerHTML = chart(A.grahas(p.sunrise), lagRasi);
  $('chartAt').textContent = t('chartAt', { t: clock(p.sunrise) });

  // Palan uses the moon's rasi at midday: the sign it holds for most of the day.
  const moonR = Math.floor(A.moonSid((p.sunrise + p.sunset) / 2) / 30);
  $('palanSub').textContent = t('palanSub', { r: N.RASI[moonR] });
  $('palan').innerHTML = N.RASI.map((r, i) => {
    const h = (moonR - i + 12) % 12;
    const cls = h === 7 ? 'c' : TD.PALAN_TONE[h];
    return `<li><span>${r}</span><span class="${cls}">${N.PALAN[h]}</span></li>`;
  }).join('');

  const kn = TD.KURAL.length;
  const k = TD.KURAL[((Math.floor(Date.UTC(y, m - 1, d) / A.DAY) % kn) + kn) % kn]; // also safe before 1970
  const mean = TD.KURAL_MEAN[k[0]];
  $('sec-kural').innerHTML = `<div class="kv2"><p>${k[1]}<br>${k[2]}</p><small>${t('kural')} ${k[0]}</small></div>`
    + `<div class="km"><span>${t('meaning')}</span>${mean[en() ? 1 : 0]}</div>`;

  $('other').textContent = `${t('hijri')}: ${N.HIJRI[num(hij, 'month') - 1]} ${num(hij, 'day')} · `
    + `${t('saka')} ${num(saka, 'year')} ${N.SAKA[num(saka, 'month') - 1]} ${num(saka, 'day')} · ${t('doy', { n: doy, m: yearLen - doy })}`;
  $('pick').value = `${y}-${pad(m)}-${pad(d)}`;
  applyShow();
}

function go(c) { cur = c; render(); }

// ---------- settings ----------
function darken(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
function applyShow() {
  for (const [k] of SECTIONS) {
    const el = $(`sec-${k}`);
    el.hidden = !prefs.show[k] || el.dataset.empty === '1';
  }
  // A two-box row with one box hidden: let the other use the full width.
  document.querySelectorAll('.pair').forEach((g) => {
    const vis = [...g.children].filter((c) => !c.hidden).length;
    g.style.gridTemplateColumns = vis === 1 ? '1fr' : '';
    g.hidden = vis === 0;
  });
}
// Static words on the page; in Tamil, settings labels also show the English word.
function applyLang() {
  document.documentElement.lang = prefs.lang;
  document.querySelectorAll('[data-i]').forEach((el) => {
    const k = el.dataset.i;
    el.innerHTML = !en() && el.classList.contains('lb') ? `${UI[k][0]}<small>${UI[k][1]}</small>` : t(k);
  });
  for (const sel of [$('city'), $('setCity')]) {
    sel.innerHTML = '';
    for (const id of Object.keys(CITIES)) sel.add(new Option(cityName(id), id));
  }
  $('shows').innerHTML = SECTIONS.map(([k, w]) => `<label><input type="checkbox" data-k="${k}"> ${t(w)}</label>`).join('');
}
function applyPrefs() {
  N = en() ? { ...TD, ...TD_EN } : TD;
  applyLang();
  const root = document.documentElement;
  const [acc, dk] = prefs.accent ? [prefs.accent, darken(prefs.accent, 0.72)] : THEMES[prefs.theme];
  root.style.setProperty('--acc', acc);
  root.style.setProperty('--acc-dk', dk);
  root.dataset.dark = prefs.dark ? '1' : '';
  root.dataset.view = prefs.view;
  // Width and text size: zoom scales everything; the layout follows the usable width.
  const z = prefs.scale / 100;
  const usable = prefs.width / z;
  document.body.style.zoom = z;
  document.body.style.width = `${usable}px`;
  root.dataset.lay = usable < 520 ? 'narrow' : usable < 620 ? 'mid' : usable < 700 ? 'wide' : 'xwide';
  $('city').value = prefs.city;
  $('setCity').value = prefs.city;
  document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', !prefs.accent && b.dataset.v === prefs.theme));
  $('accent').value = acc;
  $('dark').checked = prefs.dark;
  $('langBtn').textContent = en() ? 'தமிழ்' : 'EN'; // shows the language you can switch to
  for (const id of ['width', 'scale', 'clock', 'lang', 'view']) {
    $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(prefs[id])));
  }
  document.querySelectorAll('#shows input').forEach((c) => { c.checked = prefs.show[c.dataset.k]; });
}
function update(patch) {
  Object.assign(prefs, patch);
  chrome.storage.sync.set({ prefs });
  applyPrefs();
  render();
}
function openSettings(open) {
  $('settings').hidden = !open;
  $('cal').hidden = open;
  $('nav').style.visibility = open ? 'hidden' : '';
  $('other').style.visibility = open ? 'hidden' : '';
  window.scrollTo(0, 0);
}

function buildSettings() {
  $('themes').innerHTML = Object.entries(THEMES)
    .map(([k, [c]]) => `<button class="sw" data-v="${k}" style="background:${c}" aria-label="${k}"></button>`).join('');
  $('themes').onclick = (e) => { const v = e.target.dataset.v; if (v) update({ theme: v, accent: '' }); };
  $('accent').oninput = (e) => update({ accent: e.target.value });
  $('dark').onchange = (e) => update({ dark: e.target.checked });
  for (const id of ['width', 'scale', 'clock']) {
    $(id).onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) update({ [id]: +v }); };
  }
  for (const id of ['lang', 'view']) {
    $(id).onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) update({ [id]: v }); };
  }
  $('shows').onchange = (e) => update({ show: { ...prefs.show, [e.target.dataset.k]: e.target.checked } });
  $('setCity').onchange = (e) => update({ city: e.target.value });
  $('reset').onclick = () => update(structuredClone(DEFAULTS));
  $('gear').onclick = () => openSettings($('settings').hidden);
  $('closeSet').onclick = () => openSettings(false);
}

function init() {
  $('prev').onclick = () => go(shift(cur, -1));
  $('next').onclick = () => go(shift(cur, 1));
  $('today').onclick = () => go(todayIST());
  $('pick').onchange = (e) => {
    const [yy, mm, dd] = e.target.value.split('-').map(Number);
    if (yy) go({ y: yy, m: mm, d: dd });
  };
  $('city').onchange = (e) => update({ city: e.target.value });
  $('langBtn').onclick = () => update({ lang: en() ? 'ta' : 'en' });
  document.addEventListener('keydown', (e) => {
    if (!$('settings').hidden || ['INPUT', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') go(shift(cur, -1));
    if (e.key === 'ArrowRight') go(shift(cur, 1));
  });
  buildSettings();
  cur = todayIST();
  chrome.storage.sync.get({ prefs: null, city: null }, (s) => {
    const saved = s.prefs || {};
    prefs = { ...structuredClone(DEFAULTS), ...saved, show: { ...DEFAULTS.show, ...(saved.show || {}) } };
    // Older versions stored the city by its Tamil name.
    const oldName = !s.prefs ? s.city : (!CITIES[prefs.city] ? prefs.city : null);
    if (oldName) prefs.city = Object.keys(CITIES).find((id) => CITIES[id][2] === oldName) || DEFAULTS.city;
    if (!CITIES[prefs.city]) prefs.city = DEFAULTS.city;
    if (!THEMES[prefs.theme]) prefs.theme = DEFAULTS.theme;
    if (!['ta', 'en'].includes(prefs.lang)) prefs.lang = DEFAULTS.lang;
    if (!['compact', 'comfort'].includes(prefs.view)) prefs.view = DEFAULTS.view;
    applyPrefs();
    render();
  });
}
init();
