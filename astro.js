// Tamil panchangam maths — runs fully offline.
// Sun: Meeus ch.25. Moon: Meeus ch.47 (main 59 terms). Sidereal = Lahiri ayanamsa.
// All public times are Unix milliseconds; display is always IST (UTC+5:30).
(function (root) {
  'use strict';
  const R = Math.PI / 180;
  const IST = 5.5 * 3600000;
  const DAY = 86400000;
  const norm = (x) => ((x % 360) + 360) % 360;
  const sin = (d) => Math.sin(d * R);
  const cos = (d) => Math.cos(d * R);

  const jd = (ms) => ms / DAY + 2440587.5;
  const cent = (ms) => (jd(ms) + 69 / 86400 - 2451545) / 36525; // TT, ΔT ≈ 69 s

  function sunTrue(T) {
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M)
      + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
    return { L0, lon: norm(L0 + C) };
  }
  const sunLon = (ms) => norm(sunTrue(cent(ms)).lon - 0.00569); // with aberration

  // D, M, M', F, coefficient (1e-6 deg)
  const MOON = [
    [0,0,1,0,6288774],[2,0,-1,0,1274027],[2,0,0,0,658314],[0,0,2,0,213618],[0,1,0,0,-185116],
    [0,0,0,2,-114332],[2,0,-2,0,58793],[2,-1,-1,0,57066],[2,0,1,0,53322],[2,-1,0,0,45758],
    [0,1,-1,0,-40923],[1,0,0,0,-34720],[0,1,1,0,-30383],[2,0,0,-2,15327],[0,0,1,2,-12528],
    [0,0,1,-2,10980],[4,0,-1,0,10675],[0,0,3,0,10034],[4,0,-2,0,8548],[2,1,-1,0,-7888],
    [2,1,0,0,-6766],[1,0,-1,0,-5163],[1,1,0,0,4987],[2,-1,1,0,4036],[2,0,2,0,3994],
    [4,0,0,0,3861],[2,0,-3,0,3665],[0,1,-2,0,-2689],[2,0,-1,2,-2602],[2,-1,-2,0,2390],
    [1,0,1,0,-2348],[2,-2,0,0,2236],[0,1,2,0,-2120],[0,2,0,0,-2069],[2,-2,-1,0,2048],
    [2,0,1,-2,-1773],[2,0,0,2,-1595],[4,-1,-1,0,1215],[0,0,2,2,-1110],[3,0,-1,0,-892],
    [2,1,1,0,-810],[4,-1,-2,0,759],[0,2,-1,0,-713],[2,2,-1,0,-700],[2,1,-2,0,691],
    [2,-1,0,-2,596],[4,0,1,0,549],[0,0,4,0,537],[4,-1,0,0,520],[1,0,-2,0,-487],
    [2,1,0,-2,-399],[0,0,2,-2,-381],[1,1,1,0,351],[3,0,-2,0,-340],[4,0,-3,0,330],
    [2,-1,2,0,327],[0,2,1,0,-323],[1,1,-1,0,299],[2,0,3,0,294],
  ];
  function moonLon(ms) {
    const T = cent(ms), T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
    const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000;
    const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000;
    const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000;
    const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    let s = 0;
    for (const [d, m, mp, f, c] of MOON) {
      const e = m === 0 ? 1 : (Math.abs(m) === 1 ? E : E * E);
      s += c * e * sin(d * D + m * M + mp * Mp + f * F);
    }
    s += 3958 * sin(119.75 + 131.849 * T) + 1962 * sin(Lp - F) + 318 * sin(53.09 + 479264.29 * T);
    return norm(Lp + s / 1e6);
  }

  const ayanamsa = (ms) => { const T = cent(ms); return 23.85709 + 1.39689 * T + 0.000309 * T * T; };
  const sunSid = (ms) => norm(sunLon(ms) - ayanamsa(ms));
  const moonSid = (ms) => norm(moonLon(ms) - ayanamsa(ms));
  const elong = (ms) => norm(moonLon(ms) - sunLon(ms));
  const yogaAng = (ms) => norm(sunSid(ms) + moonSid(ms));

  // Time when angle fn(t) (always increasing) reaches `target` deg, searching forward from t0.
  function crossing(fn, target, t0) {
    let t = t0;
    for (let i = 0; i < 40; i++) {
      const a = fn(t);
      const rate = norm(fn(t + 3600000) - a) / 3600000; // deg per ms
      let diff = norm(target - a);
      if (i > 0 && diff > 180) diff -= 360;
      const step = diff / rate;
      t += step;
      if (Math.abs(step) < 1000) break;
    }
    return t;
  }

  // Sunrise / sunset (upper limb, refraction) for the IST calendar date.
  function sunEvent(y, m, d, lat, lon, rise) {
    const day0 = Date.UTC(y, m - 1, d); // 00:00 UTC of that date
    let t = day0 + (rise ? 0.25 : 0.75) * DAY - (lon / 15) * 3600000;
    for (let i = 0; i < 3; i++) {
      const T = cent(t);
      const { L0, lon: lam0 } = sunTrue(T);
      const lam = lam0 - 0.00569;
      const eps = 23.439291 - 0.0130042 * T;
      const dec = Math.asin(sin(eps) * sin(lam)) / R;
      const ra = norm(Math.atan2(cos(eps) * sin(lam), cos(lam)) / R);
      let eqt = norm(L0 - 0.0057183 - ra); if (eqt > 180) eqt -= 360; // deg
      const noonMin = 720 - 4 * lon - 4 * eqt;
      const cosH = (sin(-0.833) - sin(lat) * sin(dec)) / (cos(lat) * cos(dec));
      const H = Math.acos(Math.max(-1, Math.min(1, cosH))) / R;
      const ev = noonMin + (rise ? -4 * H : 4 * H);
      t = day0 + ev * 60000;
    }
    return t;
  }

  const TITHI_SPAN = 12, NAK_SPAN = 360 / 27, KARANA_SPAN = 6;

  // All parts (tithi, nakshatra, ...) from start to end, each with its end time.
  function segments(fn, span, start, end) {
    const out = [];
    let t = start;
    for (let k = 0; k < 10; k++) {
      const idx = Math.floor(fn(t + 1000) / span);
      const endT = crossing(fn, norm((idx + 1) * span), t + 1000);
      out.push({ idx, end: endT });
      if (endT >= end) break;
      t = endT;
    }
    return out;
  }

  // Tamil solar month day: month starts on the day the sankranti happens before sunset.
  function tamilMonth(y, m, d, lat, lon) {
    const rasiAtSunset = (dt) => Math.floor(sunSid(sunEvent(dt.y, dt.m, dt.d, lat, lon, false)) / 30);
    const shift = (n) => { const x = new Date(Date.UTC(y, m - 1, d + n)); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; };
    const r = rasiAtSunset(shift(0));
    let back = 0;
    while (back < 33 && rasiAtSunset(shift(-(back + 1))) === r) back++;
    return { month: r, day: back + 1 };
  }

  function panchangam(y, m, d, place) {
    const { lat, lon } = place;
    const rise = sunEvent(y, m, d, lat, lon, true);
    const set = sunEvent(y, m, d, lat, lon, false);
    const nx = new Date(Date.UTC(y, m - 1, d + 1));
    const nextRise = sunEvent(nx.getUTCFullYear(), nx.getUTCMonth() + 1, nx.getUTCDate(), lat, lon, true);
    const tm = tamilMonth(y, m, d, lat, lon);
    return {
      sunrise: rise, sunset: set, nextSunrise: nextRise,
      tithi: segments(elong, TITHI_SPAN, rise, nextRise),
      nakshatra: segments(moonSid, NAK_SPAN, rise, nextRise),
      yoga: segments(yogaAng, NAK_SPAN, rise, nextRise),
      karana: segments(elong, KARANA_SPAN, rise, nextRise),
      moonRasi: segments(moonSid, 30, rise, nextRise),
      tithiAtSunset: Math.floor(elong(set) / TITHI_SPAN),
      sunRasi: Math.floor(sunSid(rise) / 30),
      tamilMonth: tm.month, tamilDay: tm.day,
    };
  }

  // ---- Planets: JPL "Approximate Positions of the Planets" (valid 1800–2050), J2000 ecliptic.
  // [a, e, I, L, long.peri, long.node] and their rates per century.
  const KEPLER = {
    mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
      [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
    venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
      [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
    earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
      [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
    mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
      [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
    jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
      [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
    saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
      [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  };
  function helio(name, T) {
    const [b, r] = KEPLER[name];
    const [a, e, I, L, wb, O] = b.map((v, i) => v + r[i] * T);
    const M = norm(L - wb) * R, w = (wb - O) * R, o = O * R, inc = I * R;
    let E = M + e * Math.sin(M);
    for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(o), so = Math.sin(o), ci = Math.cos(inc);
    return [(cw * co - sw * so * ci) * xp + (-sw * co - cw * so * ci) * yp,
      (cw * so + sw * co * ci) * xp + (-sw * so + cw * co * ci) * yp];
  }
  // Sidereal longitudes of the nine grahas at time ms.
  function grahas(ms) {
    const T = cent(ms), ay = ayanamsa(ms), prec = 1.39689 * T;
    const earth = helio('earth', T);
    const geo = (n) => { const p = helio(n, T); return norm(Math.atan2(p[1] - earth[1], p[0] - earth[0]) / R + prec - ay); };
    const rahu = norm(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T - ay); // mean node
    return { sun: sunSid(ms), moon: moonSid(ms), mars: geo('mars'), mercury: geo('mercury'),
      jupiter: geo('jupiter'), venus: geo('venus'), saturn: geo('saturn'), rahu, ketu: norm(rahu + 180) };
  }

  // Sidereal ascendant (lagnam).
  function lagna(ms, lat, lon) {
    const T = cent(ms);
    const ramc = norm(280.46061837 + 360.98564736629 * (jd(ms) - 2451545) + lon);
    const eps = 23.439291 - 0.0130042 * T;
    const asc = Math.atan2(cos(ramc), -(sin(ramc) * cos(eps) + Math.tan(lat * R) * sin(eps))) / R;
    return norm(asc - ayanamsa(ms));
  }

  // Thiyajyam: 4 nazhigai window starting X/60 into each nakshatra (BPHS table).
  const THYAJYA = [50, 24, 30, 40, 14, 11, 30, 20, 32, 30, 20, 18, 22, 20, 14, 14, 10, 14, 56, 24, 20, 10, 10, 18, 16, 24, 30];
  // map: turns a calculated nakshatra boundary into the printed (Vakya) one; default = calculated.
  function thyajyam(dayStart, dayEnd, map = (x) => x) {
    const out = [];
    const first = Math.floor(moonSid(dayStart) / NAK_SPAN);
    let idx = (first + 25) % 27; // two nakshatras back: printed times can differ by hours
    let start = crossing(moonSid, idx * NAK_SPAN, dayStart - 4 * DAY);
    for (let k = 0; k < 6; k++) {
      const end = crossing(moonSid, norm((idx + 1) * NAK_SPAN), start + 1000);
      const S = map(start), E = map(end);
      const s = S + (THYAJYA[idx] / 60) * (E - S), e = s + (4 / 60) * (E - S);
      if (e > dayStart && s < dayEnd) out.push({ idx, start: s, end: e });
      if (S > dayEnd) break;
      idx = (idx + 1) % 27; start = end;
    }
    return out;
  }

  // Printed (Vakya) calendars give their own end times. Their gap from the calculated time
  // changes slowly, so a few known end times let us map every calculated time to the printed one.
  const KIND = { tithi: [elong, TITHI_SPAN], nak: [moonSid, NAK_SPAN], karana: [elong, KARANA_SPAN], rasi: [moonSid, 30] };
  // Gap (ms) between a printed end time `when` of part `idx` and its calculated end.
  function offset(kind, idx, when) {
    const [fn, span] = KIND[kind];
    return when - crossing(fn, norm((idx + 1) * span), when - DAY);
  }
  // Parts from start to end, with each calculated end time passed through map.
  function mapped(kind, start, end, map) {
    const [fn, span] = KIND[kind];
    const out = [];
    for (const s of segments(fn, span, start - DAY / 2, end + DAY / 2)) {
      const e = map(s.end);
      if (e <= start) continue;
      out.push({ idx: s.idx, end: e });
      if (e >= end) break;
    }
    return out;
  }

  root.Astro = { offset, mapped, panchangam, sunEvent, sunSid, moonSid, elong, grahas, lagna, thyajyam, crossing, IST, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
