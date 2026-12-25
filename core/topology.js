// The rules of Slipstitch. The thread is a loop in the space around some hoops;
// each pass through a hoop's disc is a letter (hoop id + direction). Two passes
// that are neighbours, same hoop, opposite direction, undo each other. What is
// left when nothing more cancels (a word in a free group) is exactly what the
// thread is holding when it is pulled tight.
// Letter: {h:'A', s:+1|-1}. s=+1 means the needle moved the way hoop.n points.

/** +1/-1 if segment p0->p1 passes through the hoop's disc, else 0. p,n are [x,y,z]. */
export function crossSegment(p0, p1, hoop) {
  const { p: c, n, R } = hoop;
  const d0 = (p0[0]-c[0])*n[0] + (p0[1]-c[1])*n[1] + (p0[2]-c[2])*n[2];
  const d1 = (p1[0]-c[0])*n[0] + (p1[1]-c[1])*n[1] + (p1[2]-c[2])*n[2];
  if ((d0 < 0) === (d1 < 0)) return 0;
  const t = d0 / (d0 - d1);
  let r2 = 0;
  for (let i = 0; i < 3; i++) { const q = p0[i] + (p1[i]-p0[i])*t - c[i]; r2 += q*q; }
  return r2 <= R*R ? (d1 > d0 ? 1 : -1) : 0;
}

/** Letters made by one segment, in order of travel. */
export function crossings(p0, p1, hoops) {
  const out = [];
  for (const h of hoops) {
    const s = crossSegment(p0, p1, h);
    if (!s) continue;
    const a = dot(sub(p0, h.p), h.n), b = dot(sub(p1, h.p), h.n);
    out.push({ h: h.id, s, t: a / (a - b) });
  }
  return out.sort((x, y) => x.t - y.t).map(({ h, s }) => ({ h, s }));
}
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

/** Word of a polyline (array of [x,y,z]); closed adds the last->first segment. */
export function wordOf(points, hoops, closed = true) {
  const w = [];
  for (let i = 1; i < points.length; i++) w.push(...crossings(points[i-1], points[i], hoops));
  if (closed && points.length > 2) w.push(...crossings(points[points.length-1], points[0], hoops));
  return w;
}

/** Cancel neighbouring opposites. */
export function reduce(word) {
  const out = [];
  for (const l of word) {
    const top = out[out.length-1];
    if (top && top.h === l.h && top.s === -l.s) out.pop(); else out.push(l);
  }
  return out;
}
/** Same, for a closed loop: the ends are neighbours too. */
export function cyclicReduce(word) {
  const w = reduce(word);
  let a = 0, b = w.length - 1;
  while (a < b && w[a].h === w[b].h && w[a].s === -w[b].s) { a++; b--; }
  return w.slice(a, b + 1);
}
export function net(word) { const n = {}; for (const l of word) n[l.h] = (n[l.h] || 0) + l.s; return n; }
export const without = (word, ids) => word.filter(l => !ids.includes(l.h));
export const parse = (str) => (str.match(/[A-Z]'?/g) || []).map(x => ({ h: x[0], s: x[1] ? -1 : 1 })); // "AB'A'"
export const show = (word) => word.map(l => l.h + (l.s < 0 ? "'" : '')).join('');

/**
 * Judge a closed loop against a level.
 * hoops: [{id, kind:'hoop'|'pin', target:number|null}]
 * goal: {holds?:bool, fallsWithout?:[[ids]], holdsWithout?:[[ids]]}
 */
export function evaluate(word, hoops, goal = {}) {
  const tight = cyclicReduce(word), counts = net(word);
  const held = [...new Set(tight.map(l => l.h))];
  const checks = [];
  for (const h of hoops) {
    const got = counts[h.id] || 0, isHeld = held.includes(h.id);
    if (h.kind === 'pin') checks.push({ type: 'pin', id: h.id, got, ok: !isHeld });
    else if (h.target != null) checks.push({ type: 'target', id: h.id, got, want: h.target, ok: got === h.target });
  }
  if (goal.holds) checks.push({ type: 'holds', ok: tight.length > 0 });
  for (const ids of goal.fallsWithout || []) checks.push({ type: 'fallsWithout', ids, ok: cyclicReduce(without(word, ids)).length === 0 });
  for (const ids of goal.holdsWithout || []) checks.push({ type: 'holdsWithout', ids, ok: cyclicReduce(without(word, ids)).length > 0 });
  return { win: checks.every(c => c.ok), checks, tight, counts, held, slipped: tight.length === 0,
    phantom: held.filter(id => !counts[id]) };
}
