// The cinch: the player's closed thread pulls tight like elastic around solid hoop rims.
//
// How it stays honest: the curve is a ring of nodes, and a node only ever moves p -> q if the two
// triangles it sweeps, (prev,p,q) and (p,q,next), are not pierced by any rim centreline. That is an
// exact test, whatever the step size, so the thread cannot tunnel through a rim and its reduced
// word (core/topology.js) cannot change. Everything else (springs, damping, contact) is only feel.
import { wordOf, cyclicReduce } from './core/topology.js';

const MAX_N = 320, MIN_N = 96;
const TUBE = 0.35, THREAD = 0.11, CONTACT = TUBE + THREAD;
const SUB = 1 / 960, MAX_DT = 0.05;      // fixed substep; longer frames are clamped, not skipped over
const MAX_MOVE = 0.4, LAY = 0.24, LAY_PUSH = 0.0004;                    // per substep, below the contact radius
const PULL_FROM = 1.45, PULL_BY = 2.2, PULL_TIME = 1.0, SETTLE_TIME = 0.3; // seconds
const FREE_AT = 2.8, SLIP_LEN = 0.45;    // see "stubborn" in step()
const PULL_FRACTION = 0.42, PULL_MAX = 7, RIM_GAP = 1.5;

/**
 * points: [[x,y,z]…] closed polyline, hoops: [{id,p,n,R}] where they are now.
 * step(dt) advances; read pts (xyz × count, closed), hoopOffsets[id] (add to the hoop's p),
 * time, done, slipped. Extra: held (ids), word (what is left, letters), tension 0..1 for sound.
 */
