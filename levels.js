// Every level of Slipstitch, plus the endless generator. Pure data and numbers; no three.js here.
export const IDS = {
  A: { name: 'Star', color: '#ffb81c', shape: 'star' },
  B: { name: 'Moon', color: '#8a5be0', shape: 'moon' },
  C: { name: 'Drop', color: '#2fa8f5', shape: 'drop' },
  D: { name: 'Heart', color: '#ff74b1', shape: 'heart' },
  E: { name: 'Leaf', color: '#9ed43a', shape: 'leaf' },
};

const R = 4.5;
const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const hoop = (id, p, n, target = null, motion) => ({ id, p, n: unit(n), R, kind: 'hoop', target, ...(motion && { motion }) });
const pin = (id, p, n, motion) => ({ id, p, n: unit(n), R, kind: 'pin', target: null, ...(motion && { motion }) });
const bob = (axis, amp, speed) => ({ type: 'bob', axis: unit(axis), amp, speed });
const spin = (axis, speed) => ({ type: 'spin', axis: unit(axis), speed });
const home = (p, dir) => ({ p, dir: unit(dir) });

// Spool never passes 1060: the thread mesh holds 2400 points, one per half unit.
// par = the autopilot's thread + 10%. spool gives a wobbly human about 2.5 x par, a little more early on.
const CH1 = 'First stitches', CH2 = 'Pins and moths', CH3 = 'The hanging trick', CH4 = 'The grand quilt';

