// Slipstitch: ties the rules, flight, art, sound and screens together.
import * as THREE from 'three';
import { crossings, reduce, net, evaluate, cyclicReduce, without } from './core/topology.js';
import { FLIGHT, createFlight, stepFlight, forward } from './core/flight.js';
import { poseHoop, makePilot } from './core/autopilot.js';
import { LEVELS, IDS, endlessWave } from './levels.js';
import { createCinch } from './cinch.js';
import { createWorld } from './art/world.js';
import * as Art from './art/actors.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';

const DT = 1 / 60, RIM = 0.35, V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- saved progress ---------- */
LEVELS.forEach((l, i) => { l.par = Math.round(l.par * (i < 5 ? 1.2 : 1.5)); }); // par is measured from a tidy autopilot; people wobble
const KEY = 'slipstitch-1';
let save = { stars: {}, best: 0, muted: false };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
if (!save.stars || typeof save.stars !== 'object') save.stars = {}; save.best = +save.best || 0;
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
const progress = () => Object.fromEntries(Object.entries(save.stars).map(([k, stars]) => [k, { stars }]));
const unlocked = () => { let i = 0; while (i < LEVELS.length - 1 && save.stars[LEVELS[i].id]) i++; return i; };

/* ---------- scene ---------- */
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, 2);
renderer.setPixelRatio(ratio);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);
const world = createWorld(scene, renderer);
const needle = Art.createNeedle(), thread = Art.createThread(2400), home = Art.createHome();
const scissors = Art.createScissors(), charm = Art.createCharm(), burst = Art.createBurst(scene);
scene.add(needle.object, thread.object, home.object, scissors.object, charm.object);
scissors.object.visible = charm.object.visible = false;
// a stitched ring floating ahead shows where the needle is really heading
const aim = new THREE.Group();
for (let i = 0; i < 2; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(i ? .1 : .62, i ? .22 : .78, 28),
    new THREE.MeshBasicMaterial({ color: '#fff3df', transparent: true, opacity: .85, depthTest: false, fog: false }));
  m.renderOrder = 20; aim.add(m);
}
scene.add(aim);
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
canvas.addEventListener('webglcontextlost', () => pause());

/* ---------- sound and screens ---------- */
const sound = createAudio(); sound.setMuted(save.muted);
// the needle sewing behind the menu makes no noise
const audio = new Proxy(sound, { get: (o, k) => S && S.demo && /^(pass|cancel|chew|shoo|snap|bump|cinch|slip|snip)/.test(k) ? () => 0 : typeof o[k] === 'function' ? o[k].bind(o) : o[k] });
const ui = createUI(document.getElementById('ui'), {
  play: i => { audio.unlock(); audio.click(); play(i); },
  endless: () => { audio.unlock(); audio.click(); playEndless(); },
  resume: () => { audio.click(); resume(); },
  restart: () => { audio.click(); restart(); },
  menu: () => { audio.click(); menu(); },
  next: () => { audio.click(); play(Math.min(LEVELS.length - 1, S.index + 1)); },
  mute: m => { save.muted = m; store(); audio.unlock(); audio.setMuted(m); },
  overview: b => { keys.over = b; },
});

/* ---------- input ---------- */
const keys = {}, mouse = { px: 0, py: 0, down: false, seen: false };
const typing = e => e.target.closest && e.target.closest('button,a,input');
addEventListener('keydown', e => {
  audio.unlock();
  if (state !== 'menu' && state !== 'result' && state !== 'pause') {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) act();
    if (e.code === 'KeyR' && !e.repeat && state !== 'cinch') return restart();
    if (e.code === 'Escape' || e.code === 'KeyP') return pause();
  } else if (e.code === 'Escape' && state === 'pause') return resume();
  keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  mouse.seen = true; mouse.px = e.clientX; mouse.py = e.clientY;
});
addEventListener('pointerdown', e => {
  audio.unlock(); if (typing(e)) return;
  if (e.pointerType !== 'touch') { mouse.down = e.button === 0; keys.slow2 = e.button === 2; }
  if (state === 'ready') act();
});
addEventListener('click', e => { if (state === 'cinch' && !typing(e)) act(); });
addEventListener('pointerup', () => { mouse.down = false; keys.slow2 = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; if (state === 'fly') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'fly') pause(); });
function act() { if (state === 'ready') { if (performance.now() - readyAt > 350) launch(); } else if (state === 'cinch' && show.age > .6) show.skip = true; }
const steers = () => { if (S.from && Math.hypot(mouse.px - S.from[0], mouse.py - S.from[1]) > 25) { S.from = null; S.since = S.time; } return !S.from; };
const inp = { x: 0, y: 0, boost: false, brake: false, aim: null };
function readInput() {
  if (S.pilot) return S.pilot(pilotState());
  const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  const ky = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0);
  if (kx || ky) { S.keyboard = true; mouse.moved = false; mouse.travel = 0; } else if (mouse.moved) S.keyboard = false;
  let x = kx, y = ky, byMouse = false;
  const t = ui.touchInput;
  if (t && t.active) { x = t.x; y = t.y; S.from = [mouse.px, mouse.py]; }
  else if (!kx && !ky && !S.keyboard && mouse.seen && steers()) byMouse = true;
  if (byMouse && (!S.mouse || over >= .05)) S.since = S.time; // ease in, also after looking from above
  if (byMouse && !S.mouse && view.grip < .5) { view.yaw = S.flight.yaw; view.pitch = S.flight.pitch; }
  S.mouse = byMouse;
  inp.x = x; inp.y = y; inp.aim = byMouse && over < .05 ? mouseAim(Math.min(1, (S.time - S.since) / .35)) : null;
  inp.boost = !!(keys.Space || mouse.down || (t && t.boost));
  inp.brake = !!(keys.ShiftLeft || keys.ShiftRight || keys.slow2 || (t && t.brake));
  return inp;
}
addEventListener('pointermove', e => { // a nudged desk doesn't take over from the keys, a slow deliberate move does
  if (e.pointerType === 'touch') return;
  if (e.timeStamp - (mouse.when || 0) > 250) mouse.travel = 0;
  mouse.when = e.timeStamp; mouse.travel += Math.abs(e.movementX) + Math.abs(e.movementY); mouse.moved = mouse.travel > 6;
});

