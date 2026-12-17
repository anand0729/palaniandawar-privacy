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

const TITHI = ['பிரதமை', 'துவிதியை', 'திருதியை', 'சதுர்த்தி', 'பஞ்சமி', 'சஷ்டி', 'சப்தமி', 'அஷ்டமி',
  'நவமி', 'தசமி', 'ஏகாதசி', 'துவாதசி', 'திரயோதசி', 'சதுர்த்தசி'];
const tithiName = (i) => i === 14 ? 'பௌர்ணமி' : i === 29 ? 'அமாவாசை' : TITHI[i % 15];
const NAK = ['அசுவினி', 'பரணி', 'கார்த்திகை', 'ரோகிணி', 'மிருகசீரிஷம்', 'திருவாதிரை', 'புனர்பூசம்',
  'பூசம்', 'ஆயில்யம்', 'மகம்', 'பூரம்', 'உத்திரம்', 'அஸ்தம்', 'சித்திரை', 'சுவாதி', 'விசாகம்',
  'அனுஷம்', 'கேட்டை', 'மூலம்', 'பூராடம்', 'உத்திராடம்', 'திருவோணம்', 'அவிட்டம்', 'சதயம்',
  'பூரட்டாதி', 'உத்திரட்டாதி', 'ரேவதி'];
const YOGA = ['விஷ்கம்பம்', 'ப்ரீதி', 'ஆயுஷ்மான்', 'சௌபாக்கியம்', 'சோபனம்', 'அதிகண்டம்', 'சுகர்மம்',
  'திருதி', 'சூலம்', 'கண்டம்', 'விருத்தி', 'துருவம்', 'வியாகாதம்', 'ஹர்ஷணம்', 'வஜ்ரம்', 'சித்தி',
  'வியதிபாதம்', 'வரியான்', 'பரிகம்', 'சிவம்', 'சித்தம்', 'சாத்தியம்', 'சுபம்', 'சுப்பிரம்',
  'பிராம்மியம்', 'ஐந்திரம்', 'வைதிருதி'];
const KARANA7 = ['பவம்', 'பாலவம்', 'கௌலவம்', 'தைதுலம்', 'கரசை', 'வணிசை', 'பத்திரை'];
const karanaName = (k) => k === 0 ? 'கிம்ஸ்துக்னம்' : k === 57 ? 'சகுனி' : k === 58 ? 'சதுஷ்பாதம்'
  : k === 59 ? 'நாகவம்' : KARANA7[(k - 1) % 7];
const RASI = ['மேஷம்', 'ரிஷபம்', 'மிதுனம்', 'கடகம்', 'சிம்மம்', 'கன்னி', 'துலாம்', 'விருச்சிகம்',
  'தனுசு', 'மகரம்', 'கும்பம்', 'மீனம்'];
const TMONTH = ['சித்திரை', 'வைகாசி', 'ஆனி', 'ஆடி', 'ஆவணி', 'புரட்டாசி', 'ஐப்பசி', 'கார்த்திகை',
  'மார்கழி', 'தை', 'மாசி', 'பங்குனி'];
const WEEK = ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'];
const WEEK_FULL = ['ஞாயிற்றுக்கிழமை', 'திங்கட்கிழமை', 'செவ்வாய்க்கிழமை', 'புதன்கிழமை', 'வியாழக்கிழமை',
  'வெள்ளிக்கிழமை', 'சனிக்கிழமை'];
const WEEK_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MON_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const YEARS = ['பிரபவ', 'விபவ', 'சுக்ல', 'பிரமோதூத', 'பிரசோற்பத்தி', 'ஆங்கீரஸ', 'ஸ்ரீமுக', 'பவ', 'யுவ',
  'தாது', 'ஈஸ்வர', 'வெகுதான்ய', 'பிரமாதி', 'விக்கிரம', 'விஷு', 'சித்திரபானு', 'சுபானு', 'தாரண',
  'பார்த்திப', 'விய', 'சர்வசித்து', 'சர்வதாரி', 'விரோதி', 'விக்ருதி', 'கர', 'நந்தன', 'விஜய', 'ஜய',
  'மன்மத', 'துன்முகி', 'ஹேவிளம்பி', 'விளம்பி', 'விகாரி', 'சார்வரி', 'பிலவ', 'சுபகிருது', 'சோபகிருது',
  'குரோதி', 'விசுவாவசு', 'பராபவ', 'பிலவங்க', 'கீலக', 'சௌமிய', 'சாதாரண', 'விரோதகிருது', 'பரிதாபி',
  'பிரமாதீச', 'ஆனந்த', 'ராட்சச', 'நள', 'பிங்கள', 'காளயுக்தி', 'சித்தார்த்தி', 'ரௌத்திரி', 'துன்மதி',
  'துந்துபி', 'ருத்ரோத்காரி', 'ரக்தாட்சி', 'குரோதன', 'அட்சய'];
