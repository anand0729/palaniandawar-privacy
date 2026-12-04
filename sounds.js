// Alert sounds, shared by the Kite panel (content.js) and Settings (options.js). Made in code, no sound files.
globalThis.PalaniSound = (() => {
  const LENGTHS = [2, 3, 5, 10, 15, 20, 30]; // seconds to choose from
  // up / down = notes in Hz · step = gap between notes · dur = note length · every = repeat after (all in seconds)
  // glide = slide from the first note to the second · tones = extra overtones
  const SOUNDS = {
    beep: { name: "Beep", wave: "sine", vol: 0.25, up: [660, 880], down: [660, 440], step: 0.18, dur: 0.17, every: 0.5 },
    bell: { name: "Bell", wave: "sine", vol: 0.25, up: [784, 1047], down: [1047, 784], step: 0.3, dur: 0.95, every: 1.25, tones: [1, 2.76] },
    chime: { name: "Chime", wave: "triangle", vol: 0.3, up: [523, 659, 784], down: [784, 659, 523], step: 0.16, dur: 0.6, every: 1 },
    siren: { name: "Siren", wave: "sawtooth", vol: 0.12, up: [500, 1000], down: [1000, 500], dur: 0.48, every: 0.5, glide: true },
    alarm: { name: "Alarm", wave: "square", vol: 0.1, up: [880, 880, 1175], down: [880, 880, 587], step: 0.12, dur: 0.11, every: 0.5 },
    phone: { name: "Phone ring", wave: "triangle", vol: 0.25, up: [800, 1000, 800, 1000], down: [800, 600, 800, 600], step: 0.1, dur: 0.1, every: 1 },
    ping: { name: "Ping", wave: "sine", vol: 0.3, up: [1320], down: [990], step: 0, dur: 0.7, every: 1, tones: [1, 2] },
    buzzer: { name: "Buzzer", wave: "sawtooth", vol: 0.12, up: [220, 294], down: [220, 165], step: 0.24, dur: 0.22, every: 0.5 },
  };
  let ac = null, out = null;
  const get = (id) => (Object.hasOwn(SOUNDS, id) ? SOUNDS[id] : SOUNDS.beep);
  function ready() { ac ||= new AudioContext(); ac.resume(); }
  function stop() { out?.disconnect(); out = null; }
  function note(s, f, t, f2) {
    for (const m of s.tones || [1]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = s.wave;
      o.frequency.setValueAtTime(f * m, t);
      if (f2) o.frequency.linearRampToValueAtTime(f2 * m, t + s.dur);
      g.gain.setValueAtTime(s.vol / m, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + s.dur);
      o.connect(g).connect(out);
      o.start(t); o.stop(t + s.dur);
    }
  }
  function fill(s, up, t0, secs) {
    const n = up ? s.up : s.down;
    for (let t = 0; !t || t + s.every <= secs + 1e-6; t += s.every) { // at least once
      if (s.glide) note(s, n[0], t0 + t, n[1]);
      else n.forEach((f, i) => note(s, f, t0 + t + i * s.step));
    }
  }
  function begin() { ready(); stop(); out = ac.createGain(); out.connect(ac.destination); } // a new sound replaces the old one
  return {
    LENGTHS, ready, stop,
    list: Object.entries(SOUNDS).map(([id, s]) => [id, s.name]),
    play(id, up, secs) { begin(); fill(get(id), up, ac.currentTime, secs > 0 ? secs : 5); },
    preview(id, secs) { // half up, half down; returns how long it plays
      begin();
      const s = get(id), half = Math.max(secs / 2, s.every), t = ac.currentTime;
      fill(s, true, t, half);
      fill(s, false, t + half, half);
      return half * 2;
    },
  };
})();