export const LEVELS = [
  // ---- 1. First stitches: through, direction, two hoops, twice ----
  { id: 'hello', name: 'Hello, hoop', chapter: CH1, mood: 'day', moths: 0,
    brief: 'Fly through the Star hoop, then come home to the button.',
    hint: 'Steer into the solid side of the hoop, then turn round outside it and fly to the big button.',
    tip: 'The needle flies to your pointer. Hold it to one side to loop round, or in the middle to go straight.', touchTip: 'Drag anywhere to steer. Aim for the hoop, then come home.',
    home: home([0, -3, -30], [0, 0.08, 1]), hoops: [hoop('A', [2, 2, 3], [0.15, 0.1, 1], 1)],
    goal: {}, solution: 'A', par: 104, spool: 240 },
  { id: 'other-side', name: 'The other side', chapter: CH1, mood: 'day', moths: 0,
    brief: 'This hoop wants a hollow stitch: go through it from the back.',
    hint: 'Fly past the hoop without going in, turn round behind it, and come back through towards home.',
    tip: 'Solid side counts +1, hollow side −1. Hold Shift to slow down and turn tighter.', touchTip: 'Each hoop has two sides. In the solid side counts +1, in the hollow side −1. Hold Slow for tight turns.',
    home: home([3, -2, -32], [-0.1, 0.1, 1]), hoops: [hoop('A', [-4, 4, 0], [-0.3, 0.05, 1], -1)],
    goal: {}, solution: "A'", par: 100, spool: 320 },
  { id: 'two', name: 'Two for tea', chapter: CH1, mood: 'day', moths: 0,
    brief: 'One solid stitch in the Star, one hollow stitch in the Moon.',
    hint: 'Star: enter the solid side. Moon: enter the hollow side. Either can go first.',
    tip: 'Pips on the rim show what a hoop wants. Solid is +, hollow is −.',
    home: home([-6, -8, -34], [0, 0.15, 1]),
    hoops: [hoop('A', [-6, -1, -6], [0.25, 0.25, 1], 1), hoop('B', [16, 11, 12], [-1, -0.2, -0.25], -1)],
    goal: {}, solution: "AB'", par: 143, spool: 300 },
  { id: 'twice', name: 'Double stitch', chapter: CH1, mood: 'day', moths: 0,
    brief: 'The Star wants +2. Go through it twice, the same way both times.',
    hint: 'After the first pass, circle round outside the hoop and enter the solid side again.',
    tip: 'Going back the way you came undoes a stitch. Hold the pointer to one side to loop round instead.',
    touchTip: 'Going back the way you came undoes a stitch. Loop round the outside instead.',
    home: home([-6, 2, -32], [0.15, 0, 1]), hoops: [hoop('A', [2, 4, -2], [0.6, 0.15, 1], 2)],
    goal: {}, solution: 'AA', par: 142, spool: 290 },

  // ---- 2. Pins and moths: undoing, order of undoing, moving hoops, pressure ----
  { id: 'pincushion', name: 'Mind the pins', chapter: CH2, mood: 'day', moths: 0,
    brief: 'Stitch the Star. The pin hoop must not be holding thread when you get home.',
    hint: 'Fly round the pin hoop. If you slip into it, turn and come straight back out the same way.',
    tip: 'Went through by mistake? Come straight back through and the stitch pops off.',
    home: home([0, -4, -34], [0, 0.1, 1]),
    hoops: [pin('P', [0, 0, -9], [0, 0.1, 1]), hoop('A', [6, 8, 14], [0.5, 0.2, 1], 1)],
    goal: {}, solution: 'A', par: 134, spool: 300 },
  { id: 'last-in', name: 'Last in, first out', chapter: CH2, mood: 'day', moths: 0,
    brief: 'Two pin hoops lead to the Star. Stitch it, then come back out of both pin hoops.',
    hint: 'In through both pin hoops, stitch the Star, then out through the second pin hoop first. Flying round both is fine too.',
    tip: 'Undo stitches in reverse: the last hoop you went in is the first you come out of.',
    home: home([-8, -14, -46], [0.1, 0.2, 1]),
    hoops: [pin('P', [-6, -8, -24], [0.12, 0.25, 1]), pin('Q', [-2, -2, -5], [0.25, 0.3, 1]), hoop('A', [6, 5, 16], [0.5, 0.3, 1], 1)],
    goal: {}, solution: "PQAQ'P'", par: 169, spool: 440 },
  { id: 'moth', name: 'A moth in the sky', chapter: CH2, mood: 'dusk', moths: 1,
    brief: 'Three stitches, one drifting hoop, and a moth that likes thread.',
    hint: 'Star solid, Moon hollow, Drop solid. If the moth lands on your thread, fly close to scare it off.',
    tip: 'Moths chew thread. Fly near one to shoo it away.',
    home: home([-32, -10, -18], [1, 0.1, -0.1]),
    hoops: [hoop('A', [-6, -5, -22], [1, 0.2, 0.05], 1), hoop('B', [20, 5, -6], [-0.25, -0.2, -1], -1, bob([0, 1, 0], 4, 0.8)),
      hoop('C', [6, 15, 18], [-1, 0.05, 0.1], 1)],
    goal: {}, solution: "AB'C", par: 169, spool: 500 },
  { id: 'carousel', name: 'Carousel', chapter: CH2, mood: 'dusk', moths: 1,
    brief: 'The Star keeps turning. Stitch it +2, stitch the Moon −1, leave the pins empty.',
    hint: 'Circle until the solid side faces you. The Star stops turning once thread is close, so loop and repeat.',
    tip: 'Moving hoops hold still while your thread is near them.',
    home: home([-4, -14, -40], [0.1, 0.25, 1]),
    hoops: [hoop('A', [0, -2, -10], [-0.5, 0.15, 1], 2, spin([0, 1, 0], 0.3)), pin('P', [14, 5, 4], [1, 0.3, 0.8]),
      hoop('B', [20, 16, 22], [0.7, -0.1, -0.7], -1)],
    goal: {}, solution: "AAB'", par: 220, spool: 680 },

  // ---- 3. The hanging trick: a stitch that counts nothing and still holds ----
  { id: 'nothing', name: 'Zero and zero', chapter: CH3, mood: 'dusk', moths: 0,
    brief: 'Both hoops must count 0, yet the thread must still hold.',
    hint: 'In the Star, in the Moon, back out of the Star, back out of the Moon. Do not undo in reverse!',
    tip: 'Opposite stitches in a hoop only pop off when they sit side by side on the thread.',
    home: home([-8, -8, -36], [0.1, 0.15, 1]),
    hoops: [hoop('A', [-4, -1, -8], [0.2, 0.2, 1], 0), hoop('B', [14, 7, 8], [1, 0.2, 0.15], 0)],
    goal: { holds: true }, solution: "ABA'B'", par: 237, spool: 600 },
  { id: 'two-nails', name: 'Two nails, one picture', chapter: CH3, mood: 'dusk', moths: 1,
    brief: 'Hang the picture so it falls if either the Star or the Moon is snipped.',
    hint: 'Neither hoop may hold it alone. Go up one, down the other, then do both again the opposite way.',
    tip: 'Ask yourself: with the Star gone, do the Moon stitches undo each other?',
    home: home([0, -16, -34], [0, 0.3, 1]),
    hoops: [hoop('A', [-9, 5, 0], [0.15, 1, -0.2]), hoop('B', [9, 9, 4], [0.15, 1, 0.2])],
    goal: { holds: true, fallsWithout: [['A'], ['B']] }, solution: "AB'A'B", par: 247, spool: 620 },
  { id: 'pair', name: 'A nail and a pair', chapter: CH3, mood: 'dusk', moths: 1,
    brief: 'Falls without the Star, or without Moon and Drop. Lose only Moon or only Drop: it holds.',
    hint: 'Treat Moon and Drop as one nail: in the Star, in Moon, in Drop, out of the Star, out of Drop, out of Moon.',
    tip: 'Two hoops in a row can act as one. Come back out of them in reverse.',
    home: home([-16, -12, -36], [0.15, 0.2, 1]),
    hoops: [hoop('A', [-14, -4, -8], [0.25, 0.2, 1]), hoop('B', [6, 4, 8], [1, 0.25, 0.1]), hoop('C', [25, 9, 8], [1, 0.2, -0.1])],
    goal: { holds: true, fallsWithout: [['A'], ['B', 'C']], holdsWithout: [['B'], ['C']] }, solution: "ABCA'C'B'", par: 328, spool: 850 },
  { id: 'basket', name: 'Basket weave', chapter: CH3, mood: 'night', moths: 2,
    brief: 'Snip any one hoop: it holds. Snip any two: it falls.',
    hint: 'Go round the ring twice, up one and down the next. Second time round, every hoop goes the other way.',
    tip: 'Each pair of hoops has to do the two-nail trick by itself.',
    home: home([0, -20, -38], [0, 0.3, 1]),
    hoops: [hoop('A', [-13, 2, -4], [0.1, 1, 0]), hoop('B', [0, 4, 17], [0, 1, 0.1]), hoop('C', [13, 2, -4], [-0.1, 1, 0])],
    goal: { holds: true, fallsWithout: [['A', 'B'], ['A', 'C'], ['B', 'C']], holdsWithout: [['A'], ['B'], ['C']] }, solution: "AB'CA'BC'", par: 303, spool: 800 },

  // ---- 4. The grand quilt: everything together ----
  { id: 'belt', name: 'Belt and braces', chapter: CH4, mood: 'night', moths: 1,
    brief: 'Star +1, Moon 0, Drop 0. Snip the Star and the thread must still hold.',
    hint: 'Do the two-nail trick on Moon and Drop, then add one solid stitch in the Star on the way home.',
    tip: 'The Star will not be there to help. What could hold without it?',
    home: home([-26, -12, -26], [0.8, 0.2, 0.6]),
    hoops: [hoop('B', [-6, -4, -8], [0.8, 0.25, 0.6], 0), hoop('C', [10, 6, 12], [0.6, 0.2, -1], 0),
      hoop('A', [-18, 12, 14], [-0.6, -0.3, -1], 1, bob([0, 1, 0], 3.5, 0.7))],
    goal: { holdsWithout: [['A']] }, solution: "BCB'C'A", par: 269, spool: 880 },
  { id: 'pairs', name: 'Two pairs of mittens', chapter: CH4, mood: 'night', moths: 1,
    brief: 'Falls without Star and Moon, or without Drop and Heart. Any single snip: it holds.',
    hint: 'Star and Moon are one nail, Drop and Heart the other. In, in, out, out, each pair undone in reverse.',
    tip: 'It is the two-nail trick again, with a pair of hoops for each nail.',
    home: home([-14, -18, -44], [0.1, 0.25, 1]),
    hoops: [hoop('A', [-12, -9, -20], [0.1, 0.3, 1]), hoop('B', [-10, -3, -3], [0.2, 0.3, 1]),
      hoop('C', [8, 5, 14], [1, 0.25, 0]), hoop('D', [25, 10, 13], [1, 0.25, -0.1])],
    goal: { holds: true, fallsWithout: [['A', 'B'], ['C', 'D']], holdsWithout: [['A'], ['B'], ['C'], ['D']] }, solution: "ABCDB'A'D'C'", par: 380, spool: 1060 },
  { id: 'three-nails', name: 'Three nails', chapter: CH4, mood: 'night', moths: 1,
    brief: 'It holds. Snip any one of the three hoops and the whole thing falls.',
    hint: 'Two-nail trick on Star and Moon, in the Drop, undo the whole trick in reverse, then out of the Drop.',
    tip: 'Think of the finished two-nail trick as one big nail, and the Drop as the other.',
    home: home([0, -18, -38], [0, 0.3, 1]),
    hoops: [hoop('A', [-10, 0, -6], [0.1, 1, -0.1]), hoop('B', [9, 4, -4], [0.1, 1, 0]), hoop('C', [0, 10, 14], [0, 1, 0.2])],
    goal: { holds: true, fallsWithout: [['A'], ['B'], ['C']] }, solution: "AB'A'BCB'ABA'C'", par: 506, spool: 1060 },
  { id: 'grand', name: 'The grand quilt', chapter: CH4, mood: 'night', moths: 1,
    brief: 'Heart −2. Snip the Heart and the “nail and a pair” trick must still be hanging.',
    hint: 'In Star, in Moon, in Drop, out of Star, out of Drop, out of Moon. Then the hollow side of the Heart, twice.',
    tip: 'Two jobs on one thread. Finish the first before you start the second.',
    home: home([-26, -14, -34], [0.4, 0.2, 1]),
    hoops: [hoop('A', [-18, -5, -8], [0.3, 0.25, 1], 0), hoop('B', [2, 4, 8], [1, 0.25, 0.1], 0), hoop('C', [21, 9, 8], [1, 0.2, -0.1], 0, bob([0, 1, 0], 3, 0.6)),
      hoop('D', [-20, 16, 16], [0.8, 0.3, 0.8], -2, spin([0, 1, 0], 0.12)), pin('P', [-4, -2, -18], [1, 0, 0.6])],
    goal: { fallsWithout: [['D', 'A'], ['D', 'B', 'C']], holdsWithout: [['D', 'B'], ['D', 'C']] }, solution: "ABCA'C'B'D'D'", par: 417, spool: 1060 },

  // ---- Christmas bonus ----
  { id: 'gift', name: 'Trim the tree', chapter: 'Gift wrap', bonus: true, mood: 'snow', moths: 0,
    brief: 'Wind your thread up the tree like a garland and finish through the Star on top.',
    hint: 'Climb in a circle: Leaf, Heart, Drop, Moon, always into the solid side. Then up through the Star.',
    tip: 'Happy Christmas! No moths today, just a nice long climb.',
    home: home([4, -27, -32], [0.6, 0.1, 0.5]),
    hoops: [hoop('E', [22, -20, -6], [0.15, 0.3, 1], 1), hoop('D', [4, -9, 18], [-1, 0.3, 0.05], 1), hoop('C', [-15, 2, 0], [-0.05, 0.35, -1], 1),
      hoop('B', [0, 13, -13], [1, 0.4, 0.1], 1), hoop('A', [4, 28, 4], [-0.5, 1, 0.4], 1)],
    goal: {}, solution: 'EDCBA', par: 256, spool: 620 },
];

