// The headless needle: turns a level's solution letters into real flight.
// It plans leg by leg with stepFlight (one leg = one pass, the last leg = home), keeps the few best
// flights so far, and drops any that make a pass nobody asked for, scrape a rim, or drift home too early.
import { FLIGHT, createFlight, forward, stepFlight } from './flight.js';
import { crossSegment, crossings, evaluate, parse, show } from './topology.js';

const DT = 1 / 60, CLEAR = 1.0, HOME_MARGIN = 1.4;
const add = (a, b, k = 1) => [a[0]+b[0]*k, a[1]+b[1]*k, a[2]+b[2]*k];
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0]/l, a[1]/l, a[2]/l]; };
const dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
const clamp1 = v => Math.max(-1, Math.min(1, v));

/** Where a hoop is after `phase` seconds of free motion (the phase clock pauses while thread is near it). */
export function poseHoop(def, phase) {
  const m = def.motion;
  if (!m) return { p: [...def.p], n: [...def.n] };
  const a = unit(m.axis);
  if (m.type === 'bob') return { p: add(def.p, a, m.amp * Math.sin(m.speed * phase)), n: [...def.n] };
  const w = m.speed * phase, c = Math.cos(w), s = Math.sin(w), n = def.n, x = cross(a, n), d = dot(a, n) * (1 - c);
  return { p: [...def.p], n: [0, 1, 2].map(i => n[i]*c + x[i]*s + a[i]*d) };
}

// ---- steering, shared by the planner and the live pilot ----
function frame(n) {
  const u = unit(Math.abs(n[1]) < 0.9 ? cross([0, 1, 0], n) : cross([1, 0, 0], n));
  return [u, cross(n, u)];
}
/** Detour points are stored relative to the gate: `a` along the direction of travel, `r` sideways at angle `q`. */
function place(via, c, g) {
  const [u, v] = frame(g);
  return add(add(add(c, g, via.a), u, via.r * Math.cos(via.q)), v, via.r * Math.sin(via.q));
}
function gateAim(p, c, g) {
  const before = -dot(sub(p, c), g);
  return before > 2.5 ? add(c, g, -Math.min(before - 2.5, before * 0.55)) : add(c, g, 7);
}
function steerTo(s, aim) {
  const d = sub(aim, s.p), flat = Math.hypot(d[0], d[2]);
  let dy = Math.atan2(d[0], d[2]) - s.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (flat < 1.5) dy *= flat / 1.5;
  const max = FLIGHT.maxPitch, dp = Math.max(-max, Math.min(max, Math.atan2(d[1], flat))) - s.pitch;
  const f = forward(s), D = len(d) || 1, off = Math.acos(clamp1(dot(f, d) / D));
  // brake when the target sits inside the circle we could turn at cruising speed
  const brake = off > 0.35 && D / (2 * Math.sin(Math.min(off, Math.PI / 2))) < 9.5;
  return { x: clamp1(-dy * 2.6), y: clamp1(dp * 2.6), boost: false, brake };
}

// ---- planning ----
const VIAS = [[]];
for (const a of [-11, -17]) VIAS.push([{ a, r: 0, q: 0 }]);
for (let i = 0; i < 8; i++) {
  const q = i * Math.PI / 4;
  VIAS.push([{ a: 0, r: 10, q }], [{ a: -12, r: 8, q }]);
}
const WIDE = [...VIAS];
for (let i = 0; i < 8; i++) {
  const q = i * Math.PI / 4;
  WIDE.push([{ a: 3, r: 11, q }, { a: -10, r: 7, q }], [{ a: 9, r: 12, q }, { a: -9, r: 9, q }], [{ a: -4, r: 16, q }], [{ a: -20, r: 12, q }]);
}

function start(level) {
  return { s: createFlight(level.home.p, level.home.dir), len: 0, steps: 0, armed: false, trace: [[...level.home.p]], plan: [],
    hoops: level.hoops.map(h => ({ def: h, id: h.id, R: h.R, ...poseHoop(h, 0), t: 0, still: !h.motion, slack: 0 })) };
}
const copy = st => ({ ...st, s: { ...st.s, p: [...st.s.p] }, trace: st.trace.slice(), plan: st.plan.slice(), hoops: st.hoops.map(h => ({ ...h })) });

/** Thread is only ever added, so once a hoop has thread near it, it stays put for the rest of the flight. */
function moveHoops(hoops, trace, p, dt) {
  for (const h of hoops) {
    if (h.still) continue;
    const near = h.R + 1.5, m = h.def.motion;
    h.slack = Math.min(h.slack, dist(p, h.p) - near);
    if (h.slack <= 0) { // slack = how far the hoop may still travel before the full check is needed again
      let d = dist(p, h.p);
      for (const q of trace) d = Math.min(d, dist(q, h.p));
      h.slack = d - near;
      if (h.slack <= 0) { h.still = true; continue; }
    }
    h.t += dt; Object.assign(h, poseHoop(h.def, h.t));
    if (m.type === 'bob') h.slack -= m.amp * Math.abs(m.speed) * dt;
  }
}

