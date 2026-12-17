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
    for (let k = 0; k < 6; k++) {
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

  root.Astro = { panchangam, sunEvent, sunSid, moonSid, elong, IST, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