/* ---------- mouse steering ----------
   The needle points at whatever is under the pointer. `view` is where the camera faces: it swings after the
   needle, so holding the pointer off centre keeps turning, and the middle of the screen means straight on. */
const view = { yaw: 0, pitch: 0, grip: 0 }, BACK = 10, UP = 4.6, AHEAD = 15, SWING = 2, REACH = 1.7;
const heading = (yaw, pitch, out) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const roomy = () => Math.sqrt(Math.max(1, 1.15 / camera.aspect)); // stand further back on tall screens
const ray = new THREE.Vector3(), ahead = new THREE.Vector3(), side = new THREE.Vector3(), above = new THREE.Vector3(), face = new THREE.Vector3();
/** The pointer as slopes from the middle of the picture. */
function pointer(ease, out) {
  const h = Math.tan(camera.fov * Math.PI / 360);
  out[0] = clamp((mouse.px / (innerWidth || 1) * 2 - 1) * h * camera.aspect, -REACH, REACH) * ease; out[1] = -(mouse.py / (innerHeight || 1) * 2 - 1) * h * ease; return out;
}
const slope = [0, 0], aimAt = [0, 0];
function mouseAim(ease) {
  pointer(ease, slope); heading(view.yaw, view.pitch, face);
  // from the camera, through the pointer, to a point level with the spot the camera looks at; then from the needle to there
  ahead.copy(face).multiplyScalar(AHEAD + BACK * roomy()); ahead.y -= UP; const far = ahead.length(); ahead.divideScalar(far);
  side.crossVectors(ahead, camera.up).normalize(); above.crossVectors(side, ahead);
  ray.copy(ahead).addScaledVector(side, slope[0]).addScaledVector(above, slope[1]).normalize().multiplyScalar(far).addScaledVector(face, -BACK * roomy()); ray.y += UP;
  const sx = Math.sin(view.yaw), cz = Math.cos(view.yaw), on = ray.x * sx + ray.z * cz, least = Math.abs(ray.y) * .15 + .01;
  if (on < least) { ray.x += sx * (least - on); ray.z += cz * (least - on); } // never tip over backwards
  aimAt[0] = Math.atan2(ray.x, ray.z); aimAt[1] = Math.atan2(ray.y, Math.hypot(ray.x, ray.z)); return aimAt;
}
function swingView(dt) {
  const f = S.flight, on = state === 'fly' && S.mouse && !show; view.grip = lerp(view.grip, on ? 1 : 0, 1 - Math.exp(-5 * dt));
  const s = 1 - Math.exp(-(on ? SWING : 7) * dt), d = f.yaw - view.yaw;
  view.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * s; view.pitch = clamp(view.pitch + (f.pitch - view.pitch) * s, -.85, .85);
}

/* ---------- a stitch in progress ---------- */
let state = 'menu', before = 'fly', S = null, show = null;
const attempts = {};
const Z = new THREE.Vector3(0, 0, 1), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q = new THREE.Quaternion();

