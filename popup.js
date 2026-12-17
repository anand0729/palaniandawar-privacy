'use strict';
const A = window.Astro;
const $ = (id) => document.getElementById(id);

const CITIES = {
  'சென்னை': [13.0827, 80.2707], 'மதுரை': [9.9252, 78.1198], 'கோயம்புத்தூர்': [11.0168, 76.9558],
  'திருச்சி': [10.7905, 78.7047], 'சேலம்': [11.6643, 78.146], 'திருநெல்வேலி': [8.7139, 77.7567],
  'தஞ்சாவூர்': [10.787, 79.1378], 'வேலூர்': [12.9165, 79.1325], 'புதுச்சேரி': [11.9416, 79.8083],
  'கன்னியாகுமரி': [8.0883, 77.5385], 'பழனி': [10.45, 77.52], 'பெங்களூரு': [12.9716, 77.5946],
  'மும்பை': [19.076, 72.8777], 'டெல்லி': [28.6139, 77.209],
};
const THEMES = {
  maroon: ['#8b1c1c', '#6a1212'], blue: ['#1d4e89', '#133763'], green: ['#1f6f43', '#144d2e'],
  purple: ['#5b2a86', '#3f1c5e'], saffron: ['#c25a00', '#8a3f00'], teal: ['#0f6e6e', '#0a4d4d'],
  graphite: ['#3a3a3a', '#1f1f1f'],
};
const SECTIONS = [['special', 'சிறப்பு நாள்'], ['pan', 'பஞ்சாங்கம்'], ['times', 'இராகு / எமகண்டம்'],
  ['gowri', 'கௌரி நல்ல நேரம்'], ['info', 'இன்றைய குறிப்புகள்'], ['chart', 'கிரக நிலை'],
  ['palan', 'இராசி பலன்'], ['kural', 'திருக்குறள்']];
const DEFAULTS = {
  city: 'சென்னை', theme: 'maroon', accent: '', dark: false, width: 700, scale: 100, clock: 12,
  show: Object.fromEntries(SECTIONS.map(([k]) => [k, true])),
};

let prefs = structuredClone(DEFAULTS);
let cur; // {y, m, d}

const pad = (n) => String(n).padStart(2, '0');
const istParts = (ms) => { const x = new Date(ms + A.IST); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), mi: x.getUTCMinutes() }; };
const todayIST = () => { const p = istParts(Date.now()); return { y: p.y, m: p.m, d: p.d }; };
const shift = (c, n) => { const x = new Date(Date.UTC(c.y, c.m - 1, c.d + n)); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; };
const strip = (html) => html.replace(/<[^>]+>/g, '');

// ---------- time formatting ----------
function hm(h, mi) { return prefs.clock === 24 ? `${pad(h)}:${pad(mi)}` : `${h % 12 || 12}:${pad(mi)}`; }
function clock(ms) { const p = istParts(Math.round(ms / 60000) * 60000); return hm(p.h, p.mi); }
const hours = (h) => hm(Math.floor(h), Math.round((h % 1) * 60));
const range = ([a, b]) => `${hours(a)} - ${hours(b)}`;
// "மாலை 6:29" / "நாளை அதிகாலை 2:10"
function when(ms) {
  const p = istParts(Math.round(ms / 60000) * 60000);
  const part = p.h < 6 ? 'அதிகாலை' : p.h < 12 ? 'காலை' : p.h < 16 ? 'மதியம்' : p.h < 19 ? 'மாலை' : 'இரவு';
  const nextDay = Date.UTC(p.y, p.m - 1, p.d) > Date.UTC(cur.y, cur.m - 1, cur.d);
  return `<span class="tp">${nextDay ? 'நாளை ' : ''}${part}</span> ${hm(p.h, p.mi)}`;
}
// Nazhigai.vinadi after sunrise (1 nazhigai = 24 min, 1 vinadi = 24 s).
function nazhigai(ms, rise) {
  const v = Math.round((ms - rise) / 24000);
  return `${Math.floor(v / 60)}.${pad(v % 60)}`;
}

