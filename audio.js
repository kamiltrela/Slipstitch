// Slipstitch sound: everything is synthesised, nothing is loaded.
//
// How it stays cheap: instruments are short modal recordings computed once in JS (a few ms each,
// on first use) and then played as buffer sources, so a note costs a source, a gain and a panner.
// Every hoop owns one note of G major pentatonic and all music is in G, so any pass fits any bar.
//
//   voices -> sfx bus / music layer -> (dry + shared room) -> master -> limiter -> soft ceiling 0.92
//
// createAudio({context, seed}) : both optional. An injected context (e.g. OfflineAudioContext) is never
// resumed or suspended by us; call _tick() yourself to drive the music scheduler there.

const HOOP_NOTE = { A: 67, B: 69, C: 71, D: 74, E: 76 }; // G4 A4 B4 D5 E5
const PIN_NOTE = { P: 51, Q: 49, S: 46 };                // Eb3 Db3 Bb2: deliberately outside the key
const SCALE = [0, 2, 4, 7, 9];                           // steps above G
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const CAP = 64, MUSIC_CAP = 24, LOOKAHEAD = 0.4, TICK_MS = 100;

// ---------------------------------------------------------------- instruments
// partials: [frequency ratio, level, decay seconds at 440 Hz]
const INST = {
  kalimba: { len: 1.9, att: 0.0015, thump: [165, 0.3, 0.03], tick: 0.10, tickLp: 2600,
    p: [[1, 1, 0.62], [1.003, 0.25, 0.8], [2.01, 0.13, 0.3], [3.02, 0.05, 0.16], [5.42, 0.11, 0.07], [8.9, 0.035, 0.03]] },
  box: { len: 2.4, att: 0.0008, thump: [420, 0.05, 0.012], tick: 0.05, tickLp: 7000,
    p: [[1, 1, 0.95], [1.0018, 0.35, 1.2], [2.003, 0.16, 0.55], [3.01, 0.2, 0.32], [5.43, 0.12, 0.16], [8.2, 0.05, 0.07]] },
  felt: { len: 2.6, att: 0.007, thump: [95, 0.2, 0.05], tick: 0.07, tickLp: 700,
    p: [[1, 1, 0.5], [1.0012, 0.5, 0.85], [2.001, 0.46, 0.45], [3.004, 0.17, 0.38], [4.009, 0.09, 0.25], [5.018, 0.045, 0.17], [6.03, 0.02, 0.1]] },
  pin: { len: 1.3, att: 0.003, thump: [80, 0.6, 0.05], tick: 0.16, tickLp: 900,
    p: [[1, 1, 0.13], [1.018, 0.8, 0.16], [1.51, 0.5, 0.1], [2.42, 0.35, 0.09], [3.86, 0.2, 0.05]] },
};

// ---------------------------------------------------------------- music
// chord: [bass, pad notes, extra melody-safe pitch classes come from the pad notes]
const G = [43, [59, 62, 67]], Cx = [48, [59, 64, 67]], Em = [40, [59, 62, 67]], D = [50, [57, 62, 66]], Am = [45, [60, 64, 67]],
  Bm = [47, [57, 62, 66]], GB = [47, [62, 67, 69]], Dsus = [50, [57, 62, 67]], AG = [43, [57, 61, 64]], Em9 = [40, [59, 62, 66]], C69 = [48, [57, 62, 64]];
const MOODS = {
  day: { bpm: 92, beats: 4, swing: 0.06, leadG: 2.1, lead: 'kalimba', arp: 'kalimba', gain: 1, padG: 0.05,
    prog: [[G, Cx, Em, D], [Cx, G, Am, Dsus], [G, GB, Cx, D], [Em, Cx, G, Dsus]],
    arps: [[0, null, 1, 2, null, 1, 2, null], [0, 1, null, 2, null, 3, 1, null], [null, 1, 2, null, 0, null, 2, 1]],
    rhythms: [[0, 1.5, 2.5], [0.5, 1, 2, 3.5], [0, 0.5, 1.5, 3], [1, 1.5, 2.5]], low: 67, high: 84 },
  dusk: { bpm: 70, beats: 4, swing: 0.12, leadG: 1.7, lead: 'felt', arp: 'felt', gain: 1.05, padG: 0.07,
    prog: [[Cx, GB, Am, Em], [Am, D, G, Cx], [Em, C69, G, Dsus], [Cx, D, Em, Bm]],
    arps: [[0, null, 1, null, 2, null, 1, null], [null, null, 1, 2, null, null, 3, null], [0, 1, 2, null, null, null, null, 1]],
    rhythms: [[0, 1.5], [0.5, 1, 2.5], [1, 2, 3], [0, 3, 3.5]], low: 64, high: 81 },
  night: { bpm: 54, beats: 4, swing: 0, leadG: 1.6, lead: 'box', arp: 'felt', gain: 1.0, padG: 0.095,
    prog: [[Em9, Cx, Am, Bm], [Cx, Em, Am, C69], [Am, Em9, Cx, Dsus]],
    arps: [[0, null, null, 2, null, null, 1, null], [null, null, 1, null, null, 2, null, null]],
    rhythms: [[0, 2.5], [1], [0.5, 2], [2, 3]], low: 67, high: 83 },
  snow: { bpm: 88, beats: 3, swing: 0, leadG: 1.35, lead: 'box', arp: 'box', gain: 0.95, padG: 0.05,
    prog: [[G, AG, Em9, Bm], [Cx, GB, Am, Dsus]],
    arps: [[null, 1, null, null, 2, null], [null, null, 1, null, 3, null]],
    rhythms: [[0, 2], [0, 1, 2], [0, 1.5]], low: 71, high: 88,
    // An original waltz for a small music box, with a raised fourth for the cold.
    theme: [[G, [0, 86], [2, 83]], [AG, [0, 85], [1, 88], [2, 81]], [Em9, [0, 83], [1.5, 79], [2, 78]], [Bm, [0, 78], [2, 81]],
      [Cx, [0, 79], [1, 83], [2, 88]], [GB, [0, 86], [2, 79]], [Am, [0, 84], [1, 83], [2, 81]], [Dsus, [0, 76], [1, 81]],
      [Em9, [0, 88], [1, 90], [2, 91]], [Cx, [0, 83], [2, 88]], [G, [0, 86], [1.5, 83], [2, 81]], [AG, [0, 85], [2, 88]],
      [Am, [0, 91], [1, 88], [2, 84]], [Bm, [0, 83], [2, 90]], [Dsus, [0, 81], [1, 86], [2, 88]], [G, [0, 86]]] },
};
const LAYERS = [ // which parts play in an 8-bar section; the plain ones are what keep it from tiring
  { bass: 1, arp: 1, mel: 1 }, { bass: 1, arp: 1, mel: 0 }, { bass: 1, arp: 0, mel: 1 }, { bass: 0, arp: 0, mel: 0.4 }];