function clearStage() {
  if (!S) return;
  for (const h of S.hoops) { scene.remove(h.actor.object); later(h.actor); }
  for (const m of S.moths) { scene.remove(m.actor.object); later(m.actor); }
  if (S.endless && S.endless.score > save.best) { save.best = S.endless.score; store(); }
}
const later = a => setTimeout(() => a.dispose(), 400);
function addHoop(def) {
  const actor = Art.createHoop(def), h = { id: def.id, def, actor, R: def.R, kind: def.kind, target: def.target, p: [...def.p], n: [...def.n], phase: 0, still: false };
  scene.add(actor.object); placeHoop(h); return h;
}
function placeHoop(h, off) {
  h.actor.object.position.set(h.p[0], h.p[1], h.p[2]); if (off) h.actor.object.position.add(tmp.set(off[0], off[1], off[2]));
  h.actor.object.quaternion.setFromUnitVectors(Z, tmp.set(h.n[0], h.n[1], h.n[2]));
}
function setup(level, extra = {}) {
  clearStage();
  S = { level, index: LEVELS.indexOf(level), hoops: [], moths: [], endless: null, pilot: null, ...extra };
  S.hoops = level.hoops.map(addHoop);
  for (let i = 0; i < (level.moths || 0); i++) S.moths.push(addMoth(i));
  world.setMood(level.mood || 'day'); audio.music(level.mood || 'day');
  begin();
}
function begin() {
  const { home: hm } = S.level;
  Object.assign(S, { from: null, since: 0, mouse: false, flight: createFlight(hm.p, hm.dir), pts: [[...hm.p]], word: [], shown: [], used: 0, time: 0, armed: false, bumpT: 0, danger: 0, keyboard: false, accum: 0 });
  S.prev = [...hm.p]; S.last = [...hm.p]; S.drawn = [...hm.p];
  thread.reset(); thread.push(V(hm.p)); thread.object.visible = true;
  home.object.position.set(...hm.p); home.object.visible = true; home.setReady(false);
  needle.object.visible = true; charm.object.visible = scissors.object.visible = false;
  for (const h of S.hoops) { h.actor.setState('idle'); h.still = false; placeHoop(h); }
  show = null; sound.chew(false);
  for (const m of S.moths) resetMoth(m);
  view.yaw = S.flight.yaw; view.pitch = S.flight.pitch; view.grip = 0; S.turned = forward(S.flight);
  camInit = true;
}
let readyAt = 0;
function ready() { state = 'ready'; readyAt = performance.now(); }
function launch() { state = 'fly'; S.time = 0; S.from = [mouse.px, mouse.py]; } // the pointer steers once it has moved off the start button
const pilotState = () => ({ ...S.flight, hoops: S.hoops, used: S.used });

function play(i, opt = {}) {
  setup(LEVELS[i]); ui.showHud(LEVELS[i]);
  if (opt.bot) S.pilot = makePilot(LEVELS[i]);
  if (opt.calm) for (const m of S.moths) m.mode = 'off';
  ready();
}
function playEndless() {
  const w = endlessWave(1, Math.random);
  setup({ ...w, id: 'endless', name: 'Free stitch', goal: {}, par: 0, mood: 'dusk' }, { endless: { wave: 1, score: 0, clock: 75, streak: 0 } });
  ui.showHud({ endless: true }); ready();
}
function restart() {
  if (!S) return;
  if (S.endless) return playEndless();
  if (state === 'fly' && S.used > 25) attempts[S.level.id] = (attempts[S.level.id] || 0) + 1;
  const bot = S.pilot; ui.showHud(S.level); begin(); if (bot) S.pilot = makePilot(S.level); ready();
}
function pause() { if (state !== 'fly' && state !== 'ready') return; before = state; state = 'pause'; ui.showPause(); }
function resume() { if (state !== 'pause') return; state = before; if (state === 'fly') S.from = [mouse.px, mouse.py]; ui.showHud(S.endless ? { endless: true, resume: true } : { ...S.level, resume: true }); }
function menu() {
  // behind the menu the needle sews a level by itself
  const pick = Math.min(LEVELS.length - 1, Math.max(2, unlocked()));
  const i = LEVELS[pick].goal && !LEVELS[pick].pin ? pick : 2;
  setup(LEVELS[i]); S.pilot = makePilot(LEVELS[i]); S.demo = true; state = 'menu'; audio.music('day');
  ui.showMenu({ levels: LEVELS, progress: progress(), unlocked: unlocked(), best: save.best, muted: save.muted });
}