// ---------- names ----------
const tithiName = (i) => (i === 14 ? 'பௌர்ணமி' : i === 29 ? 'அமாவாசை' : TD.TITHI[i % 15]);
const karanaName = (k) => (k === 0 ? 'கிம்ஸ்துக்னம்' : k === 57 ? 'சகுனி' : k === 58 ? 'சதுஷ்பாதம்'
  : k === 59 ? 'நாகவம்' : TD.KARANA7[(k - 1) % 7]);

// One panchangam tile: current value + end time (and nazhigai), then what follows.
function tile(label, list, name, p) {
  const [first, ...rest] = list;
  const full = first.end >= p.nextSunrise;
  const then = rest.map((s) => `<b>${name(s.idx)}</b>${s.end < p.nextSunrise ? ` ${strip(when(s.end))} வரை` : ''}`).join(', ');
  return `<div class="card tile"><div class="lbl"><span>${label}</span>${full ? '' : `<span>நா. ${nazhigai(first.end, p.sunrise)}</span>`}</div>`
    + `<div class="main"><span class="name">${name(first.idx)}</span>`
    + `<span class="till">${full ? '<span class="tp">நாள் முழுவதும்</span>' : `${when(first.end)} வரை`}</span></div>`
    + `<div class="then">${then ? `பின்பு ${then}` : '&nbsp;'}</div></div>`;
}
// "கடகம் காலை 9:13 வரை, பின்பு சிம்மம்"
function short(list, name, nextRise) {
  return list.map((s, i) => (i ? 'பின்பு ' : '') + `<b>${name(s.idx)}</b>`
    + (s.end < nextRise && i < list.length - 1 ? ` ${strip(when(s.end))} வரை` : '')).join(', ');
}

function specialDays(p, tm) {
  const out = [];
  const t = p.tithi[0].idx, n = p.nakshatra[0].idx;
  if (tm.day === 1) out.push(tm.month === 0 ? 'தமிழ்ப் புத்தாண்டு' : tm.month === 9 ? 'தைப் பொங்கல்' : `${TD.TMONTH[tm.month]} மாதப் பிறப்பு`);
  if (t === 29) out.push('அமாவாசை');
  if (t === 14) out.push('பௌர்ணமி');
  if (t === 10 || t === 25) out.push('ஏகாதசி விரதம்');
  if (t === 5) out.push('சஷ்டி விரதம்');
  if (t === 3) out.push('சதுர்த்தி');
  if (p.tithiAtSunset === 18) out.push('சங்கடஹர சதுர்த்தி');
  if (p.tithiAtSunset === 12 || p.tithiAtSunset === 27) out.push('பிரதோஷம்');
  if (t === 7 || t === 22) out.push('அஷ்டமி');
  if (t === 8 || t === 23) out.push('நவமி');
  if (n === 2) out.push('கிருத்திகை விரதம்');
  if (n === 21) out.push('திருவோணம் விரதம்');
  return out;
}

function gowriSlots(order, start, end) {
  const len = (end - start) / 8;
  return [...order].map((c, i) => ({ c, s: start + i * len, e: start + (i + 1) * len }))
    .filter((x) => TD.GOWRI_GOOD.includes(x.c))
    .map((x) => `<span class="slot">${TD.GOWRI_NAME[x.c]} <b>${clock(x.s)}-${clock(x.e)}</b></span>`).join('');
}