export function createAudio({ context = null, seed = 0 } = {}) {
  const injected = !!context;
  let ctx = context, built = false, unlocked = false, muted = false, dead = false, unlockedAt = 0, timer = 0, suspendTimer = 0;
  let rs = (seed || (Math.random() * 4294967296)) >>> 0;
  const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const wall = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isHidden = () => !injected && typeof document !== 'undefined' && document.hidden;

  let master, sfx, dryFx, musicDuck, room, fl; // nodes
  const voices = new Set(); let musicVoices = 0;
  const buffers = new Map();
  const last = {};
  let creak = null, chewWanted = false, chewVoice = null, tuneEnd = 0, lastPass = -1;
  let moodWanted = null, layer = null;

  // ---- buffers ---------------------------------------------------------------
  const buf = (key, make) => { let b = buffers.get(key); if (!b) buffers.set(key, b = make()); return b; };
  function toBuffer(data, peak = 0.9) {
    let m = 1e-9; for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > m) m = a; }
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate), o = b.getChannelData(0), k = peak / m, f = Math.min(1200, data.length >> 2);
    for (let i = 0; i < data.length; i++) o[i] = data[i] * k * Math.min(1, (data.length - 1 - i) / f);
    return b;
  }
  // a decaying sine by recursion: no Math.sin per sample
  function ring(out, f, level, tau, phase = 0, from = 0) {
    const sr = ctx.sampleRate; if (f > sr * 0.42) return;
    const w = 2 * Math.PI * f / sr, r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(w), r2 = r * r;
    let y1 = level * Math.sin(phase - w) / r, y2 = level * Math.sin(phase - 2 * w) / r2;
    const n = Math.min(out.length, from + Math.ceil(tau * 9 * sr));
    for (let i = from; i < n; i++) { const y = c * y1 - r2 * y2; out[i] += y; y2 = y1; y1 = y; }
  }
  const lowpass = (d, f) => { const k = 1 - Math.exp(-2 * Math.PI * f / ctx.sampleRate); let s = 0; for (let i = 0; i < d.length; i++) d[i] = s += k * (d[i] - s); return d; };
  const highpass = (d, f) => { const k = 1 - Math.exp(-2 * Math.PI * f / ctx.sampleRate); let s = 0; for (let i = 0; i < d.length; i++) { s += k * (d[i] - s); d[i] -= s; } return d; };
  const blank = s => new Float32Array(Math.ceil(s * ctx.sampleRate));
  const hiss = s => { const d = blank(s); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; return d; };

  function pluck(name, zone) {
    return buf(name + zone, () => {
      const I = INST[name], f = hz(zone), stretch = clamp(Math.sqrt(440 / f), 0.45, 1.7), out = blank(clamp(I.len * stretch, 0.8, 3));
      for (const [ratio, level, tau] of I.p) ring(out, f * ratio, level, tau * stretch, 0);
      const [tf, tl, tt] = I.thump; ring(out, tf, tl, tt);
      const n = lowpass(hiss(0.05), I.tickLp), sr = ctx.sampleRate;
      for (let i = 0; i < n.length; i++) out[i] += n[i] * I.tick * 3 * Math.exp(-i / (0.006 * sr));
      const a = I.att * sr; for (let i = 0; i < a; i++) out[i] *= i / a;
      return toBuffer(out);
    });
  }
  // the first part of a pluck, backwards: swells up and stops
  function unpluck(name, zone, len) {
    return buf('r' + len + name + zone, () => {
      const s = pluck(name, zone).getChannelData(0), n = Math.floor(len * ctx.sampleRate), o = new Float32Array(n);
      for (let i = 0; i < n; i++) { const u = i / n; o[i] = (s[n - 1 - i] || 0) * u * u; }
      return toBuffer(o);
    });
  }
  // seamless pad: every partial fits the loop a whole number of times
  function padBuf(zone) {
    return buf('pad' + zone, () => {
      const L = 3, o = blank(L), n = o.length, f = hz(zone);
      for (const [h, lv] of [[1, 1], [2, 0.34], [3, 0.13], [4, 0.05]]) for (const d of [-1, 0, 1]) {
        const w = 2 * Math.PI * (Math.round(f * h * L) + d * h) / n, c = 2 * Math.cos(w), ph = rnd() * 6.28;
        const g = lv * (d ? 0.55 : 1); let y1 = g * Math.sin(ph - w), y2 = g * Math.sin(ph - 2 * w);
        for (let i = 0; i < n; i++) { const y = c * y1 - y2; o[i] += y; y2 = y1; y1 = y; }
      }
      let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(o[i]));
      const b = ctx.createBuffer(1, n, ctx.sampleRate), q = b.getChannelData(0); for (let i = 0; i < n; i++) q[i] = o[i] * 0.9 / m;
      return b;
    });
  }
  // noise whose ends are crossfaded so it loops without a seam
  const loopNoise = (key, secs, shape) => buf(key, () => {
    const x = 0.25, d = shape(hiss(secs + x)), n = Math.floor(secs * ctx.sampleRate), f = d.length - n, o = d.slice(0, n);
    for (let i = 0; i < f; i++) { const u = i / f; o[i] = d[i] * Math.sqrt(u) + d[n + i] * Math.sqrt(1 - u); }
    let m = 1e-9; for (const v of o) m = Math.max(m, Math.abs(v));
    const b = ctx.createBuffer(1, n, ctx.sampleRate); b.getChannelData(0).set(o.map(v => v * 0.9 / m)); return b;
  });
  const white = () => loopNoise('white', 1.7, d => d);
  const air = () => loopNoise('air', 4.3, d => { // gusty: slow swell drawn into the noise
    const sr = ctx.sampleRate; lowpass(d, 1800); for (let i = 0; i < d.length; i++) d[i] *= 0.72 + 0.28 * Math.sin(i / sr * 1.46) * Math.sin(i / sr * 3.7 + 1); return d; });
  // cloth: many tiny soft crumples
  const cloth = () => buf('cloth', () => {
    const d = highpass(lowpass(hiss(0.45), 3400), 380), sr = ctx.sampleRate, e = blank(0.45);
    for (let k = 0; k < 26; k++) { const at = Math.floor(rnd() * rnd() * 0.36 * sr), tau = (0.004 + rnd() * 0.022) * sr, a = 0.3 + rnd() * 0.7;
      for (let i = 0; i < tau * 5 && at + i < e.length; i++) e[at + i] += a * Math.min(1, i / (0.002 * sr)) * Math.exp(-i / tau); }
    for (let i = 0; i < d.length; i++) d[i] *= e[i]; return toBuffer(d);
  });
  // taut thread: stick-slip ticks that come faster and ring higher, last part loops
  const creakBuf = () => buf('creak', () => {
    const o = blank(4), sr = ctx.sampleRate; let t = 0;
    while (t < 3.95) {
      const u = 1 - Math.exp(-t / 0.95), rate = 13 + 52 * u, f = 330 + 760 * u, a = (0.4 + 0.6 * rnd()) * (0.55 + 0.45 * u), at = Math.floor(t * sr);
      ring(o, f * (0.97 + 0.06 * rnd()), a, 0.011, 0, at); ring(o, f * 2.37, a * 0.45, 0.006, 0, at); ring(o, f * 0.5, a * 0.5, 0.016, 0, at);
      t += (0.72 + 0.56 * rnd()) / rate;
    }
    return toBuffer(lowpass(o, 3000));
  });
  const nibble = () => buf('nibble', () => {
    const o = blank(1.1), sr = ctx.sampleRate;
    for (let k = 0; k < 9; k++) { if (k === 4 || k === 8) continue; const at = Math.floor((k * 0.12 + rnd() * 0.02) * sr);
      for (let g = 0; g < 4; g++) { const s = at + Math.floor((g * 0.011 + rnd() * 0.005) * sr), f = 900 + rnd() * 1500; ring(o, f, 0.4 + rnd() * 0.5, 0.0035, 0, s); ring(o, f * 0.37, 0.4, 0.007, 0, s); } }
    return toBuffer(lowpass(o, 3800));
  });
  function impulse() {
    const sr = ctx.sampleRate, n = Math.floor(1.5 * sr), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const o = b.getChannelData(c); let s = 0, h = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, k = 0.42 * Math.exp(-t * 2.2) + 0.03; s += k * ((rnd() * 2 - 1) - s); h += 0.02 * (s - h); o[i] = (s - h) * Math.exp(-t * 4.4) * Math.min(1, t / 0.012); }
      let e = 0; for (let i = 0; i < n; i++) e += o[i] * o[i]; const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) o[i] *= k * Math.min(1, (n - i) / 2000); }
    return b;
  }

  // ---- graph -----------------------------------------------------------------
  const gainNode = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  function build() {
    if (built) return;
    const ceil = ctx.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.32 * Math.tanh((a - 0.6) / 0.32)); }
    ceil.curve = curve; ceil.connect(ctx.destination);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.18;
    const trim = gainNode(0.6, ceil); lim.connect(trim); // the compressor adds its own make-up gain; take it back out
    master = gainNode(muted ? 0 : 1, lim);
    room = ctx.createConvolver(); room.normalize = false; room.buffer = impulse(); room.connect(master);
    sfx = gainNode(1, master); sfx.connect(gainNode(0.3, room));
    dryFx = gainNode(1, master);
    const level = gainNode(0.58, master); musicDuck = gainNode(1, level); musicDuck.connect(gainNode(0.26, room));
    built = true;
  }
  // wind and spool hum: started on first flight, then only their gains move
  function buildFlight() {
    const loop = (b, rate) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const w = loop(air(), 1), body = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), hum = loop(padBuf(45), hz(43) / hz(45)), hum5 = loop(padBuf(60), hz(62.12) / hz(60));
    body.type = 'bandpass'; body.Q.value = 0.8; body.frequency.value = 300; high.type = 'highpass'; high.frequency.value = 1500;
    const wg = gainNode(0, dryFx), hg = gainNode(0, dryFx), tg = gainNode(0, sfx), tq = gainNode(0.35, tg), trem = gainNode(1, tg), lfo = ctx.createOscillator(), ld = gainNode(0.3, trem.gain);
    w.connect(body); body.connect(wg); w.connect(high); high.connect(hg); hum.connect(trem); hum5.connect(tq); lfo.frequency.value = 5.2; lfo.connect(ld); lfo.start();
    fl = { body, wg, hg, tg, lfo, hum5, at: -1, wind: 0, hiss: 0, tone: 0, seen: 0, nodes: [w, hum, hum5, lfo] };
  }

  // ---- voices ----------------------------------------------------------------
  const running = () => built && unlocked && !muted && !dead && !isHidden() && (injected || ctx.state === 'running' || wall() - unlockedAt < 1200);
  const now = () => ctx.currentTime;
  function release(v, tau = 0.03) {
    if (!v || v.over) return; v.over = true; const t = now();
    try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, tau); v.src.stop(t + tau * 7); } catch { drop(v); }
  }
  function drop(v) {
    if (!voices.delete(v)) return; if (v.music) musicVoices--;
    for (const n of v.nodes) { try { n.disconnect(); } catch { /* already gone */ } }
  }
  function steal() { // music gives way first, then the oldest sound
    let old = null; for (const v of voices) if (!v.keep) { if (v.music) { old = v; break; } old = old || v; }
    if (old) { try { old.src.stop(); } catch { /* already ended */ } drop(old); }
  }
  // o: t, g, pan, lp, dest, rate, rate2 (glide), dur, att, loop:[a,b], music
  function voice(source, o) {
    if (o.music ? musicVoices >= MUSIC_CAP || voices.size >= CAP - 8 : false) return null;
    if (voices.size >= CAP) steal();
    const t = Math.max(o.t || 0, now()), g = ctx.createGain(), nodes = [source, g], sg = g.gain;
    let head = source;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.5; f.frequency.setValueAtTime(o.lp, t); if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + o.dur); head.connect(f); head = f; nodes.push(f); }
    head.connect(g);
    let tail = g; if (o.pan && ctx.createStereoPanner) { tail = ctx.createStereoPanner(); tail.pan.value = o.pan; g.connect(tail); nodes.push(tail); }
    tail.connect(o.dest || sfx);
    const pr = source.playbackRate || source.frequency; pr.setValueAtTime(o.rate || 1, t); if (o.rate2) pr.exponentialRampToValueAtTime(o.rate2, t + (o.glide || o.dur));
    if (o.att) { sg.setValueAtTime(0, t); sg.linearRampToValueAtTime(o.g, t + o.att); } else sg.setValueAtTime(o.g, t);
    if (o.loop) { source.loop = true; source.loopStart = o.loop[0]; source.loopEnd = o.loop[1]; }
    source.start(t);
    const v = { src: source, g, nodes, music: !!o.music, keep: !!o.keep, over: false };
    if (o.dur) { const rel = o.rel || Math.min(0.08, o.dur * 0.4); sg.setTargetAtTime(0, t + o.dur - rel, rel / 3); source.stop(t + o.dur + rel); }
    voices.add(v); if (v.music) musicVoices++;
    source.onended = () => drop(v);
    return v;
  }
  const play = (b, o) => { const s = ctx.createBufferSource(); s.buffer = b; return voice(s, o); };
  const osc = (type, o) => { const s = ctx.createOscillator(); s.type = type; return voice(s, o); };
  const zoneOf = m => Math.round(m / 5) * 5;
  function note(name, m, o) { const z = zoneOf(m); o.rate = Math.pow(2, (m - z + (rnd() - 0.5) * 0.06) / 12); return play(pluck(name, z), o); }
  function backNote(name, m, len, o) { const z = zoneOf(m), r = Math.pow(2, (m - z) / 12); o.rate = r; if (o.bend) o.rate2 = r * o.bend; o.dur = len / r; o.rel = 0.012; o.glide = o.dur; return play(unpluck(name, z, len), o); }
  function pad(m, o) { const z = zoneOf(m); o.rate = Math.pow(2, (m - z) / 12); o.loop = [0, 3]; return play(padBuf(z), o); }
  function pop(t, g = 0.3) { osc('sine', { t, g, rate: 820, rate2: 210, dur: 0.07, rel: 0.05, att: 0.001 }); play(white(), { t, g: g * 0.25, type: 'bandpass', lp: 1900, dur: 0.014, rel: 0.01, dest: dryFx }); }
  const rustle = (t, g, rate = 1, lp = 0) => play(cloth(), { t, g, rate, lp, pan: rnd() * 0.4 - 0.2 });
  const gate = (k, s) => { const t = now(); if (last[k] !== undefined && t - last[k] < s) return false; last[k] = t; return true; };
  function duck(level, hold, t = now()) { const p = musicDuck.gain; p.cancelScheduledValues(t); p.setTargetAtTime(level, t, 0.07); p.setTargetAtTime(1, t + hold, 0.7); }

  // ---- music scheduler ---------------------------------------------------------
  function startLayer(name) {
    const M = MOODS[name], g = gainNode(0, musicDuck), t = now();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(M.gain, t + 1.2);
    layer = { name, M, g, barAt: t + (stopLayer.at && t - stopLayer.at < 2 ? 0.7 : 0.12), bar: 0, section: 0, q: [], set: null, reg: 74 };
  }
  function stopLayer() {
    if (!layer) return; const L = layer, t = now(); layer = null; stopLayer.at = t; L.q.length = 0;
    L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, 0.45); L.off = t + 3; fading.push(L);
  }
  const fading = [];
  const inKey = (m, pcs) => { for (let d = 0; d < 7; d++) for (const s of [m - d, m + d]) if (pcs.includes(((s % 12) + 12) % 12)) return s; return m; };
  function newSection(L) {
    const M = L.M, k = L.section++; let p; do p = Math.floor(rnd() * LAYERS.length); while (p === L.last || (k < 1 && p === 3)); L.last = p;
    const S = L.set = { on: LAYERS[p], prog: pick(M.prog), arp: pick(M.arps), rh: [pick(M.rhythms), pick(M.rhythms)], step: [], theme: null };
    for (let i = 0; i < 8; i++) S.step.push(pick([-2, -1, -1, 0, 1, 1, 2, 3]));
    if (M.theme && k % 3 !== 2) { S.theme = M.theme; S.vary = k; S.on = { bass: 1, arp: k % 3 ? 1 : 0.4, mel: 1 }; }
    S.bars = S.theme ? 16 : 8;
  }
  function writeBar(L) { // turn one bar into timed events
    const M = L.M, beat = 60 / M.bpm, S = L.set && L.bar < L.set.bars ? L.set : (L.bar = 0, newSection(L), L.set), b = L.bar, on = S.on;
    const ch = S.theme ? S.theme[b][0] : S.prog[b % 4], [bass, tones] = ch, end = b === S.bars - 1, t0 = L.barAt;
    const at = x => t0 + (x + (x % 1 ? M.swing : 0)) * beat + rnd() * 0.012;
    const add = (t, f) => L.q.push({ t, f });
    const barLen = M.beats * beat, dest = L.g;
    for (let i = 0; i < 3; i++) add(t0 + i * 0.02, t => pad(tones[i], { t, g: M.padG, att: barLen * 0.35, dur: barLen * 1.3, rel: barLen * 0.5, pan: (i - 1) * 0.5, dest, music: 1 }));
    if (on.bass) { add(at(0), t => note('felt', bass, { t, g: 0.13, lp: 1300, dest, music: 1 }));
      if (M.beats === 4 && b % 2 && rnd() < 0.6) add(at(2.5), t => note('felt', bass + (rnd() < 0.5 ? 7 : 12), { t, g: 0.08, lp: 1100, dest, music: 1 })); }
    if (on.arp) for (let i = 0; i < S.arp.length; i++) {
      const s = S.arp[i]; if (s === null || rnd() > on.arp * 0.88) continue;
      const m = s < 3 ? tones[s] : tones[0] + 12, g = (M.arp === 'box' ? 0.08 : 0.15 + 0.05 * rnd()) * (i ? 1 : 1.2);
      add(at(i / 2), t => note(M.arp, M.arp === 'box' ? m + 12 : m, { t, g, lp: 2400, pan: -0.35 + 0.2 * s, dest, music: 1 }));
    }
    const sing = (x, m, g) => add(at(x), t => note(M.lead, m, { t, g: g * M.leadG, pan: 0.18, dest, music: 1 }));
    if (S.theme) for (const [x, m] of S.theme[b].slice(1)) {
      if (S.vary && x > 0 && rnd() < 0.12) continue;
      sing(x, m, 0.13 + 0.03 * rnd() + (x ? 0 : 0.02));
      if (S.vary && x === 0 && rnd() < 0.45) sing(x, inKey(m - 8, tones.map(n => n % 12)), 0.06);
      if (S.vary && x > 0 && rnd() < 0.16) sing(x - 0.17, m + 2 - (m % 12 === 4 ? 1 : 0), 0.05);
    } else if (on.mel) {
      const pcs = tones.map(n => n % 12), rh = S.rh[b % 2], shift = b % 4 === 2 ? 2 : 0; let i = b % 2 ? 4 : 0;
      if (b % 4 === 3 || end) sing(0, L.reg = inKey(L.reg - 1, pcs), 0.12);
      else for (const x of rh) {
        if (rnd() > on.mel) { i++; continue; }
        let m = L.reg + (S.step[i++ % 8] * 2) + shift; while (m > M.high) m -= 12; while (m < M.low) m += 12;
        m = x % 2 === 0 ? inKey(m, pcs) : inKey(m, SCALE.map(s => (s + 7) % 12)); L.reg = m; sing(x, m, 0.1 + 0.04 * rnd());
      }
    }
    L.q.sort((a, c) => a.t - c.t); L.barAt += barLen; L.bar++;
  }
  function tick() {
    if (!running()) return;
    const t = now();
    for (let i = fading.length; i--;) if (t > fading[i].off) { fading[i].g.disconnect(); fading.splice(i, 1); }
    if ((layer && layer.name) !== moodWanted) { stopLayer(); if (moodWanted) startLayer(moodWanted); }
    if (layer) {
      const L = layer; if (L.barAt < t - 0.25) { L.q.length = 0; L.barAt = t + 0.1; } // after a long stall, do not cram
      while (L.barAt < t + LOOKAHEAD) writeBar(L);
      while (L.q.length && L.q[0].t < t + LOOKAHEAD) { const e = L.q.shift(); if (e.t > t - 0.06) e.f(e.t); }
    }
    if (chewWanted && !chewVoice) chewVoice = play(nibble(), { g: 0.5, att: 0.05, loop: [0, 1.1], keep: true, pan: 0.15 });
    if (fl && (fl.wind || fl.hiss || fl.tone) && (injected ? t - fl.at : (wall() - fl.seen) / 1000) > 0.45) setFlight(t, 0, 300, 0, 0, 0.2); // game paused: let the air settle
  }
  function setFlight(t, wind, freq, high, tone, tau) {
    fl.wg.gain.setTargetAtTime(wind, t, tau); fl.body.frequency.setTargetAtTime(freq, t, tau); fl.hg.gain.setTargetAtTime(high, t, tau);
    fl.tg.gain.setTargetAtTime(tone, t, tau); fl.lfo.frequency.setTargetAtTime(4 + 60 * tone, t, tau); fl.wind = wind; fl.hiss = high; fl.tone = tone;
  }

  // ---- life cycle ----------------------------------------------------------------
  function sync() { // run only when someone can hear it
    if (injected || !ctx || dead) return;
    clearTimeout(suspendTimer);
    if (unlocked && !muted && !isHidden()) { if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }
    else { const off = () => { const p = ctx.state === 'running' && ctx.suspend(); if (p && p.catch) p.catch(() => {}); }; if (isHidden()) off(); else suspendTimer = setTimeout(off, 220); }
  }
  function prewarm() { // compute the notes players will hear first, one per idle moment
    const hoops = Object.values(HOOP_NOTE), jobs = [cloth, white, air], seen = new Set();
    const add = (f, name, m, len) => { const z = zoneOf(m), k = name + z + (len || ''); if (!seen.has(k)) { seen.add(k); jobs.push(() => f(name, z, len)); } };
    for (const m of hoops) { add(pluck, 'kalimba', m); add(pluck, 'box', m + 12); }
    for (const m of hoops) { add(pluck, 'felt', m - 12); add(unpluck, 'kalimba', m - 12, 0.34); add(unpluck, 'kalimba', m, 0.22); }
    jobs.push(creakBuf, nibble);
    for (const m of [43, 48, 55, 62, 67, 71]) add(pluck, 'felt', m);
    for (const m of [43, 55, 59, 64]) add(z => padBuf(zoneOf(m)), 'pad', m);
    for (const m of Object.values(PIN_NOTE)) add(pluck, 'pin', m);
    const step = () => { if (dead) return; const j = jobs.shift(); if (!j) return; try { j(); } catch { /* made on demand instead */ } setTimeout(step, 12); };
    setTimeout(step, 30);
  }
  function unlock() {
    if (dead) return;
    if (!ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) { dead = true; return; }
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch { try { ctx = new AC(); } catch { dead = true; return; } }
    }
    if (!built) {
      build(); unlockedAt = wall();
      if (!injected) { timer = setInterval(safe(tick), TICK_MS); prewarm(); if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis); }
    }
    unlocked = true; sync();
  }
  const safe = f => (...a) => { try { return f(...a); } catch { return undefined; } };
  const onVis = safe(sync);
  const sound = f => safe((...a) => running() ? f(now(), ...a) : undefined); // silent and free unless audible

  // ---- the sounds ----------------------------------------------------------------
  const letters = w => (typeof w === 'string' ? (w.match(/[A-Z]['-]?/g) || []) : Array.isArray(w) ? w : [])
    .map(l => typeof l === 'string' ? { h: l[0], s: l[1] ? -1 : 1 } : l).filter(l => l && (HOOP_NOTE[l.h] || PIN_NOTE[l.h]));

  const api = {
    unlock: safe(unlock),
    setMuted: safe(b => { muted = !!b; if (built) master.gain.setTargetAtTime(muted ? 0 : 1, now(), 0.03); if (muted && chewVoice) { release(chewVoice); chewVoice = null; } sync(); }),
    music: safe(m => { moodWanted = MOODS[m] ? m : null; tick(); }),

    /** Call every frame while flying. tension 0..1: 0 = plenty of thread, 1 = spool empty. */
    update: safe((dt, s) => {
      if (!running() || !s) return;
      if (!fl) buildFlight();
      const t = now(); fl.seen = injected ? 0 : wall(); if (t - fl.at < 0.05 && t >= fl.at) return; fl.at = t;
      const v = clamp((s.speed || 0) / 25, 0, 1.3), u = clamp(s.tension || 0, 0, 1);
      const wind = v > 0.02 ? 0.05 + 0.3 * v * v : 0, high = 0.10 * Math.max(0, v - 0.45) + (s.boost ? 0.03 : 0), tone = 0.15 * u * u * (3 - 2 * u);
      if (Math.abs(wind - fl.wind) + Math.abs(high - fl.hiss) + Math.abs(tone - fl.tone) < 0.003) return;
      setFlight(t, wind, 240 + 620 * v, high, tone, 0.12);
    }),

    pass: sound((t, id, sign) => {
      const m = HOOP_NOTE[id], fwd = sign >= 0; if (!gate('pass' + id, 0.03)) return; lastPass = t;
      if (!m) {
        const p = PIN_NOTE[id] || PIN_NOTE.P;
        note('pin', fwd ? p : p - 5, { t, g: fwd ? 0.8 : 0.72, lp: fwd ? 0 : 520 });
        if (!fwd) backNote('pin', p - 5, 0.3, { t, g: 0.3, lp: 700 }); else note('felt', p + 6, { t: t + 0.015, g: 0.13, lp: 700, dur: 0.4, rel: 0.25 });
        return;
      }
      if (fwd) { note('kalimba', m, { t, g: 0.6 }); note('box', m + 12, { t: t + 0.012, g: 0.14, pan: 0.2 }); rustle(t, 0.1, 1.3); }
      else { note('felt', m - 12, { t, g: 0.28, lp: 750 }); backNote('kalimba', m - 12, 0.34, { t: t + 0.03, g: 0.4, lp: 1100 }); rustle(t, 0.1, 0.7, 1200); }
    }),
    /** The note runs backwards, bends away and pops. Waits a beat if a pass sounded this very moment. */
    cancel: sound((t, id) => {
      if (!gate('cancel' + id, 0.03)) return;
      const m = HOOP_NOTE[id], at = t + (t - lastPass < 0.05 ? 0.1 : 0), len = 0.22;
      const n = m || (PIN_NOTE[id] || PIN_NOTE.P) + 12, v = backNote(m ? 'kalimba' : 'pin', n, len, { t: at, g: 0.42, bend: 1.12 });
      const d = v ? len / Math.pow(2, (n - zoneOf(n)) / 12) / 1.06 : len; pop(at + d, 0.36);
      if (m) note('box', m + 24, { t: at + d + 0.02, g: 0.05 });
    }),
    chew: safe(on => { chewWanted = !!on; if (!on && chewVoice) { release(chewVoice, 0.04); chewVoice = null; } else if (on) tick(); }),
    shoo: sound(t => {
      if (!gate('shoo', 0.12)) return;
      for (let i = 0; i < 9; i++) { const k = i / 9; play(cloth(), { t: t + 0.42 * Math.pow(k, 0.85), g: 0.85 * (1 - k * 0.7), rate: 1.7 + k, lp: 2600, dur: 0.05, pan: k * 0.7 }); }
      osc('sine', { t, g: 0.17, att: 0.02, rate: 760, rate2: 1500, dur: 0.16, pan: 0.2 }); osc('sine', { t: t + 0.17, g: 0.12, att: 0.02, rate: 950, rate2: 1750, dur: 0.14, pan: 0.5 });
    }),
    snap: sound(t => {
      if (!gate('snap', 0.1)) return; release(creak); creak = null;
      play(white(), { t, g: 0.5, type: 'bandpass', lp: 2300, q: 0.7, dur: 0.03, rel: 0.024 });
      note('felt', 55, { t, g: 0.5 }); osc('triangle', { t, g: 0.22, rate: 420, rate2: 92, dur: 0.38, rel: 0.3 }); rustle(t + 0.13, 0.25, 0.8);
    }),
    bump: sound(t => { if (!gate('bump', 0.1)) return; osc('sine', { t, g: 0.5, att: 0.003, rate: 170, rate2: 72, dur: 0.18, rel: 0.13 }); note('pin', 55, { t, g: 0.35, lp: 600, dur: 0.16 }); rustle(t, 0.5, 0.75, 1500); }),
    click: sound(t => { if (!gate('click', 0.03)) return; note('pin', 79, { t, g: 0.5, lp: 3200, dur: 0.12, dest: dryFx }); note('kalimba', 79, { t, g: 0.2, dur: 0.18 }); }),

    cinchStart: sound(t => {
      release(creak); duck(0.45, 6);
      creak = play(creakBuf(), { t, g: 0.42, att: 0.12, loop: [2.4, 3.9], keep: true, dur: 12 });
      const s = pad(43, { t, g: 0.13, att: 0.5, dur: 12, keep: true }); // the thread itself, tuning up
      if (s && creak) { const r = s.src.playbackRate; r.cancelScheduledValues(t); r.setValueAtTime(hz(38) / hz(45), t); r.exponentialRampToValueAtTime(hz(50) / hz(45), t + 2.2); creak.mate = s; }
    }),
    /** Plays what is held as a tune. word: evaluate().tight or "AB'". Returns its length in seconds. */
    cinchEnd: sound((t, word, win) => {
      if (creak) { release(creak.mate, 0.05); release(creak, 0.02); creak = null; }
      const w = letters(word).slice(0, 16), n = w.length, step = n ? clamp(2.6 / n, 0.15, 0.26) : 0; let at = t + 0.06;
      pop(t, 0.2); rustle(t, 0.2, 1);
      const pads = (list, when, dur, g) => list.forEach((m, i) => pad(m, { t: when, g, att: 0.12, dur, rel: dur * 0.6, pan: (i - 1) * 0.4 }));
      const strum = (list, when, g) => list.forEach((m, i) => note('felt', m, { t: when + i * 0.028, g: g * (i ? 0.8 : 1), pan: (i / list.length - 0.5) * 0.5 }));
      let sum = 0; for (let i = 0; i < n; i++) sum += w[i + 1] && w[i + 1].h === w[i].h ? step * 0.75 : step; // repeats hurry, changes linger
      if (n) { strum([48, 55, 62], at, 0.2); pads([55, 62, 64], at, sum + 0.5, 0.05); }
      for (let i = 0; i < n; i++) {
        const { h, s } = w[i], m = HOOP_NOTE[h], g = 0.4 + (i % 2 ? 0 : 0.05);
        if (!m) note('pin', PIN_NOTE[h], { t: at, g: 0.5 });
        else if (s > 0) { note('kalimba', m, { t: at, g, pan: 0.15 }); note('box', m + 12, { t: at, g: 0.13, pan: 0.25 }); }
        else { note('felt', m - 12, { t: at, g: g * 0.95, pan: -0.15 }); note('kalimba', m - 12, { t: at, g: g * 0.5, lp: 1400, pan: -0.15 }); }
        at += w[i + 1] && w[i + 1].h === h ? step * 0.75 : step;
      }
      at += n ? 0.08 : 0.02;
      if (win) { strum([43, 50, 59, 62, 67], at, 0.3); pads([55, 59, 62], at, 2.4, 0.075); [79, 86].forEach((m, i) => note('box', m, { t: at + 0.15 + i * 0.09, g: 0.15, pan: 0.3 })); }
      else { strum([45, 52, 60, 67], at, 0.2); pads([57, 60, 64], at, 1.6, 0.05); } // an open question, not a scolding
      tuneEnd = at + 0.5; duck(0.2, at - t + 1.4); return at - t + (win ? 1.6 : 1.1);
    }),
    slip: sound(t => {
      if (!gate('slip', 0.15)) return; if (creak) { release(creak.mate, 0.05); release(creak, 0.04); creak = null; duck(0.6, 1); }
      const a = osc('sine', { t, g: 0.2, att: 0.05, rate: 930, rate2: 250, dur: 0.72, rel: 0.2 }), b = osc('triangle', { t, g: 0.05, att: 0.05, rate: 932, rate2: 251, dur: 0.72, rel: 0.2 });
      const lfo = ctx.createOscillator(), d = gainNode(0, null); lfo.frequency.value = 7.5; d.gain.setValueAtTime(5, t); d.gain.linearRampToValueAtTime(26, t + 0.7); lfo.connect(d);
      if (a) { d.connect(a.src.frequency); a.nodes.push(lfo, d); } if (b) d.connect(b.src.frequency); lfo.start(t); lfo.stop(t + 1);
      play(white(), { t, g: 0.045, att: 0.06, type: 'bandpass', q: 3, lp: 2200, lp2: 600, dur: 0.7 });
      [0, 0.1, 0.17].forEach((x, i) => rustle(t + 0.74 + x, 0.42 - i * 0.12, 0.8 + i * 0.1)); // lands in a little heap
      note('pin', 62, { t: t + 0.75, g: 0.25, lp: 900, dur: 0.16 });
    }),
    snip: sound(t => {
      if (!gate('snip', 0.1)) return;
      play(white(), { t, g: 0.13, att: 0.06, type: 'bandpass', q: 1.6, lp: 2400, lp2: 5200, dur: 0.2 }); // blades sliding
      for (const [f, g, d] of [[2310, 0.16, 0.16], [3470, 0.11, 0.11], [5120, 0.06, 0.07]]) osc('sine', { t: t + 0.2, g, att: 0.001, rate: f, dur: d, rel: d * 0.95 });
      play(white(), { t: t + 0.2, g: 0.5, type: 'bandpass', q: 0.6, lp: 3000, dur: 0.022, rel: 0.018 }); note('pin', 79, { t: t + 0.2, g: 0.3, dur: 0.08 });
    }),
    /** Stars arrive 0.28 s apart, after the cinch tune if it is still playing. Returns the delay in seconds. */
    win: sound((t, stars) => {
      const n = clamp(Math.round(stars ?? 1), 0, 3), t0 = Math.max(t, Math.min(tuneEnd, t + 4)); duck(0.35, t0 - t + 1.6);
      [55, 62, 67].forEach((m, i) => note('felt', m, { t: t0 + i * 0.03, g: 0.24 }));
      for (let i = 0; i < n; i++) { const at = t0 + 0.12 + i * 0.28, m = [79, 83, 86][i]; note('box', m, { t: at, g: 0.36, pan: (i - 1) * 0.35 }); note('kalimba', m - 12, { t: at, g: 0.3, pan: (i - 1) * 0.35 }); }
      if (n === 3) [91, 88, 93, 95, 98].forEach((m, i) => note('box', m, { t: t0 + 0.98 + i * 0.075, g: 0.13 - i * 0.012, pan: 0.5 - i * 0.22 }));
      return t0 - t;
    }),
    lose: sound(t => { duck(0.4, 1.4); if (creak) { release(creak.mate); release(creak); creak = null; } [71, 69, 64].forEach((m, i) => note('felt', m, { t: t + 0.05 + i * 0.24, g: 0.34, lp: 1500 })); pad(52, { t: t + 0.5, g: 0.08, att: 0.15, dur: 1.2, rel: 0.9 }); rustle(t, 0.25, 0.7, 1600); }),

    /** Test hooks. */
    _tick: safe(tick),
    _stats: () => ({ voices: voices.size, musicVoices, buffers: buffers.size, state: ctx ? ctx.state : 'none', layer: layer && layer.name }),
    dispose: safe(() => { dead = true; clearInterval(timer); clearTimeout(suspendTimer); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
      for (const v of [...voices]) { try { v.src.stop(); } catch { /* fine */ } drop(v); } if (fl) for (const n of fl.nodes) { try { n.stop(); } catch { /* fine */ } n.disconnect(); } buffers.clear(); if (ctx && !injected && ctx.close) ctx.close().catch(() => {}); }),
  };
  return api;
}