/* ---------- moths ---------- */
function addMoth(i) { const actor = Art.createMoth(); scene.add(actor.object); const m = { actor, i, p: [0,0,0], v: [0,0,0] }; resetMoth(m); return m; }
function resetMoth(m) { m.mode = 'wait'; m.t = 5 + m.i * 7; m.chew = 0; m.at = -1; m.actor.object.visible = false; }
function stepMoth(m, dt) {
  const np = S.flight.p;
  const go = (to, speed) => {
    const d = dist(m.p, to) || 1, w = 1 - Math.exp(-2.5 * dt);
    for (let k = 0; k < 3; k++) { m.v[k] += ((to[k] - m.p[k]) / d * speed + Math.sin(S.time * (3 + k) + m.i * 2 + k) * 2 - m.v[k]) * w; m.p[k] += m.v[k] * dt; }
    return d;
  };
  if (m.mode === 'wait') {
    m.t -= dt;
    if (m.t <= 0 && S.used > 55 + m.i * 25) {
      const a = Math.random() * 6.28; m.p = [Math.cos(a) * 70, 20 + Math.random() * 20, Math.sin(a) * 70]; m.v = [0,0,0]; m.mode = 'fly'; m.at = -1; m.actor.object.visible = true;
    }
  } else if (m.mode === 'fly') {
    if (m.at < 0) { m.at = 6 + Math.floor(Math.random() * Math.max(1, S.pts.length * .75 - 6)); }
    const to = S.pts[Math.min(m.at, S.pts.length - 1)];
    if (go(to, 15) < 1.1) { m.mode = 'chew'; m.chew = 0; m.p = [...to]; if (!S.demo) ui.toast('A moth is on your thread. Fly close to scare it off!', 'moth'); audio.chew(true); }
    if (dist(m.p, np) < 4.5) flee(m);
  } else if (m.mode === 'chew') {
    m.chew += dt / 14; thread.setChew(m.at, Math.min(1, m.chew)); S.danger = Math.max(S.danger, m.chew);
    if (dist(m.p, np) < 6.5) { thread.setChew(m.at, 0); flee(m); }
    else if (m.chew >= 1) { thread.snap(m.at); audio.chew(false); audio.snap(); lose('moth'); }
  } else if (m.mode === 'flee') {
    m.t -= dt; for (let k = 0; k < 3; k++) m.p[k] += m.v[k] * dt; m.v[1] += 6 * dt;
    if (m.t <= 0) { m.mode = 'wait'; m.t = 13 + Math.random() * 6; m.actor.object.visible = false; }
  }
}
function flee(m) {
  const d = dist(m.p, S.flight.p) || 1; for (let k = 0; k < 3; k++) m.v[k] = (m.p[k] - S.flight.p[k]) / d * 26;
  m.mode = 'flee'; m.t = 2.5; m.chew = 0; audio.shoo(); burst.fire(V(m.p), '#e9d9bd', 18);
  if (!S.moths.some(o => o.mode === 'chew')) audio.chew(false);
}

/* ---------- flying ---------- */
function tick() {
  S.time += DT; S.danger = 0; S.turned = forward(S.flight);
  const f = S.flight; S.prev[0] = f.p[0]; S.prev[1] = f.p[1]; S.prev[2] = f.p[2];
  for (const h of S.hoops) if (h.def.motion) {
    if (!h.still) { const lim = h.R + 1.5; h.still = S.pts.some(p => dist(p, h.p) < lim) || dist(f.p, h.p) < lim; }
    if (!h.still) { h.phase += DT; const o = poseHoop(h.def, h.phase); h.p = o.p; h.n = o.n; placeHoop(h); }
  }
  stepFlight(f, readInput(), DT); bump(f);
  for (const l of crossings(S.last, f.p, S.hoops)) pass(l);
  const moved = dist(S.last, f.p); S.used += moved; S.last[0] = f.p[0]; S.last[1] = f.p[1]; S.last[2] = f.p[2];
  if (dist(S.pts[S.pts.length - 1], f.p) >= FLIGHT.threadStep) { S.pts.push([...f.p]); thread.push(tmp.set(...f.p)); }
  for (const m of S.moths) if (state === 'fly' || S.demo) stepMoth(m, DT);
  if (f !== S.flight || (state !== 'fly' && !S.demo)) return;
  const dh = dist(f.p, S.level.home.p);
  if (!S.armed && dh > FLIGHT.armDistance) { S.armed = true; home.setReady(true); }
  if (S.armed && S.used > 15 && dh < FLIGHT.closeRadius) return close();
  if (S.endless) { S.endless.clock -= DT; if (S.endless.clock <= 0) return endEndless(); }
  if (S.used >= S.level.spool) { audio.snap(); return S.endless ? wipe('Out of thread!') : lose('spool'); }
}
function bump(f) {
  for (const h of S.hoops) {
    const d = [f.p[0]-h.p[0], f.p[1]-h.p[1], f.p[2]-h.p[2]], a = d[0]*h.n[0] + d[1]*h.n[1] + d[2]*h.n[2];
    if (Math.abs(a) > 1) continue;
    const r = [d[0]-a*h.n[0], d[1]-a*h.n[1], d[2]-a*h.n[2]], rl = Math.hypot(...r) || 1;
    const e = [rl - h.R, a], el = Math.hypot(...e), lim = RIM + .45;
    if (el >= lim) continue;
    const k = lim - el, er = (e[0] || .01) / (el || 1); // slide off the rim, to whichever side is nearer
    const push = (Math.sign(er) || 1) * k; for (let i = 0; i < 3; i++) f.p[i] += r[i] / rl * push;
    if (S.time - S.bumpT > .4) { audio.bump(); burst.fire(V(f.p), '#d8b98a', 10); shake = .35; } S.bumpT = S.time;
  }
}
function pass(l) {
  S.word.push(l); const now = reduce(S.word), h = S.hoops.find(o => o.id === l.h);
  h.actor.pulse(l.s); audio.pass(l.h, l.s); shake = Math.max(shake, .12);
  burst.fire(tmp.set(...S.flight.p), h.kind === 'pin' ? '#5b1f3d' : IDS[l.h]?.color || '#fff3df', 16);
  if (now.length < S.shown.length) { ui.cancelFx(l.h); audio.cancel(l.h); }
  S.shown = now; paintHoops();
}
function paintHoops() {
  const n = net(S.word), held = new Set(cyclicReduce(S.word).map(l => l.h));
  for (const h of S.hoops) h.actor.setState(h.kind === 'pin' ? (held.has(h.id) ? 'wrong' : 'idle') : h.target != null && h.target === (n[h.id] || 0) && (h.target || held.size) ? 'ok' : 'idle');
}