const HIJRI = ['முஹர்ரம்', 'ஸபர்', 'ரபியுல் அவ்வல்', 'ரபியுல் ஆகிர்', 'ஜமாதுல் அவ்வல்', 'ஜமாதுல் ஆகிர்',
  'ரஜப்', 'ஷஅபான்', 'ரமலான்', 'ஷவ்வால்', 'துல்கஅதா', 'துல்ஹஜ்'];
const SAKA = ['சைத்ரம்', 'வைசாகம்', 'ஜ்யேஷ்டம்', 'ஆஷாடம்', 'ஸ்ராவணம்', 'பாத்ரபதம்', 'ஆஸ்வினம்',
  'கார்த்திகம்', 'மார்கசீர்ஷம்', 'புஷ்யம்', 'மாகம்', 'பால்குனம்'];
const RUTHU = ['வசந்த', 'கிரீஷ்ம', 'வர்ஷ', 'சரத்', 'ஹேமந்த', 'சிசிர'];
const SEASON = ['இளவேனில்', 'முதுவேனில்', 'கார்', 'கூதிர்', 'முன்பனி', 'பின்பனி'];

// Fixed day-time tables used by Tamil calendars (Sun..Sat).
const RAHU = ['4:30 - 6:00', '7:30 - 9:00', '3:00 - 4:30', '12:00 - 1:30', '1:30 - 3:00', '10:30 - 12:00', '9:00 - 10:30'];
const YAMA = ['12:00 - 1:30', '10:30 - 12:00', '9:00 - 10:30', '7:30 - 9:00', '6:00 - 7:30', '3:00 - 4:30', '1:30 - 3:00'];
const KULI = ['3:00 - 4:30', '1:30 - 3:00', '12:00 - 1:30', '10:30 - 12:00', '9:00 - 10:30', '7:30 - 9:00', '6:00 - 7:30'];
const SOOLAM = [['மேற்கு', 'வெல்லம்'], ['கிழக்கு', 'தயிர்'], ['வடக்கு', 'பால்'], ['வடக்கு', 'பால்'],
  ['தெற்கு', 'தைலம்'], ['மேற்கு', 'வெல்லம்'], ['கிழக்கு', 'தயிர்']];

let cur;      // {y, m, d}
let cityName = 'சென்னை';

const pad = (n) => String(n).padStart(2, '0');
const istParts = (ms) => { const x = new Date(ms + A.IST); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), mi: x.getUTCMinutes() }; };
const todayIST = () => { const p = istParts(Date.now()); return { y: p.y, m: p.m, d: p.d }; };
const shift = (c, n) => { const x = new Date(Date.UTC(c.y, c.m - 1, c.d + n)); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; };

function clock(ms) {
  const p = istParts(Math.round(ms / 60000) * 60000);
  const h12 = p.h % 12 || 12;
  return `${h12}:${pad(p.mi)}`;
}
const GMONTH = ['ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்',
  'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'];

// "மாலை 6:29" / "நாளை அதிகாலை 2:10"
function when(ms) {
  const p = istParts(Math.round(ms / 60000) * 60000);
  const part = p.h < 6 ? 'அதிகாலை' : p.h < 12 ? 'காலை' : p.h < 16 ? 'மதியம்' : p.h < 19 ? 'மாலை' : 'இரவு';
  const nextDay = Date.UTC(p.y, p.m - 1, p.d) > Date.UTC(cur.y, cur.m - 1, cur.d);
  return `<span class="tp">${nextDay ? 'நாளை ' : ''}${part}</span> ${clock(ms)}`;
}
const till = (s, nextRise) => (s.end >= nextRise ? '<span class="tp">நாள் முழுவதும்</span>' : `${when(s.end)} வரை`);

// One panchangam tile: current value + end time, then what follows.
function tile(label, list, name, nextRise) {
  const [first, ...rest] = list;
  const then = rest.map((s) => `<b>${name(s.idx)}</b> ${s.end < nextRise ? `${when(s.end).replace(/<[^>]+>/g, '')} வரை` : ''}`).join(', ');
  return `<div class="card tile"><div class="lbl">${label}</div>`
    + `<div class="main"><span class="name">${name(first.idx)}</span><span class="till">${till(first, nextRise)}</span></div>`
    + `<div class="then">${then ? `பின்பு ${then}` : '&nbsp;'}</div></div>`;
}
// Short text form for small boxes: "கடகம் காலை 9:13 வரை, பின்பு சிம்மம்"
function short(list, name, nextRise) {
  return list.map((s, i) => (i ? 'பின்பு ' : '') + `<b>${name(s.idx)}</b>`
    + (s.end < nextRise && i < list.length - 1 ? ` ${when(s.end).replace(/<[^>]+>/g, '')} வரை` : '')).join(', ');
}