export function createCinch({ points, hoops }) {
  const H = hoops.length;
  const src = points.filter((p, i) => p && isFinite(p[0] + p[1] + p[2]) &&
    !(i && points[i-1] && p[0] === points[i-1][0] && p[1] === points[i-1][1] && p[2] === points[i-1][2]));
  const word = cyclicReduce(wordOf(src, hoops));
  const held = [...new Set(word.map(l => l.h))], empty = word.length === 0;

  // hoop state: centre (moves in the pull phase), normal, radius, offset, pull target
  const C = new Float64Array(H * 3), M = new Float64Array(H * 3), RR = new Float64Array(H);
  const goal = new Float64Array(H * 3), hoopOffsets = {}, offs = [];
  for (let h = 0; h < H; h++) {
    const { p, n, R, id } = hoops[h], l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let k = 0; k < 3; k++) { C[h*3+k] = p[k]; M[h*3+k] = n[k] / l; }
    RR[h] = R;
    offs.push(hoopOffsets[id] = [0, 0, 0]);
  }

  // Does triangle abc touch hoop h's centreline circle?
  function pierced(h, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const o = h * 3, X = C[o], Y = C[o+1], Z = C[o+2], nx = M[o], ny = M[o+1], nz = M[o+2];
    ax -= X; ay -= Y; az -= Z; bx -= X; by -= Y; bz -= Z; cx -= X; cy -= Y; cz -= Z;
    const da = ax*nx + ay*ny + az*nz, db = bx*nx + by*ny + bz*nz, dc = cx*nx + cy*ny + cz*nz;
    const sa = da < 0, sb = db < 0, sc = dc < 0;
    if (sa === sb && sb === sc) return false;
    // the triangle meets the hoop's plane in the segment u-v; the lone corner is on both cut edges
    let lx, ly, lz, dl, mx, my, mz, dm, kx, ky, kz, dk;
    if (sb === sc) { lx=ax; ly=ay; lz=az; dl=da; mx=bx; my=by; mz=bz; dm=db; kx=cx; ky=cy; kz=cz; dk=dc; }
    else if (sa === sc) { lx=bx; ly=by; lz=bz; dl=db; mx=ax; my=ay; mz=az; dm=da; kx=cx; ky=cy; kz=cz; dk=dc; }
    else { lx=cx; ly=cy; lz=cz; dl=dc; mx=ax; my=ay; mz=az; dm=da; kx=bx; ky=by; kz=bz; dk=db; }
    const s = dl / (dl - dm), t = dl / (dl - dk);
    const ux = lx + (mx-lx)*s, uy = ly + (my-ly)*s, uz = lz + (mz-lz)*s;
    const wx = lx + (kx-lx)*t - ux, wy = ly + (ky-ly)*t - uy, wz = lz + (kz-lz)*t - uz;
    const R2 = RR[h] * RR[h], u2 = ux*ux + uy*uy + uz*uz, uw = ux*wx + uy*wy + uz*wz, w2 = wx*wx + wy*wy + wz*wz;
    const inU = u2 <= R2, inV = u2 + 2*uw + w2 <= R2;
    if (inU !== inV) return true;
    if (inU) return false;
    if (w2 < 1e-18) return false;
    const m = -uw / w2;                    // both ends outside: does the chord dip into the disc?
    return m > 0 && m < 1 && u2 + uw * m < R2;
  }
  // distance from a point to hoop h's centreline; leaves the outward direction in gx,gy,gz
  let gx = 0, gy = 0, gz = 0;
  function rim(h, x, y, z) {
    const o = h * 3, nx = M[o], ny = M[o+1], nz = M[o+2];
    x -= C[o]; y -= C[o+1]; z -= C[o+2];
    const a = x*nx + y*ny + z*nz;
    let px = x - a*nx, py = y - a*ny, pz = z - a*nz, r = Math.sqrt(px*px + py*py + pz*pz);
    if (r < 1e-9) { gx = nx; gy = ny; gz = nz; return Math.sqrt(a*a + RR[h]*RR[h]); }
    const f = 1 - RR[h] / r;
    gx = px*f + a*nx; gy = py*f + a*ny; gz = pz*f + a*nz;
    const d = Math.sqrt(gx*gx + gy*gy + gz*gz);
    if (d < 1e-9) { gx = nx; gy = ny; gz = nz; return 0; }
    gx /= d; gy /= d; gz /= d;
    return d;
  }

  const start = resample(src, pierced, H);
  const N = start.length;
  const P = new Float64Array(N * 3), V = new Float64Array(N * 3), W = new Float64Array(N).fill(1); // W[i]: 1/rest share of edge i→i+1
  const near = new Uint8Array(N * H);
  const pts = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) pts[i*3+k] = P[i*3+k] = start[i][k];
  const solid = new Uint8Array(H).fill(1);

  // Move node i to x,y,z if no rim is in the way.
  function move(i, x, y, z) {
    const a = i * 3, b = (i ? i - 1 : N - 1) * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
    const px = P[a], py = P[a+1], pz = P[a+2], bx = P[b], by = P[b+1], bz = P[b+2], cx = P[c], cy = P[c+1], cz = P[c+2];
    for (let h = 0; h < H; h++) if (near[i*H+h] &&
      (pierced(h, bx, by, bz, px, py, pz, x, y, z) || pierced(h, px, py, pz, x, y, z, cx, cy, cz))) return false;
    P[a] = x; P[a+1] = y; P[a+2] = z;
    return true;
  }

  // Every few substeps: which nodes can possibly reach which rim until the next look, and where nodes should gather.
  let top = MAX_MOVE;                        // speed limit until the next look; keeps the reach small and true
  function survey(subs) {
    let v2 = 0;
    for (let a = 0; a < N * 3; a += 3) v2 = Math.max(v2, V[a]*V[a] + V[a+1]*V[a+1] + V[a+2]*V[a+2]);
    top = Math.min(MAX_MOVE, 2 * Math.sqrt(v2) + 0.02);
    for (let i = 0; i < N; i++) {
      const a = i * 3, b = (i ? i - 1 : N - 1) * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
      const e = Math.sqrt(Math.max((P[a]-P[b])**2 + (P[a+1]-P[b+1])**2 + (P[a+2]-P[b+2])**2,
                                   (P[a]-P[c])**2 + (P[a+1]-P[c+1])**2 + (P[a+2]-P[c+2])**2));
      // a node and its neighbours move at most `top` (plus contact pushes) each substep
      const reach = e + CONTACT + 0.5 + subs * 2 * top;
      let dmin = 1e9;
      for (let h = 0; h < H; h++) {
        const o = h * 3, x = P[a]-C[o], y = P[a+1]-C[o+1], z = P[a+2]-C[o+2], far = RR[h] + reach;
        near[i*H+h] = 0;
        if (!solid[h] || x*x + y*y + z*z > far*far) continue;
        const d = rim(h, P[a], P[a+1], P[a+2]);
        if (d < reach) near[i*H+h] = 1;
        if (d < dmin) dmin = d;
      }
      const want = 1 + 3 / (1 + dmin * dmin);
      W[i] += (want - W[i]) * 0.03;
    }
  }
  let tick = 0, time = 0, acc = 0, done = false, length = 0, lastLen = 0, calm = 0, pullAt = -1, freed = false;

  function measure() {
    let l = 0;
    for (let i = 0, a = 0, b = (N-1)*3; i < N; i++, b = a, a += 3)
      l += Math.sqrt((P[a]-P[b])**2 + (P[a+1]-P[b+1])**2 + (P[a+2]-P[b+2])**2);
    return l;
  }

  function substep() {
    // Springs of zero rest length with equal tension everywhere; the slowest wobble of the ring
    // is tuned to `om` rad/s, so every loop, long or short, takes about the same time.
    const om = freed ? 9 : empty ? 2.8 + 0.4 * smooth(time / 1.4) : 3.6 + 6.4 * smooth(time / 1.3);
    // the last moments ease to a stop instead of cutting off
    const rest = pullAt < 0 ? 0 : smooth((time - pullAt - PULL_TIME) / SETTLE_TIME);
    const g = Math.min(0.95, om * SUB * N / (2 * Math.PI)), k = g * g * (1 - rest), drag = (1 - 1.75 * om * SUB) * (1 - 0.05 * rest), visc = 0.16;
    for (let i = 0; i < N; i++) {
      const b = i ? i - 1 : N - 1, c = i + 1 < N ? i + 1 : 0, wb = W[b], wc = W[i], f = 2 * k / (wb + wc);
      for (let q = 0; q < 3; q++) {
        const p = P[i*3+q];
        V[i*3+q] = V[i*3+q] * drag + f * (wb * (P[b*3+q] - p) + wc * (P[c*3+q] - p)) + F[i*3+q] * (1 - rest);
      }
    }
    for (let i = 0; i < N; i++) {            // smooth neighbouring speeds: no buzzing
      const a = i * 3, b = (i ? i - 1 : N - 1) * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
      for (let q = 0; q < 3; q++) V[a+q] += visc * (V[b+q] + V[c+q] - 2 * V[a+q]);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 3;
      let vx = V[a], vy = V[a+1], vz = V[a+2];
      const s2 = vx*vx + vy*vy + vz*vz;
      if (s2 > top * top) { const f = top / Math.sqrt(s2); vx *= f; vy *= f; vz *= f; }
      let x = P[a] + vx, y = P[a+1] + vy, z = P[a+2] + vz, touch = false;
      for (let h = 0; h < H; h++) {
        if (!near[i*H+h]) continue;
        const d = rim(h, x, y, z);
        if (d >= CONTACT) continue;
        const push = Math.min(CONTACT - d, 0.12), vn = vx*gx + vy*gy + vz*gz;
        x += gx * push; y += gy * push; z += gz * push;
        if (vn < 0) { vx -= vn*gx; vy -= vn*gy; vz -= vn*gz; }
        touch = true;
      }
      if (!move(i, x, y, z)) { vx *= 0.2; vy *= 0.2; vz *= 0.2; }
      V[a] = vx; V[a+1] = vy; V[a+2] = vz;
    }
    for (let i = 0; i < N; i++) for (let h = 0; h < H; h++) if (near[i*H+h]) chord(i, h);
  }

  // Keep the straight piece between node i and the next one out of the rim too.
  function chord(i, h) {
    const a = i * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
    const ax = P[a], ay = P[a+1], az = P[a+2], ex = P[c]-ax, ey = P[c+1]-ay, ez = P[c+2]-az;
    const e2 = ex*ex + ey*ey + ez*ez;
    if (e2 < 0.02) return;
    const e = Math.sqrt(e2);
    let t = 0.5, d = rim(h, ax + ex*t, ay + ey*t, az + ez*t);
    if (d > CONTACT + e / 2) return;
    if (e > 0.5) for (let s = 1; s < 8; s++) {
      const u = s / 8, du = rim(h, ax + ex*u, ay + ey*u, az + ez*u);
      if (du < d) { d = du; t = u; }
    }
    d = rim(h, ax + ex*t, ay + ey*t, az + ez*t);
    for (let r = 0; r < 2; r++) {            // slide t to the spot nearest the rim
      t -= d * (gx*ex + gy*ey + gz*ez) / e2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      d = rim(h, ax + ex*t, ay + ey*t, az + ez*t);
    }
    if (d >= CONTACT) return;
    const u = 1 - t, f = Math.min(CONTACT - d, 0.12) / (u*u + t*t), nx = gx, ny = gy, nz = gz;
    slide(i, u * f, nx, ny, nz);
    slide(c / 3, t * f, nx, ny, nz);
  }
  function slide(i, f, nx, ny, nz) {
    const a = i * 3;
    if (!move(i, P[a] + nx*f, P[a+1] + ny*f, P[a+2] + nz*f)) return;
    const vn = V[a]*nx + V[a+1]*ny + V[a+2]*nz;
    if (vn < 0) { V[a] -= vn*nx; V[a+1] -= vn*ny; V[a+2] -= vn*nz; }
  }

  // Threads may cross, but turns resting on the same rim should lie side by side like a coil, not
  // melt into one. Purely a gentle sideways push along the rim; earlier turns sit further along.
  const F = new Float64Array(N * 3), along = new Float64Array(N * 3), arc = new Float64Array(N);
  const onRim = new Uint16Array(N), rimOf = new Uint8Array(N);
  const coils = word.some((l, i) => word.findIndex(m => m.h === l.h) < i);
  function lay() {
    let m = 0, l = 0;
    for (let q = 0; q < N * 3; q++) F[q] *= 0.8;  // eased in and out, so it never buzzes
    for (let i = 0; i < N; i++) {
      const a = i * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
      arc[i] = l;
      l += Math.sqrt((P[a]-P[c])**2 + (P[a+1]-P[c+1])**2 + (P[a+2]-P[c+2])**2);
      for (let h = 0; h < H; h++) {
        if (!near[i*H+h] || rim(h, P[a], P[a+1], P[a+2]) > CONTACT + 0.25) continue;
        const o = h * 3, x = P[a]-C[o], y = P[a+1]-C[o+1], z = P[a+2]-C[o+2];
        let tx = M[o+1]*z - M[o+2]*y, ty = M[o+2]*x - M[o]*z, tz = M[o]*y - M[o+1]*x;
        const tl = Math.sqrt(tx*tx + ty*ty + tz*tz) || 1;
        along[a] = tx / tl; along[a+1] = ty / tl; along[a+2] = tz / tl;
        rimOf[i] = h; onRim[m++] = i;
        break;
      }
    }
    for (let u = 0; u < m; u++) {
      const i = onRim[u], a = i * 3, tx = along[a], ty = along[a+1], tz = along[a+2];
      let sum = 0;
      for (let w = 0; w < m; w += 2) { // every other node is plenty
        const j = onRim[w], b = j * 3;
        if (rimOf[j] !== rimOf[i]) continue;
        const x = P[a]-P[b], y = P[a+1]-P[b+1], z = P[a+2]-P[b+2], s = x*tx + y*ty + z*tz;
        if (s > LAY || s < -LAY) continue;
        const o2 = x*x + y*y + z*z - s*s, da = Math.abs(arc[i] - arc[j]);
        const gap = Math.min(1, Math.min(da, l - da) - 0.8);
        if (o2 > 0.04 || gap <= 0) continue;
        const first = i < j ? s : -s;            // how far ahead the earlier turn is
        const f = (first > 0 ? LAY - first : LAY + first) * (1 - o2 / 0.04) * gap;
        sum += i < j ? f : -f;
      }
      const f = Math.max(-LAY_PUSH, Math.min(LAY_PUSH, sum * LAY_PUSH / 4));
      F[a] += tx * f * 0.2; F[a+1] += ty * f * 0.2; F[a+2] += tz * f * 0.2;
    }
  }

  // ---- drawing the held hoops together ----
  // Distance between two hoops' discs, with their pull targets scaled by s.
  function discGap(i, j, s) {
    let best = 1e9;
    for (let side = 0; side < 2; side++) {
      const a = (side ? j : i) * 3, b = (side ? i : j) * 3, Ra = RR[a/3], Rb = RR[b/3];
      const nx = M[a], ny = M[a+1], nz = M[a+2];
      let ux = Math.abs(nx) < 0.7 ? 0 : -nz, uy = Math.abs(nx) < 0.7 ? nz : 0, uz = Math.abs(nx) < 0.7 ? -ny : nx;
      const ul = Math.sqrt(ux*ux + uy*uy + uz*uz); ux /= ul; uy /= ul; uz /= ul;
      const wx = ny*uz - nz*uy, wy = nz*ux - nx*uz, wz = nx*uy - ny*ux;
      for (let k = 0; k < 32; k++) {
        const co = Math.cos(k * Math.PI / 16) * Ra, si = Math.sin(k * Math.PI / 16) * Ra;
        const x = C[a] + goal[a]*s + ux*co + wx*si - C[b] - goal[b]*s;
        const y = C[a+1] + goal[a+1]*s + uy*co + wy*si - C[b+1] - goal[b+1]*s;
        const z = C[a+2] + goal[a+2]*s + uz*co + wz*si - C[b+2] - goal[b+2]*s;
        const ax = x*M[b] + y*M[b+1] + z*M[b+2], r = Math.sqrt(Math.max(0, x*x + y*y + z*z - ax*ax));
        best = Math.min(best, Math.hypot(ax, Math.max(0, r - Rb)));
      }
    }
    return best;
  }
  function planPull() {
    if (held.length < 2) return;
    let mx = 0, my = 0, mz = 0;
    for (let h = 0; h < H; h++) if (isHeld[h]) { mx += C[h*3]; my += C[h*3+1]; mz += C[h*3+2]; }
    mx /= held.length; my /= held.length; mz /= held.length;
    let far = 0;
    for (let h = 0; h < H; h++) {
      const o = h * 3, on = isHeld[h];
      goal[o] = on ? mx - C[o] : 0; goal[o+1] = on ? my - C[o+1] : 0; goal[o+2] = on ? mz - C[o+2] : 0;
      far = Math.max(far, Math.hypot(goal[o], goal[o+1], goal[o+2]));
    }
    const top = Math.min(PULL_FRACTION, PULL_MAX / (far || 1));
    let s = 0;
    grow: for (let q = 1; q <= 24; q++) {
      const next = top * q / 24;
      for (let i = 0; i < H; i++) for (let j = i + 1; j < H; j++) {
        if (!isHeld[i] && !isHeld[j]) continue;
        const now = discGap(i, j, next);
        if (now < RIM_GAP && now < discGap(i, j, s)) break grow;
      }
      s = next;
    }
    for (let q = 0; q < H * 3; q++) goal[q] *= s;
  }
  const isHeld = new Uint8Array(H);
  for (let h = 0; h < H; h++) isHeld[h] = held.includes(hoops[h].id) ? 1 : 0;

  function moveHoop(h, x, y, z) {            // x,y,z: wanted offset
    const o = h * 3, off = offs[h];
    let dx = x - off[0], dy = y - off[1], dz = z - off[2];
    const l = Math.sqrt(dx*dx + dy*dy + dz*dz);
    if (l < 1e-9) return;
    if (l > 0.03) { const f = 0.03 / l; dx *= f; dy *= f; dz *= f; }
    // seen from the hoop, the thread moves by -d: same sweep test
    for (let i = 0; i < N; i++) {
      if (!near[i*H+h]) continue;
      const a = i * 3, c = (i + 1 < N ? i + 1 : 0) * 3;
      const ax = P[a], ay = P[a+1], az = P[a+2], bx = P[c], by = P[c+1], bz = P[c+2];
      if (pierced(h, ax, ay, az, bx, by, bz, bx-dx, by-dy, bz-dz) ||
          pierced(h, ax, ay, az, bx-dx, by-dy, bz-dz, ax-dx, ay-dy, az-dz)) return; // wait for the thread
    }
    C[o] += dx; C[o+1] += dy; C[o+2] += dz;
    off[0] += dx; off[1] += dy; off[2] += dz;
  }

  const api = {
    pts, count: N, done: false, slipped: false, time: 0, hoopOffsets, held, word, tension: 0,
    step(dt) {
      if (done) return api;
      if (!(dt > 0)) return api;
      acc += Math.min(dt, MAX_DT);
      const subs = Math.floor(acc / SUB + 1e-6);
      if (!subs) return api;
      acc = Math.max(0, acc - subs * SUB);
      for (let s = 0; s < subs; s++) {
        if (s % 4 === 0) survey(4);
        if (coils && tick++ % 16 === 0) lay();
        time += SUB;
        if (pullAt >= 0) {
          const e = pullEase((time - pullAt) / PULL_TIME);
          for (let h = 0; h < H; h++) if (isHeld[h]) moveHoop(h, goal[h*3]*e, goal[h*3+1]*e, goal[h*3+2]*e);
        }
        substep();
      }
      length = measure();
      const rate = Math.abs(length - lastLen) / (subs * SUB) / (length + 1);
      lastLen = length;
      if (empty) {
        // Stubborn: a loop that holds nothing can still snag on a cluster of rims. Time's up: let it go.
        if (time > FREE_AT && !freed && length > 3) { freed = true; solid.fill(0); }
        if (length < SLIP_LEN) { done = true; api.slipped = true; }
      } else if (pullAt < 0) {
        calm = rate < 0.06 ? calm + subs * SUB : 0;
        if ((time > PULL_FROM && calm > 0.08) || time > PULL_BY) { pullAt = time; planPull(); }
      } else if (time > pullAt + PULL_TIME + SETTLE_TIME) done = true;
      api.freed = freed; api.length = length;
      api.tension = empty ? 0 : Math.min(1, time / PULL_FROM) * (pullAt < 0 ? 0.6 : 0.6 + 0.4 * smooth((time - pullAt) / PULL_TIME));
      for (let i = 0; i < N * 3; i++) pts[i] = P[i];
      api.time = time; api.done = done;
      return api;
    },
  };
  return api;
}