/* ---------- pulling tight ---------- */
const topo = hs => hs.map(h => ({ id: h.id, kind: h.kind, target: h.target, p: [...h.p], n: [...h.n], R: h.R }));
function close() {
  for (const l of crossings(S.last, S.level.home.p, S.hoops)) pass(l);
  S.used += dist(S.last, S.level.home.p); S.pts.push([...S.flight.p]); audio.chew(false);
  const hs = topo(S.hoops), result = evaluate(S.word, hs, S.level.goal || {});
  needle.object.visible = aim.visible = false; for (const m of S.moths) m.actor.object.visible = false;
  // which snips to act out: every check that passes, stopping at the first that fails
  const snips = [];
  if (!S.endless && !result.slipped && result.checks.every(c => c.ids || c.ok))
    for (const c of result.checks) if (c.ids) { snips.push(c); if (!c.ok) break; }
  show = { result, snips, age: 0, phase: 'pull', sim: createCinch({ points: S.pts, hoops: hs }), t: 0, a: Math.random() * 6, taut: null, hold: 0, pace: 1 };
  frameShot(S.pts, hs, true); state = S.demo ? 'demo' : 'cinch'; audio.cinchStart(); home.object.visible = false;
}
function frameShot(pts, hs, all) {
  const box = new THREE.Box3(); const ids = show ? show.result.held : [];
  for (const h of hs) if (all || ids.includes(h.id)) box.expandByPoint(tmp.set(...h.p).addScalar(h.R)).expandByPoint(tmp.set(...h.p).addScalar(-h.R));
  if (box.isEmpty()) for (let i = 0; i < pts.length; i += 8) box.expandByPoint(tmp.set(...pts[i]));
  show.c = box.getCenter(new THREE.Vector3()); show.r = clamp(box.getSize(tmp).length() * .5, 9, 60);
}
function drawSim(sim) {
  thread.setCurve(sim.pts, sim.count, true);
  for (const h of S.hoops) placeHoop(h, sim.hoopOffsets && sim.hoopOffsets[h.id]);
  if (charm.object.visible && show.phase !== 'fall') {
    let lo = 0; for (let i = 1; i < sim.count; i++) if (sim.pts[i*3+1] < sim.pts[lo*3+1]) lo = i;
    charm.object.position.set(sim.pts[lo*3], sim.pts[lo*3+1], sim.pts[lo*3+2]); faceCharm(0);
  }
}
function stepShow(dt) {
  const w = show; dt *= w.pace; w.age += dt; w.t += dt;
  if (w.skip) return finish();
  if (w.phase === 'pull') {
    w.sim.step(dt); drawSim(w.sim); if (w.sim.done || w.t > 5) land(w.sim.slipped);
  } else if (w.phase === 'hold') {
    w.sim.step(dt); drawSim(w.sim);
    if (w.t > w.hold) nextSnip();
  } else if (w.phase === 'snip') {
    if (w.t > .42) { w.phase = 'test'; w.t = 0; for (const id of w.cut.ids) S.hoops.find(h => h.id === id).actor.setState('snipped');
      w.sub = createCinch({ points: w.taut.map(p => [...p]), hoops: topo(S.hoops.filter(h => !w.cut.ids.includes(h.id))).map(shift) }); audio.snap(); }
  } else if (w.phase === 'test') {
    w.sub.step(dt); thread.setCurve(w.sub.pts, w.sub.count, true); hangCharm(w.sub, dt);
    if (w.sub.done || w.sub.time > 4) { if (w.sub.slipped) { audio.slip(); thread.object.visible = false; } w.phase = 'after'; w.t = 0; }
  } else if (w.phase === 'after') {
    if (w.sub.slipped) { charm.object.position.y -= dt * (6 + w.t * 40); faceCharm(charm.object.rotation.z + dt * 3); }
    if (w.t > .9) {
      if (!w.cut.ok || !w.snips.length) return finish();
      thread.object.visible = true; charm.object.rotation.z = 0; for (const h of S.hoops) h.actor.setState(w.result.held.includes(h.id) ? 'held' : 'dim'); drawSim(w.sim); nextSnip();
    }
  }
}
const shift = h => { const o = show.sim.hoopOffsets && show.sim.hoopOffsets[h.id]; if (o) for (let i = 0; i < 3; i++) h.p[i] += o[i]; return h; };
// keep the picture's face toward the viewer
const faceCharm = r => { const o = charm.object; o.rotation.set(0, Math.atan2(camera.position.x - o.position.x, camera.position.z - o.position.z), r); };
function hangCharm(sim) { let lo = 0; for (let i = 1; i < sim.count; i++) if (sim.pts[i*3+1] < sim.pts[lo*3+1]) lo = i; charm.object.position.set(sim.pts[lo*3], sim.pts[lo*3+1], sim.pts[lo*3+2]); faceCharm(0); }
function land(slipped) {
  const w = show, r = w.result; w.phase = 'hold'; w.t = 0; w.hold = w.snips.length ? 1.1 : 1.7;
  if (slipped) { audio.slip(); thread.object.visible = false; w.hold = 1; burst.fire(w.c, '#ff3b2f', 14); }
  else {
    audio.cinchEnd(r.tight, r.win || !!w.snips.length); shake = .5;
    for (const h of S.hoops) {
      const held = r.held.includes(h.id); h.actor.setState(held ? (h.kind === 'pin' ? 'wrong' : 'held') : 'dim');
      if (held) burst.fire(tmp2.copy(h.actor.object.position), IDS[h.id]?.color || '#5b1f3d', 26);
    }
    w.taut = []; for (let i = 0; i < w.sim.count; i++) w.taut.push([w.sim.pts[i*3], w.sim.pts[i*3+1], w.sim.pts[i*3+2]]);
    frameShot(w.taut, topo(S.hoops).map(shift), false);
    if (w.snips.length) { charm.object.visible = true; charm.object.rotation.z = 0; }
  }
}
function nextSnip() {
  const w = show, c = w.snips.shift(); if (!c) return finish();
  if (w.cut) w.pace = Math.min(2.6, w.pace + .5); // later snips play faster
  w.cut = c; w.phase = 'snip'; w.t = 0; const h = S.hoops.find(o => o.id === c.ids[0]);
  scissors.object.visible = true; scissors.object.position.copy(h.actor.object.position).addScaledVector(tmp.set(0, 1, 0).applyQuaternion(h.actor.object.quaternion), h.R);
  scissors.object.lookAt(h.actor.object.position); scissors.snip(); audio.snip();
}
function finish() {
  const w = show, r = w.result; show = null; scissors.object.visible = false;
  if (S.demo) { begin(); S.pilot = makePilot(S.level); state = 'menu'; return; }
  if (S.endless) return scoreWave(r);
  if (r.win) win(r); else lose(null, r);
}
function win(result) {
  const { level } = S, stars = S.used <= level.par ? 3 : S.used <= level.par * 1.35 ? 2 : 1;
  if (!S.pilot) { save.stars[level.id] = Math.max(stars, save.stars[level.id] || 0); store(); }
  state = 'result'; audio.win(stars); attempts[level.id] = 0;
  ui.showResult({ win: true, level, result, used: S.used, par: level.par, stars, isLast: S.index >= LEVELS.length - 1, attempts: 0, failReason: null });
}
function lose(failReason, result = null) {
  const { level } = S;
  if (S.demo) { begin(); S.pilot = makePilot(level); return; }
  if (S.endless) return wipe('The moths got it!');
  const n = attempts[level.id] = (attempts[level.id] || 0) + 1;
  state = 'result'; audio.lose(); audio.chew(false);
  ui.showResult({ win: false, level, result, used: S.used, par: level.par, stars: 0, isLast: false, attempts: n, failReason });
}