/** Fly one leg from a copy of st. letter null = go home. Returns the new state or null if anything went wrong. */
function flyLeg(from, letter, vias, level, limit) {
  const st = copy(from), { s, hoops, trace } = st, home = level.home.p;
  const target = letter && hoops.find(h => h.id === letter.h);
  const spots = vias.map(v => place(v, target ? target.p : home, target ? target.n.map(x => x * letter.s) : unit(sub(home, s.p))));
  let k = 0;
  st.plan.push({ letter, vias });
  for (let i = 0; i < limit; i++) {
    moveHoops(hoops, trace, s.p, DT);
    if (k < spots.length && dist(s.p, spots[k]) < 4) k++;
    const aim = k < spots.length ? spots[k] : target ? gateAim(s.p, target.p, target.n.map(x => x * letter.s)) : home;
    const p0 = [...s.p];
    stepFlight(s, steerTo(s, aim), DT);
    st.len += dist(p0, s.p); st.steps++; trace.push([...s.p]);
    let done = false;
    for (const h of hoops) {
      const c = crossSegment(p0, s.p, h);
      if (c) {
        if (h !== target || c !== letter.s || done) return null;
        done = true;
      }
      const d = sub(s.p, h.p), al = dot(d, h.n), rad = Math.sqrt(Math.max(0, dot(d, d) - al * al));
      if (Math.hypot(rad - h.R, al) < CLEAR) return null;
    }
    const dh = dist(s.p, home);
    if (dh > FLIGHT.armDistance) st.armed = true;
    if (st.armed && st.len > 15) {
      if (!target) { if (dh < FLIGHT.closeRadius) return crossings(s.p, home, hoops).length ? null : st; }
      else if (dh < FLIGHT.closeRadius + HOME_MARGIN) return null;
    }
    if (len(s.p) > FLIGHT.arena - 1) return null;
    if (done) return st;
  }
  return null;
}

function search(level, letters, vias, width) {
  let beam = [start(level)];
  const legs = [...letters, null];
  legs.forEach((letter, i) => {
    const found = [], next = legs[i + 1];
    for (const st of beam) for (const v of vias) {
      const r = flyLeg(st, letter, v, level, 600);
      if (!r) continue;
      const f = forward(r.s), nh = next && r.hoops.find(h => h.id === next.h);
      const goal = nh ? add(nh.p, nh.n, -8 * next.s) : level.home.p, to = unit(sub(goal, r.s.p));
      r.score = r.len + (letter ? dist(goal, r.s.p) + 6 * (1 - dot(f, to)) : 0);
      found.push(r);
    }
    found.sort((a, b) => a.score - b.score);
    beam = [];
    for (const r of found) {
      if (beam.length >= width) break;
      if (!beam.some(b => dist(b.s.p, r.s.p) < 0.6 && Math.abs(b.len - r.len) < 1.5)) beam.push(r);
    }
  });
  return beam[0] || null;
}

const memo = new WeakMap();
function solve(level) {
  if (memo.has(level)) return memo.get(level);
  const letters = parse(level.solution);
  const best = search(level, letters, VIAS, 4) || search(level, letters, WIDE, 10);
  memo.set(level, best);
  return best;
}

/** Fly the level's solution for real. ok means the flown thread itself wins the level. */
export function flyLevel(level) {
  const st = solve(level);
  if (!st) return { ok: false, length: 0, time: 0, word: [], trace: [], hoops: level.hoops };
  const hoops = st.hoops.map(h => ({ ...h.def, p: h.p, n: h.n })), t = st.trace, word = [];
  for (let i = 1; i < t.length; i++) word.push(...crossings(t[i-1], t[i], hoops));
  word.push(...crossings(t[t.length-1], level.home.p, hoops));
  const length = st.len + dist(t[t.length-1], level.home.p); // the game counts the last bit of thread to the button too
  const ok = show(word) === show(parse(level.solution)) && evaluate(word, level.hoops, level.goal).win && length <= (level.spool ?? Infinity);
  return { ok, length, time: st.steps * DT, word, trace: t, hoops };
}

/**
 * A pilot for the running game: call it once per fixed step, after the hoops have moved and before stepFlight.
 * state = flight state plus {hoops:[{id,p,n,R}]} at their current positions; returns stepFlight input.
 * One pilot flies one attempt; make a new one after a restart. Making it plans the route (a short pause).
 */
export function makePilot(level) {
  const plan = solve(level)?.plan ?? [];
  let leg = 0, k = 0, spots = null, last = null;
  const find = hoops => plan[leg]?.letter && hoops.find(x => x.id === plan[leg].letter.h);
  return state => {
    const hoops = state.hoops || level.hoops;
    let h = find(hoops);
    if (h && last && crossSegment(last, state.p, h) === plan[leg].letter.s) { leg++; k = 0; spots = null; h = find(hoops); }
    last = [...state.p];
    const g = h && h.n.map(x => x * plan[leg].letter.s), home = level.home.p;
    spots ??= (plan[leg]?.vias || []).map(v => place(v, h ? h.p : home, g || unit(sub(home, state.p))));
    if (k < spots.length && dist(state.p, spots[k]) < 4) k++;
    return steerTo(state, k < spots.length ? spots[k] : h ? gateAim(state.p, h.p, g) : home);
  };
}