const smooth = (x) => (x = x < 0 ? 0 : x > 1 ? 1 : x, x * x * (3 - 2 * x));
const pullEase = (x) => { if (x >= 1) return 1; const u = 1 - x; return 1 - u * u * u * (1 + 2.2 * x); };

/** At most MAX_N nodes, at least MIN_N, without ever cutting a corner across a rim. */
function resample(src, pierced, H) {
  let a = src.map(p => [p[0], p[1], p[2]]);
  if (!a.length) a = [[0, 0, 0]];
  const dist = (p, q) => Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]);
  let total = 0;
  for (let i = 0; i < a.length; i++) total += dist(a[i], a[(i+1) % a.length]);
  const crosses = (p, q, r) => {
    for (let h = 0; h < H; h++) if (pierced(h, p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2])) return true;
    return false;
  };
  for (let span = total / MAX_N, tries = 0; a.length > MAX_N && tries < 60; span *= 1.12, tries++) {
    const out = [a[0]];
    let left = a.length;
    for (let i = 1; i < a.length; i++) {
      const p = out[out.length-1], r = a[(i+1) % a.length];
      if (left > MAX_N && dist(p, r) <= span && !crosses(p, a[i], r)) left--; else out.push(a[i]);
    }
    a = out;
  }
  const want = Math.max(MIN_N, Math.min(MAX_N, Math.ceil(total / 0.5)));
  if (a.length < want) {                      // split long pieces evenly; splitting never changes the shape
    let cut = total / want || 1, out = a;
    for (let tries = 0; tries < 40; tries++, cut *= 1.05) {
      out = [];
      for (let i = 0; i < a.length; i++) {
        const p = a[i], q = a[(i+1) % a.length], m = Math.max(1, Math.round(dist(p, q) / cut));
        for (let k = 0; k < m; k++) out.push([0, 1, 2].map(c => p[c] + (q[c]-p[c]) * k / m));
      }
      if (out.length <= MAX_N) break;
    }
    if (out.length <= MAX_N) a = out;
    while (a.length < 3) a.push(a[a.length-1].slice());
  }
  return a;
}