/* ---------- endless ---------- */
function wipe(text) { ui.toast(text, 'bad'); S.endless.clock -= 8; S.endless.streak = 0; audio.lose(); if (S.endless.clock <= 0) return endEndless(); const k = S.keyboard; begin(); S.keyboard = k; state = 'fly'; }
function scoreWave(r) {
  const e = S.endless, pins = r.checks.some(c => c.type === 'pin' && !c.ok);
  if (r.win) {
    e.streak++; let pts = 0; for (const h of S.hoops) if (r.held.includes(h.id)) pts += 100 * Math.max(1, Math.abs(r.counts[h.id] || 0));
    pts = Math.round(pts * (1 + .25 * (e.streak - 1)) + Math.max(0, S.level.spool - S.used) * .5); e.score += pts; e.wave++;
    const more = Math.max(12, 26 - e.wave); e.clock = Math.min(99, e.clock + more);
    ui.toast(`+${pts}  and ${more} seconds`, 'good'); audio.win(1); nextWave();
  } else { const off = r.checks.find(c => c.type === 'target' && !c.ok), sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
    wipe(pins ? 'Caught on the pins!' : off ? `${IDS[off.id].name} wanted ${sg(off.want)} and got ${sg(off.got)}` : 'It slipped right off!'); }
}
function nextWave() {
  const w = endlessWave(S.endless.wave, Math.random), e = S.endless, k = S.keyboard, moods = ['dusk', 'day', 'night', 'snow'];
  setup({ ...w, id: 'endless', name: 'Free stitch', goal: {}, par: 0, mood: moods[Math.floor((e.wave - 1) / 4) % 4] }, { endless: e }); S.keyboard = k; state = 'fly';
}
function endEndless() {
  const score = S.endless.score; save.best = Math.max(save.best, score); store(); state = 'result'; audio.chew(false); audio.win(1);
  ui.showEndlessResult({ score, best: save.best });
}