function specialDays(p, tm) {
  const out = [];
  const t = p.tithi[0].idx, n = p.nakshatra[0].idx;
  if (tm.day === 1) out.push(tm.month === 0 ? 'தமிழ்ப் புத்தாண்டு' : tm.month === 9 ? 'தைப் பொங்கல்' : `${TMONTH[tm.month]} மாதப் பிறப்பு`);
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


function render() {
  const { y, m, d } = cur;
  const [lat, lon] = CITIES[cityName];
  const p = A.panchangam(y, m, d, { lat, lon });
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const tm = { month: p.tamilMonth, day: p.tamilDay };
  const noon = Date.UTC(y, m - 1, d, 6, 30);
  const nr = p.nextSunrise;

  // Tamil year starts at Chithirai 1; Thai, Masi, Panguni in Jan–Apr belong to the previous year.
  const tYearStart = (tm.month >= 9 && m <= 4) ? y - 1 : y;
  const tYear = YEARS[((tYearStart - 1987) % 60 + 60) % 60];
  const valar = p.tithi[0].idx < 15;
  const rIdx = Math.floor(tm.month / 2);
  const ayanam = tm.month >= 3 && tm.month <= 8 ? 'தட்சிணாயனம்' : 'உத்தராயணம்';

  const parts = (cal, opt, ms = noon) => new Intl.DateTimeFormat(`en-u-ca-${cal}`, { ...opt, timeZone: 'UTC' }).formatToParts(new Date(ms));
  const num = (arr, type) => +arr.find((x) => x.type === type).value.replace(/\D/g, '');
  // Indian moon sighting is usually one day behind the Umm al-Qura (Saudi) calendar.
  const hij = parts('islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }, noon - A.DAY);
  const saka = parts('indian', { day: 'numeric', month: 'numeric', year: 'numeric' });

  const t0 = todayIST();
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t0.y, t0.m - 1, t0.d)) / A.DAY);
  const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / A.DAY) + 1;
  const yearLen = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;

  $('dnum').textContent = d;
  $('rel').textContent = diff === 0 ? 'இன்று' : diff === -1 ? 'நேற்று' : diff === 1 ? 'நாளை' : '';
  $('wday').textContent = WEEK_FULL[wd];
  $('gmonth').textContent = `${GMONTH[m - 1]} ${y}`;
  $('eng').textContent = new Date(noon).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('today').disabled = diff === 0;

  $('tmonth').textContent = TMONTH[tm.month];
  $('tday').textContent = tm.day;
  $('tyear').textContent = `ஸ்ரீ ${tYear} வருடம்`;
  $('paksha').textContent = valar ? 'வளர்பிறை' : 'தேய்பிறை';
  $('ruthu').textContent = `${ayanam} · ${RUTHU[rIdx]} ருது · ${SEASON[rIdx]}`;

  const sp = specialDays(p, tm);
  $('special').hidden = !sp.length;
  $('special').innerHTML = sp.map((s) => `<span>${s}</span>`).join('');

  $('pan').innerHTML = tile('திதி', p.tithi, tithiName, nr)
    + tile('நட்சத்திரம்', p.nakshatra, (i) => NAK[i], nr)
    + tile('யோகம்', p.yoga, (i) => YOGA[i], nr)
    + tile('கரணம்', p.karana, karanaName, nr);

  $('rise').textContent = clock(p.sunrise);
  $('set').textContent = clock(p.sunset);
  $('rahu').textContent = RAHU[wd];
  $('yama').textContent = YAMA[wd];
  $('kuli').textContent = KULI[wd];

  // Chandrashtamam: the rasi for which today's moon is in the 8th house.
  $('info').innerHTML = `<div><span>சந்திரன் ராசி</span><p>${short(p.moonRasi, (i) => RASI[i], nr)}</p></div>`
    + `<div><span>சந்திராஷ்டமம்</span><p>${short(p.moonRasi, (i) => RASI[(i + 5) % 12], nr)}</p></div>`
    + `<div><span>சூலம் · பரிகாரம்</span><p><b>${SOOLAM[wd][0]}</b> · ${SOOLAM[wd][1]}</p></div>`;

  $('other').textContent = `ஹிஜ்ரி: ${HIJRI[num(hij, 'month') - 1]} ${num(hij, 'day')} · சக ${num(saka, 'year')} ${SAKA[num(saka, 'month') - 1]} ${num(saka, 'day')} · ஆண்டின் ${doy}-வது நாள் (மீதம் ${yearLen - doy})`;
  $('pick').value = `${y}-${pad(m)}-${pad(d)}`;
}

function go(c) { cur = c; render(); }

function init() {
  const sel = $('city');
  for (const name of Object.keys(CITIES)) sel.add(new Option(name, name));
  $('prev').onclick = () => go(shift(cur, -1));
  $('next').onclick = () => go(shift(cur, 1));
  $('today').onclick = () => go(todayIST());
  $('pick').onchange = (e) => {
    const [yy, mm, dd] = e.target.value.split('-').map(Number);
    if (yy) go({ y: yy, m: mm, d: dd });
  };
  sel.onchange = () => { cityName = sel.value; chrome.storage.sync.set({ city: cityName }); render(); };
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowLeft') go(shift(cur, -1));
    if (e.key === 'ArrowRight') go(shift(cur, 1));
  });
  chrome.storage.sync.get({ city: 'சென்னை' }, (s) => {
    cityName = CITIES[s.city] ? s.city : 'சென்னை';
    sel.value = cityName;
    go(todayIST());
  });
}
init();