/**
 * A fresh patch of sky for Free stitch. rng() gives 0..1. Every wave can be won by flying its `solution`:
 * each counted hoop in turn, the pins left alone. Early waves are one or two hoops; later ones add pins,
 * doubles, drifting hoops and moths.
 */
export function endlessWave(n, rng = Math.random) {
  n = Math.max(1, Math.floor(n) || 1);
  const between = (a, b) => a + (b - a) * rng(), pick = a => a[Math.floor(rng() * a.length)];
  const gap = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
  const minus = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const nHoops = n < 2 ? 1 : n < 4 ? 2 : n < 8 ? 2 + Math.round(rng()) : n < 13 ? 3 : 3 + Math.round(rng());
  const nPins = n < 3 ? 0 : n < 6 ? Math.round(rng()) : n < 11 ? 1 : Math.min(2, 5 - nHoops);
  const reach = Math.min(34, 22 + n), ids = ['A', 'B', 'C', 'D', 'E'];
  for (;;) {
    // stops go once round the sky from home, so the shortest tour is a smooth ring
    const turn = rng() * 6.283, way = pick([-1, 1]), step = 6.283 / (nHoops + 1);
    const spot = (k, r, y) => { const a = turn + way * k * step; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    const base = spot(0, between(24, 32), between(-14, 4)), at = [];
    for (let k = 1; k <= nHoops; k++) at.push(spot(k + between(-0.22, 0.22), between(12, reach), between(-16, 26)));
    const pins = [];
    for (let k = 0; k < nPins; k++) { // pins sit near the line you would like to fly
      const i = Math.floor(rng() * nHoops), a = i ? at[i-1] : base, b = at[i], t = between(0.4, 0.6);
      pins.push([0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t + between(-6, 6)));
    }
    const all = [...at, ...pins];
    if (all.some((p, i) => gap(p, base) < 20 || Math.hypot(...p) > 46 || p[1] < -24 || p[1] > 34 || all.some((q, j) => j < i && gap(p, q) < 17))) continue;
    const names = ids.slice(); for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
    let doubles = n < 3 ? 0 : n < 9 ? 1 : 2, tour = 0, solution = '';
    const hoops = at.map((p, i) => {
      const before = i ? at[i-1] : base, after = at[i+1] || base;
      const way = unit(minus(p, before)), out = unit(minus(after, p)); // face roughly along the line of flight
      const flow = unit([0, 1, 2].map(j => way[j] * 1.4 + out[j] * 0.6 + between(-0.3, 0.3) + (j === 1 ? 0 : 0.01)));
      const sign = n > 1 && rng() < 0.45 ? -1 : 1, twice = doubles > 0 && rng() < 0.4;
      if (twice) doubles--;
      tour += gap(before, p) + 14 + (twice ? 48 : 0);
      solution += (names[i] + (sign < 0 ? "'" : '')).repeat(twice ? 2 : 1);
      const moves = n > 4 && rng() < 0.3;
      return hoop(names[i], p, flow.map(x => x * sign), sign * (twice ? 2 : 1), moves ? bob([0, 1, 0], between(2, 3.5), between(0.5, 0.9)) : undefined);
    });
    tour += gap(at[nHoops-1], base) + 14 + nPins * 8;
    // home must not sit right in front of the first hoop
    const d = minus(base, at[0]), f = hoops[0].n.map(x => x * Math.sign(hoops[0].target)), along = -(d[0]*f[0] + d[1]*f[1] + d[2]*f[2]);
    if (along > 0 && along < 20 && Math.sqrt(Math.max(0, gap(base, at[0]) ** 2 - along * along)) < 8) continue;
    pins.forEach((p, i) => hoops.push(pin('PQS'[i], p, [between(-1, 1), between(-0.4, 0.4), between(0.2, 1)])));
    return { hoops, home: home(base, minus(at[0], base)), moths: n < 3 ? 0 : Math.min(5, Math.floor((n + 1) / 3)), spool: Math.round(Math.min(1060, Math.max(200, tour * 1.85))), solution, goal: {} };
  }
}