/* ---------- camera ---------- */
let camInit = true, shake = 0, over = 0, fov = 62;
const camP = new THREE.Vector3(), look = new THREE.Vector3(), fwd = new THREE.Vector3(), wantP = new THREE.Vector3(), wantL = new THREE.Vector3(), pos = new THREE.Vector3();
function moveCamera(dt, t) {
  let k = 7, wantFov = 62 + (S.flight.speed - FLIGHT.cruise) * .8;
  const tall = Math.max(1, 1.15 / camera.aspect);
  if (show) {
    const a = show.a + show.age * (calm ? .05 : .22), r = show.r * (show.phase === 'pull' ? 1.8 : 1.5) * tall + 5;
    wantP.set(show.c.x + Math.cos(a) * r, show.c.y + r * .28, show.c.z + Math.sin(a) * r); wantL.copy(show.c); k = 2.6; wantFov = 50;
  } else if (state === 'ready') {
    const h = S.level.home; pos.set(...h.p); fwd.set(...h.dir).normalize();
    wantP.copy(pos).addScaledVector(fwd, -17 * tall).add(tmp.set(fwd.z, 0, -fwd.x).multiplyScalar(7 + Math.sin(t * .5) * 1.5)); wantP.y += 9; wantL.copy(pos).addScaledVector(fwd, 13); wantL.y += 3.5; k = 3;
  } else {
    const g = view.grip; face.copy(fwd).lerp(heading(view.yaw, view.pitch, tmp), g).normalize();
    wantP.copy(pos).addScaledVector(face, -BACK * roomy()).add(tmp.set(0, UP, 0)); wantL.copy(pos).addScaledVector(face, AHEAD); wantL.y += 1.2 * (1 - g);
    if (state === 'menu') { wantP.addScaledVector(fwd, -8).y += 3; k = 2; }
    if (over > .01) { tmp2.set(Math.cos(t * .15) * 95 * tall, 62, Math.sin(t * .15) * 95 * tall); wantP.lerp(tmp2, over); wantL.lerp(tmp2.set(0, 0, 0), over); k = lerp(k, 5, Math.min(1, over * 3)); }
  }
  // the mouse view already swings smoothly, so the camera locks to it: any lag here would jump when a frame is dropped
  const lock = camInit ? 1 : !show && state === 'fly' ? view.grip ** 3 * Math.max(0, 1 - over / .05) ** 2 : 0; camInit = false;
  camP.lerp(wantP, lerp(1 - Math.exp(-k * dt), 1, lock)); look.lerp(wantL, lerp(1 - Math.exp(-(k + 3) * dt), 1, lock)); camera.position.copy(camP);
  shake = Math.max(0, shake - dt * 1.6); if (!calm && shake) camera.position.add(tmp.set(Math.sin(t * 71), Math.sin(t * 83 + 1), 0).multiplyScalar(shake * .35));
  camera.lookAt(look); fov = lerp(fov, wantFov, 1 - Math.exp(-4 * dt)); if (Math.abs(camera.fov - fov) > .02) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

/** The stitched ring: under the pointer when the mouse steers, else straight ahead of the needle. */
function placeAim() {
  if (aim.visible) {
    aim.quaternion.copy(camera.quaternion);
    if (S.mouse && over < .05) { pointer(1, slope); aim.position.set(slope[0], slope[1], -1).multiplyScalar(22).applyQuaternion(camera.quaternion).add(camera.position); }
    else aim.position.copy(pos).addScaledVector(fwd, 20);
  }
  const c = aim.visible && S.mouse && over < .05 ? 'none' : ''; if (canvas.style.cursor !== c) canvas.style.cursor = c;
}

/* ---------- arrows ---------- */
const marks = [];
function mark(p, kind, id, color, label, onlyOff) {
  tmp.set(p[0], p[1], p[2]).project(camera); const behind = tmp.z > 1; let x = tmp.x, y = tmp.y; if (behind) { x = x <= 0 ? 1 : -1; y = 0; } // turn, never dive, to face what is behind you
  const on = !behind && Math.abs(x) < .94 && Math.abs(y) < .9; if (on && onlyOff) return;
  if (!on) { const m = Math.max(Math.abs(x), Math.abs(y)) || 1; x = x / m * .9; y = y / m * .82; }
  marks.push({ x: (x + 1) / 2 * innerWidth, y: (1 - y) / 2 * innerHeight, on, angle: Math.atan2(-y * innerHeight, x * innerWidth), kind, id, color, label });
}
function markers() {
  marks.length = 0;
  if (state === 'fly' && over < .5) {
    const n = net(S.word); let left = 0;
    for (const h of S.hoops) if (h.kind === 'hoop' && (h.target == null ? !S.shown.some(l => l.h === h.id) : (n[h.id] || 0) !== h.target)) { left++; mark(h.p, 'hoop', h.id, IDS[h.id]?.color, '', true); }
    if (S.armed) mark(S.level.home.p, 'home', 'home', '#ff3b2f', left ? '' : 'Home', !!left);
    for (const m of S.moths) if (m.mode === 'chew') mark(m.p, 'moth', 'm' + m.i, '#e9d9bd', 'Shoo!', false);
  }
  ui.markers(marks);
}

/* ---------- frame ---------- */
const hud = {};
function frame(dt, t, draw = true) {
  over = lerp(over, (keys.KeyC || keys.over) && state === 'fly' ? 1 : 0, 1 - Math.exp(-5 * dt));
  const flying = state === 'fly' || state === 'menu' || state === 'demo';
  if (flying && !show) {
    S.accum = Math.min(S.accum + dt * lerp(1, .12, over), .1);
    while (S.accum >= DT && !show && (state === 'fly' || state === 'menu')) { S.accum -= DT; tick(); }
  }
  if (show && state !== 'pause') stepShow(Math.min(dt, .05));
  if (!S) return;
  const a = state === 'fly' || state === 'menu' ? clamp(S.accum / DT, 0, 1) : 1, p = S.flight.p;
  pos.set(lerp(S.prev[0], p[0], a), lerp(S.prev[1], p[1], a), lerp(S.prev[2], p[2], a));
  const f = forward(S.flight), g = S.turned; fwd.set(lerp(g[0], f[0], a), lerp(g[1], f[1], a), lerp(g[2], f[2], a)).normalize();
  home.object.visible = !show && state !== 'result' && (state !== 'fly' || S.time > 1.1); // out of the way at launch
  needle.object.position.copy(pos); needle.object.quaternion.setFromUnitVectors(Z, fwd);
  if (!show && state !== 'result' && state !== 'ready') thread.setHead(tmp.copy(pos).addScaledVector(fwd, -1.12));
  needle.update(dt, t, { speed: S.flight.speed, bank: -S.flight.ry / FLIGHT.yawRate, boost: S.flight.speed > 18 });
  aim.visible = state === 'fly' && !show && over < .3;
  const n = net(S.word);
  for (const h of S.hoops) h.actor.update(dt, t, { net: n[h.id] || 0 });
  for (const m of S.moths) if (m.actor.object.visible) { m.actor.object.position.set(m.p[0], m.p[1], m.p[2]); if (m.mode !== 'chew') m.actor.object.lookAt(tmp.set(m.p[0] + m.v[0], m.p[1] + m.v[1] * .3, m.p[2] + m.v[2])); m.actor.update(dt, t, { mode: m.mode === 'wait' ? 'fly' : m.mode, chew: m.chew }); }
  home.update(dt, t); scissors.update(dt, t); charm.update(dt, t); thread.update(dt, t); burst.update(dt);
  if (state !== 'pause') swingView(dt * lerp(1, .12, over)); moveCamera(dt, t); placeAim(); world.update(dt, t, camera);
  const left = 1 - S.used / S.level.spool;
  audio.update(dt, { speed: state === 'fly' ? S.flight.speed : 0, boost: S.flight.speed > 18, tension: state === 'fly' ? clamp(1 - left / .2, 0, 1) : 0 });
  if (state === 'fly' || state === 'ready' || state === 'cinch') {
    Object.assign(hud, { word: S.shown, counts: n, hoops: S.hoops, used: S.used, spool: S.level.spool, moths: S.moths, score: S.endless?.score, time: S.endless?.clock, streak: S.endless?.streak,
      tip: ui.isTouch && S.level.touchTip || S.level.tip, danger: S.danger, ready: state === 'ready', cinch: state === 'cinch' });
    ui.updateHud(hud);
  }
  camera.updateMatrixWorld(); markers();
  if (draw) renderer.render(scene, camera);
}
let last = performance.now(), slow = 0, clock = 0, running = true;
function loop(now) {
  if (!running) return; requestAnimationFrame(loop);
  const real = (now - last) / 1000, dt = Math.min(real, .05); last = now; clock += dt; frame(dt, clock);
  // steady the frame rate on weaker machines by drawing fewer pixels
  slow = lerp(slow, real > .024 && real < .3 ? 1 : 0, .02); if (slow > .6 && ratio > .8) { ratio = Math.max(.75, ratio * .82); renderer.setPixelRatio(ratio); resize(); slow = 0; }
}
menu(); frame(1 / 60, 0); requestAnimationFrame(loop);
document.getElementById('boot').classList.add('gone');

// hooks for the automated playtests in test/
window.__slip = { LEVELS, play, playEndless, launch, menu, pause, get state() { return state; }, get S() { return S; }, get show() { return show; }, renderer, camera, scene, save,
  stop() { running = false; }, step(n, draw) { for (let i = 0; i < n; i++) { clock += DT; frame(DT, clock, false); } if (draw) renderer.render(scene, camera); } };