// South Indian chart: rasi index -> [row, col]
const CELL = [[1, 2], [1, 3], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1], [1, 1]];
function chart(g, lagnaRasi) {
  const cells = Array.from({ length: 12 }, () => []);
  cells[lagnaRasi].push('<span class="lg">ல</span>');
  for (const [k, ab] of TD.GRAHA) cells[Math.floor(g[k] / 30)].push(`<span>${ab}</span>`);
  return cells.map((c, r) => `<div style="grid-row:${CELL[r][0]};grid-column:${CELL[r][1]}">${c.join('')}<span class="rn">${TD.RASI_SHORT[r]}</span></div>`).join('')
    + '<div class="mid">இராசி<br><small>சூரிய உதய நேரம்</small></div>';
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
  const tYear = TD.YEARS[((tYearStart - 1987) % 60 + 60) % 60];
  const valar = p.tithi[0].idx < 15;
  const rIdx = Math.floor(tm.month / 2);
  const ayanam = tm.month >= 3 && tm.month <= 8 ? 'தட்சிணாயனம்' : 'உத்தராயணம்';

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
  $('rel').textContent = diff === 0 ? 'இன்று' : diff === -1 ? 'நேற்று' : diff === 1 ? 'நாளை' : '';
  $('wday').textContent = TD.WEEK_FULL[wd];
  $('gmonth').textContent = `${TD.GMONTH[m - 1]} ${y}`;
  $('eng').textContent = new Date(noon).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('today').disabled = diff === 0;
  $('tmonth').textContent = TD.TMONTH[tm.month];
  $('tday').textContent = tm.day;
  $('tyear').textContent = `ஸ்ரீ ${tYear} வருடம் · ${TD.RASI[tm.month]} மாதம்`;
  $('paksha').textContent = valar ? 'வளர்பிறை' : 'தேய்பிறை';
  $('nokku').textContent = TD.NOKKU_NAME[TD.NOKKU[p.nakshatra[0].idx]];
  $('ruthu').textContent = `${ayanam} · ${TD.RUTHU[rIdx]} ருது · ${TD.SEASON[rIdx]}க் காலம்`;

  const sp = specialDays(p, tm);
  $('sec-special').dataset.empty = sp.length ? '' : '1';
  $('sec-special').innerHTML = sp.map((s) => `<span>${s}</span>`).join('');

  $('sec-pan').innerHTML = tile('திதி', p.tithi, tithiName, p)
    + tile('நட்சத்திரம்', p.nakshatra, (i) => TD.NAK[i], p)
    + tile('யோகம்', p.yoga, (i) => TD.YOGA[i], p)
    + tile('கரணம்', p.karana, karanaName, p);

  $('rise').textContent = clock(p.sunrise);
  $('set').textContent = clock(p.sunset);
  $('rahu').textContent = range(TD.RAHU[wd]);
  $('yama').textContent = range(TD.YAMA[wd]);
  $('kuli').textContent = range(TD.KULI[wd]);

  $('gday').innerHTML = gowriSlots(TD.GOWRI_DAY[wd], p.sunrise, p.sunset);
  $('gnight').innerHTML = gowriSlots(TD.GOWRI_NIGHT[wd], p.sunset, nr);

  // Lagnam at sunrise and how long it remains (irruppu).
  const lagFn = (t) => A.lagna(t, lat, lon);
  let lagRasi = Math.floor(lagFn(p.sunrise) / 30);
  let lagEnd = A.crossing(lagFn, ((lagRasi + 1) % 12) * 30, p.sunrise + 1000);
  if (lagEnd - p.sunrise < 120000) { // sign changes right at sunrise: the next lagnam rules the day
    lagRasi = (lagRasi + 1) % 12;
    lagEnd = A.crossing(lagFn, ((lagRasi + 1) % 12) * 30, lagEnd + 60000);
  }
  const thy = A.thyajyam(p.sunrise, nr).map((x) => `${strip(when(x.start))} - ${clock(x.end)}`).join(', ') || '—';
  const chStars = [...new Set(p.nakshatra.map((s) => TD.NAK[(s.idx + 13) % 27]))].join(', ');

  $('info').innerHTML = [
    ['லக்னம்', `<b>${TD.RASI[lagRasi]}</b> · இருப்பு நா. ${nazhigai(lagEnd, p.sunrise)} (${strip(when(lagEnd))} வரை)`],
    ['தியாஜ்யம்', thy],
    ['சந்திராஷ்டமம்', `<b>${chStars}</b> <small>(${strip(short(p.moonRasi, (i) => TD.RASI[(i + 5) % 12], nr))})</small>`],
    ['சந்திரன்', short(p.moonRasi, (i) => TD.RASI[i], nr)],
    ['சூலம்', `<b>${TD.SOOLAM[wd][0]}</b> · பரிகாரம்: ${TD.SOOLAM[wd][1]}`],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  $('chart').innerHTML = chart(A.grahas(p.sunrise), lagRasi);
  $('chartAt').textContent = `${clock(p.sunrise)} மணிக்கு`;

  const moonR = p.moonRasi[0].idx;
  $('palan').innerHTML = TD.RASI.map((r, i) => {
    const h = (moonR - i + 12) % 12;
    const cls = h === 7 ? 'c' : TD.PALAN_GOOD[h] ? 'g' : 'b';
    return `<li><span>${r}</span><span class="${cls}">${TD.PALAN[h]}</span></li>`;
  }).join('');

  const kn = TD.KURAL.length;
  const k = TD.KURAL[((Math.floor(Date.UTC(y, m - 1, d) / A.DAY) % kn) + kn) % kn]; // also safe before 1970
  $('sec-kural').innerHTML = `<p>${k[1]}<br>${k[2]}</p><small>திருக்குறள் ${k[0]}</small>`;

  $('other').textContent = `ஹிஜ்ரி: ${TD.HIJRI[num(hij, 'month') - 1]} ${num(hij, 'day')} · சக ${num(saka, 'year')} ${TD.SAKA[num(saka, 'month') - 1]} ${num(saka, 'day')}`
    + ` · ஆண்டின் ${doy}-வது நாள் (மீதம் ${yearLen - doy}) · திருக்கணித முறை · இந்திய நேரம்`;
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
  document.querySelectorAll('.grid2').forEach((g) => {
    if (g.id) return;
    const vis = [...g.children].filter((c) => !c.hidden).length;
    g.style.gridTemplateColumns = vis === 1 ? '1fr' : '';
    g.hidden = vis === 0;
  });
}
function applyPrefs() {
  const root = document.documentElement;
  const [acc, dk] = prefs.accent ? [prefs.accent, darken(prefs.accent, 0.72)] : THEMES[prefs.theme];
  root.style.setProperty('--acc', acc);
  root.style.setProperty('--acc-dk', dk);
  root.dataset.dark = prefs.dark ? '1' : '';
  const z = prefs.scale / 100;
  document.body.style.zoom = z;
  document.body.style.width = `${prefs.width / z}px`;
  $('city').value = prefs.city;
  $('setCity').value = prefs.city;
  document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', !prefs.accent && b.dataset.v === prefs.theme));
  $('accent').value = acc;
  $('dark').checked = prefs.dark;
  for (const id of ['width', 'scale', 'clock']) {
    $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === prefs[id]));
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
  document.querySelector('.nav').style.visibility = open ? 'hidden' : '';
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
  $('shows').innerHTML = SECTIONS.map(([k, label]) => `<label><input type="checkbox" data-k="${k}"> ${label}</label>`).join('');
  $('shows').onchange = (e) => update({ show: { ...prefs.show, [e.target.dataset.k]: e.target.checked } });
  $('setCity').onchange = (e) => update({ city: e.target.value });
  $('reset').onclick = () => update(structuredClone(DEFAULTS));
  $('gear').onclick = () => openSettings($('settings').hidden);
  $('closeSet').onclick = () => openSettings(false);
}

function init() {
  for (const sel of [$('city'), $('setCity')]) for (const name of Object.keys(CITIES)) sel.add(new Option(name, name));
  $('prev').onclick = () => go(shift(cur, -1));
  $('next').onclick = () => go(shift(cur, 1));
  $('today').onclick = () => go(todayIST());
  $('pick').onchange = (e) => {
    const [yy, mm, dd] = e.target.value.split('-').map(Number);
    if (yy) go({ y: yy, m: mm, d: dd });
  };
  $('city').onchange = (e) => update({ city: e.target.value });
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
    if (!s.prefs && s.city) prefs.city = s.city; // setting saved by version 1.0.0
    if (!CITIES[prefs.city]) prefs.city = DEFAULTS.city;
    if (!THEMES[prefs.theme]) prefs.theme = DEFAULTS.theme;
    applyPrefs();
    render();
  });
}
init();
