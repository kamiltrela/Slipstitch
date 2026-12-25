// Everything the player reads or presses: a sewing box laid over the canvas.
import { reduce, cyclicReduce, evaluate, parse } from './core/topology.js';

const HUES = {
  A: ['Star', '#ffb81c', 'star', '#8a5200'], B: ['Moon', '#8a5be0', 'moon', '#432080'], C: ['Drop', '#2fa8f5', 'drop', '#0b5488'],
  D: ['Heart', '#ff74b1', 'heart', '#9c2460'], E: ['Leaf', '#9ed43a', 'leaf', '#4b6d0c'], pin: ['Pincushion', '#5b1f3d', 'pin', '#30091d'],
};
const hue = id => HUES[id] || HUES.pin;
const isPin = id => !HUES[id];
const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 5 : 11, a = i * Math.PI / 5; return `${(Math.sin(a) * r).toFixed(2)},${(-Math.cos(a) * r).toFixed(2)}`; }).join('L');
const SHAPE = {
  star: `M${star}Z`,
  moon: 'M3.5,-10 A10.2,10.2 0 1 0 9.5,5 A8,8 0 0 1 3.5,-10Z',
  drop: 'M0,-11 C3,-5.5 7.6,-1 7.6,3 A7.6,7.6 0 1 1 -7.6,3 C-7.6,-1 -3,-5.5 0,-11Z',
  heart: 'M0,9.8 C-12.5,1.5 -11,-8.8 -5.3,-8.8 C-2,-8.8 0,-6.3 0,-4.6 C0,-6.3 2,-8.8 5.3,-8.8 C11,-8.8 12.5,1.5 0,9.8Z',
  leaf: 'M-8,8.6 C-11.5,-3 -3,-10.5 9.6,-9.8 C10.4,2 3,11.3 -8,8.6Z',
  pin: 'M-6.5,0 A6.5,6.5 0 1 1 6.5,0 A6.5,6.5 0 1 1 -6.5,0Z',
};
const PINS = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + .2, c = Math.cos(a), s = Math.sin(a); return [c * 5, s * 5, c * 10, s * 10].map(v => v.toFixed(1)); });
const pinLines = (line = '#5f6470', head = '#f4eee2') => PINS.map(([a, b, c, d]) => `<path d="M${a},${b}L${c},${d}" stroke="${line}" stroke-width="1.3"/><circle cx="${c}" cy="${d}" r="1.7" fill="${head}" stroke="${line}" stroke-width=".6"/>`).join('');

let uid = 0;
const svg = (box, body, cls = '', extra = '') => `<svg viewBox="${box}" class="${cls}" aria-hidden="true" focusable="false" ${extra}>${body}</svg>`;
/** One bead: solid = through the solid side, hollow = through the hollow side. The same picture everywhere. */
function beadBody(id, neg) {
  const [, c, sh, dark] = hue(id);
  if (isPin(id)) return `<circle r="15.5" fill="${neg ? '#fff6e6' : '#d9a5b8'}" stroke="#30091d" stroke-width="2"/>${pinLines('#3b3f4a')}<path d="${SHAPE.pin}" fill="${neg ? '#fff6e6' : '#5b1f3d'}" stroke="#5b1f3d" stroke-width="2"/>`;
  return neg
    ? `<circle r="14.6" fill="#fff6e6" stroke="${dark}" stroke-width="4.6"/><circle r="14.6" fill="none" stroke="${c}" stroke-width="2.6"/><path d="${SHAPE[sh]}" transform="scale(.78)" fill="none" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`
    : `<circle r="16" fill="${c}" stroke="${dark}" stroke-width="1.6"/><path d="M-11,-7 A13,13 0 0 1 3,-12.6" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.2" stroke-linecap="round"/><path d="${SHAPE[sh]}" transform="scale(.82)" fill="#fffaf0" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>`;
}
const bead = (id, neg, cls = 'ss-bead') => svg('-18 -18 36 36', beadBody(id, neg), cls);
const fourHole = (c, rim, cls = '', hole = rim) => svg('-18 -18 36 36', `<circle r="16.4" fill="${c}" stroke="${rim}" stroke-width="1.6"/><circle r="11.6" fill="none" stroke="${rim}" stroke-opacity=".5" stroke-width="1.6"/><path d="M-12,-8 A14.4,14.4 0 0 1 3,-14" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/><g fill="${hole}"><circle cx="-4" cy="-4" r="2.3"/><circle cx="4" cy="-4" r="2.3"/><circle cx="-4" cy="4" r="2.3"/><circle cx="4" cy="4" r="2.3"/></g><path d="M-4,-4L4,4M4,-4L-4,4" stroke="#fff3df" stroke-width="1.7" stroke-linecap="round"/>`, cls);
const gold = on => on ? fourHole('#f5b92e', '#7d5200', 'ss-gold') : svg('-18 -18 36 36', '<circle r="14" fill="#1d1b2e" fill-opacity=".07" stroke="#7b6a50" stroke-width="1.8" stroke-dasharray="4 3.4"/>', 'ss-gold off');
const golds = n => `<span class="ss-golds" role="img" aria-label="${n} of 3 gold buttons">${[1, 2, 3].map(k => gold(k <= n)).join('')}</span>`;
const icon = (d, extra = '') => svg('0 0 24 24', `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>${extra}`, 'ss-ic');
const IC = {
  pause: icon('M8.5,6V18M15.5,6V18'), restart: icon('M5.5,9A7.5,7.5 0 1 1 5,14.5M5,4.5V9.4H10'),
  sound: icon('M4,9.5V14.5H7.5L12,18.5V5.5L7.5,9.5ZM15.5,9A4.5,4.5 0 0 1 15.5,15M18,6.2A8.5,8.5 0 0 1 18,17.8'),
  mute: icon('M4,9.5V14.5H7.5L12,18.5V5.5L7.5,9.5ZM16,9.5L21,14.5M21,9.5L16,14.5'),
  eye: icon('M2.5,12C6,6.5 18,6.5 21.5,12C18,17.5 6,17.5 2.5,12Z', '<circle cx="12" cy="12" r="2.8" fill="currentColor"/>'),
  fast: icon('M5,6L11,12L5,18M12.5,6L18.5,12L12.5,18'), slow: icon('M5,12H19'),
  tick: svg('0 0 24 24', '<circle cx="12" cy="12" r="11" fill="#2d7a3e"/><path d="M6.5,12.5L10.5,16.5L17.5,8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>', 'ss-tick'),
  cross: svg('0 0 24 24', '<circle cx="12" cy="12" r="11" fill="#7a1f3d"/><path d="M8,8L16,16M16,8L8,16" stroke="#fff" stroke-width="3" stroke-linecap="round"/>', 'ss-tick'),
  scissors: svg('0 0 34 24', '<path d="M12,8.5L32,18M12,15.5L32,6" stroke="#59606e" stroke-width="3" stroke-linecap="round"/><circle cx="20.5" cy="12" r="1.6" fill="#fff"/><circle cx="7.5" cy="6.5" r="4.3" fill="none" stroke="#0e4f57" stroke-width="3"/><circle cx="7.5" cy="17.5" r="4.3" fill="none" stroke="#0e4f57" stroke-width="3"/>', 'ss-sc'),
  arrow: svg('0 0 18 24', '<path d="M2,12H14M10,7L15,12L10,17" fill="none" stroke="#1d1b2e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>', 'ss-ar'),
  hang: svg('0 0 30 30', '<path d="M5,14L15,3L25,14" fill="none" stroke="#ff3b2f" stroke-width="2.4" stroke-linejoin="round"/><circle cx="15" cy="3.4" r="2.2" fill="#59606e"/><rect x="3.5" y="13" width="23" height="15" rx="1.5" fill="#b9793f" stroke="#5c3714" stroke-width="1.4"/><rect x="7" y="16.4" width="16" height="8.2" fill="#fff6e6"/>', 'ss-pic'),
  fall: svg('0 0 30 30', '<path d="M7,2V8M15,1V6M23,2V8" stroke="#59606e" stroke-width="1.8" stroke-linecap="round"/><g transform="rotate(24 15 19)"><path d="M5,13Q8,8 13,11" fill="none" stroke="#ff3b2f" stroke-width="2.4" stroke-linecap="round"/><rect x="3.5" y="13" width="23" height="14" rx="1.5" fill="#b9793f" stroke="#5c3714" stroke-width="1.4"/><rect x="7" y="16.2" width="16" height="7.6" fill="#fff6e6"/></g>', 'ss-pic'),
  moth: svg('-16 -14 32 28', '<g fill="#d9c29a" stroke="#4e3a22" stroke-width="1.4" stroke-linejoin="round"><path d="M-1,-2C-6,-13 -15,-11 -14.5,-4C-14,2 -6,3 -1,1Z"/><path d="M1,-2C6,-13 15,-11 14.5,-4C14,2 6,3 1,1Z"/><path d="M-1,1C-9,3 -10,9 -6,11C-3,11 -1,6 -1,1Z"/><path d="M1,1C9,3 10,9 6,11C3,11 1,6 1,1Z"/></g><circle cx="-8.5" cy="-4.5" r="2" fill="#4e3a22"/><circle cx="8.5" cy="-4.5" r="2" fill="#4e3a22"/><rect x="-1.7" y="-6" width="3.4" height="14" rx="1.7" fill="#4e3a22"/><path d="M-1,-6L-4,-11M1,-6L4,-11" stroke="#4e3a22" stroke-width="1.3" stroke-linecap="round"/>', 'ss-mothic'),
  needle: svg('0 0 60 16', '<path d="M0,8C4,8 5,8 9,8" stroke="#ff3b2f" stroke-width="4"/><path d="M8,8C8,4.4 14,4.6 20,5.4L59,8L20,10.6C14,11.4 8,11.6 8,8Z" fill="#dfe4ea" stroke="#454b58" stroke-width="1.4"/><path d="M12,8H19" stroke="#454b58" stroke-width="2" stroke-linecap="round"/>', 'ss-ndl'),
};

/* ---------- quilt patches ---------- */
const CLOTH = [['#14626c', '#ffd89b', 'dots'], ['#f8d7a4', '#0e4f57', 'gingham'], ['#34468c', '#ffc6d9', 'cross'], ['#cfe6d3', '#5b1f3d', 'stripe'], ['#f4bfca', '#34468c', 'sprig'],
  ['#4a2c66', '#ffd36a', 'chev'], ['#fbe9bd', '#a8437a', 'dots'], ['#8cc3d6', '#4a2c66', 'gingham'], ['#2f6b4f', '#ffe0ae', 'sprig'], ['#e6d3ef', '#14626c', 'cross'], ['#f2a879', '#34305c', 'stripe'], ['#23365e', '#a9dcf5', 'chev']];
const GIFT = ['#1f5a40', '#ffd36a', 'dots'];
const DEFS = (() => {
  const w = 'fill="none" stroke="#fff" stroke-opacity=".34"', k = 'fill="none" stroke="#1d1b2e" stroke-opacity=".13"';
  const p = (id, s, b, t = '') => `<pattern id="ss-${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="${t}">${b}</pattern>`;
  return svg('0 0 1 1', `<defs>${p('dots', 9, '<circle cx="2.2" cy="2.2" r="1.3" fill="#fff" fill-opacity=".42"/><circle cx="6.7" cy="6.7" r="1.3" fill="#fff" fill-opacity=".42"/>')}
${p('gingham', 10, '<path d="M0,0H5V10H0ZM0,0H10V5H0Z" fill="#fff" fill-opacity=".33"/><path d="M0,0H5V5H0Z" fill="#1d1b2e" fill-opacity=".1"/>')}
${p('stripe', 7, `<path d="M1.5,0V7" ${w} stroke-width="2"/><path d="M5,0V7" ${k} stroke-width=".8"/>`, 'rotate(45)')}
${p('cross', 9, `<path d="M4.5,2.7V6.3M2.7,4.5H6.3" ${w} stroke-width="1.1" stroke-linecap="round"/>`, 'rotate(18)')}
${p('chev', 10, `<path d="M0,3L5,7L10,3" ${w} stroke-width="1.2"/><path d="M0,8L5,12L10,8M0,-2L5,2L10,-2" ${k} stroke-width="1"/>`)}
${p('sprig', 15, `<path d="M3,9Q5,5 8,4M5.2,6.2L3,4.6M5.6,5.8L7.6,7.6" ${w} stroke-width="1" stroke-linecap="round"/><circle cx="12" cy="12" r="1.2" fill="#fff" fill-opacity=".5"/>`)}
${p('satin', 2.2, '<path d="M0,0H1V2.2H0Z" fill="#fff" fill-opacity=".3"/><path d="M1.6,0H2.2V2.2H1.6Z" fill="#1d1b2e" fill-opacity=".2"/>', 'rotate(32)')}
${p('weave', 2.4, '<path d="M0,.4H2.4" stroke="#6b5230" stroke-opacity=".16" stroke-width=".5"/><path d="M.4,0V2.4" stroke="#fff" stroke-opacity=".3" stroke-width=".5"/>')}
</defs>`, 'ss-defs');
})();
const scrap = ([g, , pat]) => svg('0 0 100 100', `<rect width="100" height="100" fill="${g}"/><rect width="100" height="100" fill="url(#ss-${pat})"/><rect width="100" height="100" fill="url(#ss-weave)"/>`, 'ss-psvg');
/** A level still in its wrapping. */
const wrapped = () => svg('0 0 100 100', `<rect width="100" height="100" fill="#1f5a40"/><rect width="100" height="100" fill="url(#ss-dots)"/><rect width="100" height="100" fill="url(#ss-weave)"/>
<g fill="#ffd98a" stroke="#8a5200" stroke-width="1"><path d="M42,-2H58V102H42Z"/><path d="M-2,46H102V62H-2Z"/></g><path d="M45,0V100M55,0V100M0,49H100M0,59H100" stroke="#a86a0c" stroke-width="1" stroke-dasharray="3 2.4"/>
<g fill="#ffc34a" stroke="#8a5200" stroke-width="1.5" stroke-linejoin="round"><path d="M47,56L30,82L39,81L42,89L54,60Z"/><path d="M53,56L70,82L61,81L58,89L46,60Z"/><path d="M50,53C36,30 14,28 16,45C17,60 38,62 50,55Z"/><path d="M50,53C64,30 86,28 84,45C83,60 62,62 50,55Z"/></g><path d="M44,52C36,42 25,38 23,45M56,52C64,42 75,38 77,45" fill="none" stroke="#8a5200" stroke-width="1.5" stroke-linecap="round"/><rect x="43" y="46" width="14" height="15" rx="5" fill="#ffd98a" stroke="#8a5200" stroke-width="1.5"/>`, 'ss-psvg');

/** Where each hoop sits on the patch: the level seen from above, nudged so nothing overlaps. */
function patchLayout(level) {
  const hoops = level.hoops || [], pts = hoops.map((h, k) => ({ id: h.id, h, k, x: h.p[0] + h.p[1] * .25, y: h.p[2] - h.p[1] * .55 }));
  const home = { x: (level.home?.p?.[0] || 0), y: (level.home?.p?.[2] || 0) + 1, home: true };
  const all = [...pts, home], r = [24, 20, 16, 13.5, 12, 11][Math.min(5, Math.max(0, hoops.length - 1))];
  const xs = all.map(p => p.x), ys = all.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = 58 / Math.max(x1 - x0, y1 - y0, 1);
  for (const p of all) { p.r = p.home ? 6.5 : r; p.x = 50 + (p.x - (x0 + x1) / 2) * k; p.y = 50 + (p.y - (y0 + y1) / 2) * k; }
  for (let it = 0; it < 160; it++) {
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < .01) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); d = 1; }
      const push = (a.r + b.r + 4 - d) / 2; if (push > 0) { dx /= d; dy /= d; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; }
    }
    for (const p of all) { const m = 11 + p.r; p.x = Math.max(m, Math.min(100 - m, p.x)); p.y = Math.max(m - 2, Math.min(95 - m, p.y)); }
  }
  return { pts, home, r };
}
function threadPath(level, { pts, home, r }) {
  const seq = level.solution ? parse(level.solution) : (level.hoops || []).filter(h => h.target).map(h => ({ h: h.id, s: Math.sign(h.target) }));
  const v = [[home.x, home.y]];
  let prev = home;
  seq.forEach((l, i) => {
    const p = pts.find(q => q.id === l.h); if (!p) return;
    let dx = p.x - prev.x, dy = p.y - prev.y; const d = Math.hypot(dx, dy);
    if (d < .01) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
    const o = (i % 2 ? -1 : 1) * l.s * r * .55;
    v.push([p.x - dy * o, p.y + dx * o], [p.x + dx * (r + 5) + dy * o * .3, p.y + dy * (r + 5) - dx * o * .3]);
    prev = p;
  });
  const cl = a => Math.max(9, Math.min(91, a)), P = v.map(q => [cl(q[0]), cl(q[1])]), n = P.length, f = a => a.toFixed(1);
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], e = P[(i + 2) % n], t = .19;
    d += `C${f(b[0] + (c[0] - a[0]) * t)},${f(b[1] + (c[1] - a[1]) * t)} ${f(c[0] - (e[0] - b[0]) * t)},${f(c[1] - (e[1] - b[1]) * t)} ${f(c[0])},${f(c[1])}`;
  }
  return d;
}
const CORNER = [
  c => `<path d="M9,17Q10,10 17,9M12.6,12.6L18,18" ${c}/><circle cx="19" cy="19" r="1.3" ${c}/>`,
  c => `<path d="M9,13L13,9M9,18L18,9M9,23L23,9" ${c}/>`,
  c => `<path d="M14,9.5V18.5M9.5,14H18.5M10.8,10.8L17.2,17.2M17.2,10.8L10.8,17.2" ${c}/>`,
  c => `<path d="M9,9Q9,17 17,17Q17,9 9,9M9,9L20,20" ${c}/>`,
  c => `<path d="M9,20Q14,20 14,14Q20,14 20,9" ${c}/><circle cx="11" cy="11" r="1.4" ${c}/>`,
];
const layouts = new WeakMap();
function patchSVG(level, i, state) {
  if (level.bonus && state !== 'won') return wrapped();
  let L = layouts.get(level); if (!L) layouts.set(level, L = patchLayout(level));
  const id = 'ssp' + (++uid);
  const mot = p => {
    const [, c, sh, dark] = hue(p.id), k = p.r / 12.5, neg = p.h.target < 0, at = `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`;
    if (state !== 'won') return `<g transform="${at} scale(${k.toFixed(2)})"><path d="${SHAPE[sh]}" fill="none" stroke="#4c7f95" stroke-width="${(1.1 / k).toFixed(2)}" stroke-dasharray="${2.4 / k} ${1.8 / k}"/></g>`;
    if (p.h.kind === 'pin') return `<g transform="${at}"><g class="mot" style="--n:${p.k}"><g transform="scale(${k.toFixed(2)})">${pinLines('#8d93a0')}<path d="${SHAPE.pin}" fill="${c}"/><path d="${SHAPE.pin}" fill="url(#ss-satin)" stroke="#d9a5b8" stroke-width="1" stroke-dasharray="1.8 1.2"/></g></g></g>`;
    return `<g transform="${at}"><g class="mot" style="--n:${p.k}"><circle r="${p.r + 1}" fill="${neg ? 'none' : '#fff6e6'}" ${neg ? '' : 'fill-opacity=".92"'} stroke="${dark}" stroke-width="3.2"/><circle r="${p.r + 1}" fill="none" stroke="${c}" stroke-width="2.2" stroke-dasharray="3 .7"/><g transform="scale(${(k * .84).toFixed(2)})">${neg
      ? `<path d="${SHAPE[sh]}" fill="#fff6e6" fill-opacity=".9" stroke="${dark}" stroke-width="4.4" stroke-linejoin="round"/><path d="${SHAPE[sh]}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round" stroke-dasharray="2.6 .6"/>`
      : `<path d="${SHAPE[sh]}" fill="${c}" stroke="${dark}" stroke-width="1.6" stroke-linejoin="round"/><path d="${SHAPE[sh]}" fill="url(#ss-satin)"/>`}</g></g></g>`;
  };
  if (state !== 'won') return svg('0 0 100 100', `<rect width="100" height="100" fill="${['#f1e4cb', '#ecdcbf', '#f5ead6'][i % 3]}"/><rect width="100" height="100" fill="url(#ss-weave)"/>${state === 'open' ? L.pts.map(mot).join('') : '<path d="M13,13L20,20M20,13L13,20M80,13L87,20M87,13L80,20M13,80L20,87M20,80L13,87M80,80L87,87M87,80L80,87" stroke="#a98f67" stroke-width="1.7" stroke-linecap="round"/>'}`, 'ss-psvg');
  const [g, a, pat] = level.bonus ? GIFT : CLOTH[i % CLOTH.length], d = threadPath(level, L), c = `fill="none" stroke="${a}" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="2.6 1.3"`, cn = CORNER[level.bonus ? 2 : (i * 3 + (i / 5 | 0)) % 5](c);
  return svg('0 0 100 100', `<rect width="100" height="100" fill="${g}"/><rect width="100" height="100" fill="url(#ss-${pat})"/><rect width="100" height="100" fill="url(#ss-weave)"/>
<g class="crn">${[0, 90, 180, 270].map(q => `<g transform="rotate(${q} 50 50)">${cn}</g>`).join('')}<rect x="5" y="5" width="90" height="90" rx="2" fill="none" stroke="${a}" stroke-width="1.5" stroke-dasharray="4.5 2.8" stroke-linecap="round"/></g>
<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><path class="rev" d="${d}" pathLength="100" fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="101 101"/></mask>
<g mask="url(#${id})"><path d="${d}" fill="none" stroke="#fff3df" stroke-opacity=".75" stroke-width="4.6"/><path d="${d}" fill="none" stroke="#a3170f" stroke-width="3.2"/><path d="${d}" fill="none" stroke="#ff3b2f" stroke-width="2.3" stroke-dasharray="3.4 .7"/></g>
${L.pts.map(mot).join('')}<g transform="translate(${L.home.x.toFixed(1)} ${L.home.y.toFixed(1)})"><circle r="6.5" fill="#fff3df" stroke="#a3170f" stroke-width="1.4"/><circle r="4.6" fill="none" stroke="#a3170f" stroke-opacity=".4"/><path d="M-1.8,-1.8L1.8,1.8M1.8,-1.8L-1.8,1.8" stroke="#ff3b2f" stroke-width="1.6" stroke-linecap="round"/></g>
<g class="ndl" opacity="0"><path d="M-13,0C-13,-1.6 -9,-1.7 -7,-1.3L7,0L-7,1.3C-9,1.7 -13,1.6 -13,0Z" fill="#f2f5f8" stroke="#30343f" stroke-width=".8"/></g>`, 'ss-psvg');
}

/* ---------- how it works ---------- */
function steps(still) {
  const an = (attr, values, times, extra = '') => still ? '' : `<animate attributeName="${attr}" values="${values}" keyTimes="${times}" dur="4s" repeatCount="indefinite" ${extra}/>`;
  const hoop = (x, front) => ['#8a5200" stroke-width="7', '#ffb81c" stroke-width="4.6'].map(s => `<path d="M${x},12A9,24 0 0 ${front ? 1 : 0} ${x},60" fill="none" stroke="${s}"/>`).join('');
  const draw = (d, times, vals) => `<path d="${d}" pathLength="100" fill="none" stroke="#ff3b2f" stroke-width="4" stroke-linecap="round" stroke-dasharray="100 120">${an('stroke-dashoffset', vals, times)}</path>`;
  const ndl = (d, times, pts, more = '') => still ? '' : `<path d="M-2,0C-2,-3 3,-3 6,-2.4L22,0L6,2.4C3,3 -2,3 -2,0Z" fill="#e6eaf0" stroke="#454b58" stroke-width="1.3"><animateMotion path="${d}" keyPoints="${pts}" keyTimes="${times}" calcMode="linear" dur="4s" rotate="auto" repeatCount="indefinite"/>${more}</path>`;
  const pic = (b, label) => `<svg viewBox="0 0 130 86" role="img" aria-label="${label}">${b}</svg>`;
  const mini = (x, neg, vals, times) => `<g transform="translate(${x} 72) scale(.6)"><g${still ? '' : ' opacity="0"'}>${beadBody('A', neg)}${an('opacity', vals, times)}</g></g>`;
  const d1 = 'M6,44C30,56 44,30 66,36S100,42 106,32', d2 = 'M6,28C30,14 60,22 84,26C112,30 108,50 84,48C60,46 40,56 14,52';
  const loose = 'M24,40C40,14 60,20 78,28C122,40 112,64 80,56C60,50 30,66 24,40', tight = 'M24,40C40,36 52,35 64,34C82,33 82,41 64,41C52,42 40,42 24,40';
  return [
    [pic(`${hoop(66, 0)}${draw(d1, '0;.45;1', '100;0;0')}${ndl(d1, '0;.45;1', '0;1;1')}${hoop(66, 1)}${mini(65, 0, '0;0;1;1', '0;.3;.38;1')}`, 'A needle flies through a hoop and a bead appears'), 'Fly through a hoop', 'It adds a bead to your string.'],
    [pic(`${hoop(62, 0)}${draw(d2, '0;.6;1', '100;0;0')}${ndl(d2, '0;.6;1', '0;1;1')}${hoop(62, 1)}${still ? mini(52, 0) + mini(74, 1) + '<path d="M40,72H86" stroke="#7a1f3d" stroke-width="3"/>' : mini(52, 0, '0;0;1;1;0;0', '0;.2;.25;.62;.7;1') + mini(74, 1, '0;0;1;1;0;0', '0;.46;.5;.62;.7;1')}`, 'The needle goes back through the same hoop and both beads vanish'), 'Go straight back', 'The two beads cancel. Undone!'],
    [pic(`${hoop(70, 0)}<path d="${still ? tight : loose}" pathLength="100" fill="none" stroke="#ff3b2f" stroke-width="4" stroke-linecap="round" stroke-dasharray="100 120">${an('stroke-dashoffset', '100;0;0', '0;.5;1')}${an('d', `${loose};${loose};${tight};${tight}`, '0;.55;.68;1')}</path>${ndl(loose, '0;.5;1', '0;1;1', an('opacity', '1;1;0;0', '0;.5;.55;1'))}${hoop(70, 1)}<g transform="translate(20 40) scale(.62)"><circle r="16" fill="#fff3df" stroke="#7d5200" stroke-width="2"/><path d="M-4,-4L4,4M4,-4L-4,4" stroke="#ff3b2f" stroke-width="3" stroke-linecap="round"/></g>`, 'The thread returns to the button and pulls tight round the hoop'), 'Come home', 'The thread pulls tight round what it holds.'],
  ].map(([p, t, s], i) => `<li>${p}<div><b>${i + 1}. ${t}</b><span>${s}</span></div></li>`).join('');
}

const TITLE = (() => {
  const t = a => `<text x="380" y="118" text-anchor="middle" ${a}>Slipstitch</text>`, sw = 'M668,120C742,112 748,158 660,163C500,172 300,140 150,160C70,170 28,150 24,176';
  return `<h1><svg viewBox="0 0 760 196" class="ss-title" role="img" aria-label="Slipstitch"><path d="${sw}" fill="none" stroke="#8f150e" stroke-width="9" stroke-linecap="round"/>
<g font-family="Chango,Nunito,sans-serif" font-size="112" stroke-linejoin="round">${t('fill="#0a2f36" stroke="#0a2f36" stroke-width="30" opacity=".32" transform="translate(0 8)"')}${t('fill="#fff3df" stroke="#c9ab78" stroke-width="30"')}${t('fill="#fff3df" stroke="#fff3df" stroke-width="26"')}${t('fill="#0e4f57" stroke="#0e4f57" stroke-width="2"')}${t('fill="none" stroke="#ffd89b" stroke-width="2.6" stroke-dasharray="7 5" stroke-linecap="round"')}</g>
<path d="${sw}" fill="none" stroke="#ff3b2f" stroke-width="6.4" stroke-linecap="round"/><path d="${sw}" fill="none" stroke="#ffa198" stroke-width="2" stroke-dasharray="3 6"/>
</svg></h1>`;
})();

/** Small canvas weave used behind every linen surface. */
function linen(base, warp) {
  const c = document.createElement('canvas'); c.width = c.height = 120; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 120, 120); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 120; i += 2) for (const v of [0, 1]) {
    x.fillStyle = rnd() < .5 ? `rgba(${warp},${.03 + rnd() * .1})` : `rgba(255,255,255,${.06 + rnd() * .2})`;
    v ? x.fillRect(0, i, 120, 1) : x.fillRect(i, 0, 1, 120);
    if (rnd() < .3) { x.fillStyle = `rgba(${warp},.1)`; const l = 10 + rnd() * 30; v ? x.fillRect(rnd() * 90, i, l, 1) : x.fillRect(i, rnd() * 90, 1, l); }
  }
  return `url(${c.toDataURL()})`;
}

export function createUI(root, on = {}) {
  const doc = document, reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!doc.querySelector('link[href*="Chango"]')) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Chango&family=Nunito:wght@600;700;800;900&display=swap'; doc.head.append(l); }
  const ss = doc.createElement('div'); ss.className = 'ss'; root.append(ss);
  ss.style.setProperty('--linen', linen('#f4e8d1', '120,86,40')); // one small texture for every label
  const $ = (sel, el = ss) => el.querySelector(sel), $$ = (sel, el = ss) => [...el.querySelectorAll(sel)];
  const plate = (cls, act, label, extra = '') => `<button type="button" class="ss-plate ${cls}" data-act="${act}" ${extra}><i></i><span>${label}</span><i></i></button>`;
  const round = (act, label, ic) => `<button type="button" class="ss-round" data-act="${act}" aria-label="${label}" title="${label}">${ic}</button>`;

  ss.innerHTML = `${DEFS}
<div class="ss-hud" hidden>
  <div class="ss-marks" aria-hidden="true"></div>
  <div class="ss-goals" role="list" aria-label="Goals"></div>
  <div class="ss-run" hidden><div class="ss-score"><small>Score</small><b>0</b></div><div class="ss-clock"><small>Seconds</small><b>0</b></div></div>
  <div class="ss-top"><div class="ss-label"><b></b><p></p></div><div class="ss-ready" hidden></div>
    <div class="ss-moth" role="status" hidden>${IC.moth}<span><b>Moth on your thread!</b><em>Fly close to shoo it</em><u><i></i></u></span></div></div>
  <div class="ss-side"><div class="ss-btns">${round('overview', 'Look from above (hold)', IC.eye)}${round('mute', 'Sound', IC.sound)}${round('restart', 'Restart', IC.restart)}${round('pause', 'Pause', IC.pause)}</div>
    <div class="ss-spool"><svg viewBox="0 0 68 88" aria-hidden="true"><path d="M12,14V74H52V14Z" fill="#8a5426"/><path d="M14,16V72" stroke="#fff" stroke-opacity=".25" stroke-width="3"/>
      <g class="wound"><rect class="yarn" x="8" y="14" width="48" height="60" rx="3" fill="#ff3b2f"/><g class="rows" stroke="#b01b12" stroke-width="1.5">${Array.from({ length: 11 }, (_, i) => `<path d="M8,${20.5 + i * 5}L56,${17.5 + i * 5}"/>`).join('')}</g><rect class="shade" x="8" y="14" width="13" height="60" fill="#fff" fill-opacity=".2"/></g>
      <g fill="#e0a868" stroke="#6d4018" stroke-width="1.8"><rect x="2" y="4" width="60" height="11" rx="5"/><rect x="2" y="73" width="60" height="11" rx="5"/></g><path d="M8,7.4H40" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
      <g class="par"><path d="M4,0H60" stroke="#1d1b2e" stroke-width="4.4"/><path d="M4,0H60" stroke="#ffd34d" stroke-width="2.4"/><circle cx="61" r="5" fill="#f5b92e" stroke="#7d5200" stroke-width="1.6"/></g></svg>
      <div class="ss-left"><b>0</b><small>left</small></div></div></div>
  <div class="ss-foot"><div class="ss-tip" role="status" hidden></div>
    <div class="ss-string" role="img" aria-label="Your thread is empty"><span class="hm">${fourHole('#fff3df', '#7d5200', '', '#7d5200')}</span><span class="nd">${IC.needle}</span></div><div class="ss-skip"></div></div>
  <div class="ss-touch" aria-hidden="true"><div class="ring" hidden><i></i></div></div>
  <button type="button" class="ss-thumb slow" aria-label="Slow down (hold)">${IC.slow}<span>Slow</span></button>
  <button type="button" class="ss-thumb fast" aria-label="Speed up (hold)">${IC.fast}<span>Fast</span></button>
</div>
<div class="ss-toasts" role="status" aria-live="polite"></div>
<main class="ss-screen ss-menu" tabindex="-1" hidden aria-label="Main menu"><div class="in">
  <div class="ss-lead">${TITLE}<p class="ss-tag">Fly the needle. Loop the hoops. Come home and pull tight.</p><div class="ss-acts"></div></div>
  <section class="ss-quiltbox" aria-label="Story quilt"><div class="rail"><i></i><i></i><i></i></div><div class="ss-quilt"></div><div class="ss-cap"></div></section>
  <section class="ss-how" aria-label="How it works"><h2>How it works</h2><ol>${steps(reduced.matches)}</ol></section>
</div></main>
<div class="ss-screen ss-modal" tabindex="-1" data-s="pause" hidden role="dialog" aria-modal="true" aria-label="Paused"><div class="ss-card slim"><div class="body"></div></div></div>
<div class="ss-screen ss-modal" tabindex="-1" data-s="result" hidden role="dialog" aria-modal="true" aria-label="Result"><div class="ss-card"><div class="body"></div></div></div>`;

  const hud = $('.ss-hud'), menu = $('.ss-menu'), pause = $('[data-s=pause]'), result = $('[data-s=result]'), toasts = $('.ss-toasts');
  const el = { goals: $('.ss-goals'), label: $('.ss-label'), ready: $('.ss-ready'), run: $('.ss-run'), score: $('.ss-score'), clock: $('.ss-clock'), moth: $('.ss-moth'), string: $('.ss-string'), tip: $('.ss-tip'), skip: $('.ss-skip'), spool: $('.ss-spool'), marks: $('.ss-marks'), ring: $('.ring'), wound: $('.wound'), par: $('.par') };
  const T = { score: $('b', el.score), clock: $('b', el.clock), left: $('.ss-left b'), chew: $('.ss-moth u i'), yarn: $('.yarn'), shade: $('.shade'), rows: $$('.rows path'), nd: $('.nd'), knob: $('.ring i') };
  let byKey = false, muted = false, levels = [], timers = [], raf = 0, touch = false;
  const after = (ms, f) => { timers.push(setTimeout(f, ms)); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); };
  const anim = (node, frames, o) => { if (!reduced.matches && node.animate) node.animate(frames, o); };
  const setTouch = v => { touch = v; ss.classList.toggle('touch', v); el.ready.textContent = v ? 'Tap to fly, drag to steer' : 'Click to fly, point to steer'; el.skip.textContent = v ? 'Tap to skip' : 'Click to skip'; };
  setTouch(matchMedia('(pointer:coarse)').matches);

  /* ---------- actions ---------- */
  function show(which, keepHud) {
    for (const s of [menu, pause, result]) s.hidden = s !== which;
    if (!keepHud) hud.hidden = true;
    const flying = !hud.hidden && !which;
    doc.documentElement.classList.toggle('ss-flying', flying);
    hud.inert = !!which; if (!flying) dropTouch();
    if (which) (byKey && which.querySelector('[data-first]') || which).focus({ preventScroll: true });
    else if (ss.contains(doc.activeElement)) doc.activeElement.blur();
  }
  function setMuted(b) {
    muted = !!b;
    for (const x of $$('[data-act=mute]')) { x.setAttribute('aria-pressed', !muted); if (x.classList.contains('ss-round')) x.innerHTML = muted ? IC.mute : IC.sound; else x.querySelector('span').textContent = muted ? 'Sound off' : 'Sound on'; }
  }
  const acts = {
    play: b => on.play?.(+b.dataset.i), endless: () => on.endless?.(), next: () => on.next?.(), menu: () => on.menu?.(),
    resume: () => { show(null, true); on.resume?.(); }, restart: () => { if (!pause.hidden) show(null, true); on.restart?.(); },
    pause: () => on.pause ? on.pause() : window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })),
    mute: () => { setMuted(!muted); on.mute?.(muted); }, how: () => $('.ss-how').scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' }),
  };
  addEventListener('keydown', () => { byKey = true; }, true); addEventListener('pointerdown', () => { byKey = false; }, true);
  ss.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.act || b.dataset.act === 'overview') return;
    if (b.getAttribute('aria-disabled') === 'true') { anim(b, [{ transform: 'none' }, { transform: 'rotate(-2deg)' }, { transform: 'rotate(2deg)' }, { transform: 'none' }], 240); caption(+b.dataset.i); return; }
    on.click?.(); if (hud.contains(b)) b.blur();
    acts[b.dataset.act]?.(b);
  });
  ss.addEventListener('keydown', e => {
    if (e.repeat && (e.key === ' ' || e.key === 'Enter')) return e.preventDefault(); // still holding boost when a screen opens
    const scr = e.target.closest('.ss-screen'); if (!scr) return;
    if (e.target === scr) { if (/^(Arrow|Enter| |Tab)/.test(e.key) && !e.shiftKey) { $('[data-first]', scr).focus(); e.preventDefault(); } return; }
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (k) {
      const a = e.target.getBoundingClientRect(), ax = a.x + a.width / 2, ay = a.y + a.height / 2; let best, bs = 1e9;
      for (const b of $$('button', scr)) { if (b === e.target || !b.offsetWidth) continue; const r = b.getBoundingClientRect(), dx = r.x + r.width / 2 - ax, dy = r.y + r.height / 2 - ay, f = dx * k[0] + dy * k[1], s = Math.abs(dx * k[1]) + Math.abs(dy * k[0]); if (f > 4 && f + s * 2.2 < bs) { bs = f + s * 2.2; best = b; } }
      if (best) { best.focus(); e.preventDefault(); }
    }
    if (e.key === 'Tab' && scr.classList.contains('ss-modal')) { const b = $$('button', scr), i = b.indexOf(e.target); if (e.shiftKey ? i <= 0 : i === b.length - 1) { b[e.shiftKey ? b.length - 1 : 0].focus(); e.preventDefault(); } }
  });
  const hold = (b, f) => { // press-and-hold, by pointer or keyboard
    let down = false; const set = v => { if (v !== down) { down = v; b.classList.toggle('down', v); f(v); } };
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(t, () => set(false));
    b.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') set(true); }); b.addEventListener('keyup', () => set(false));
    b.addEventListener('contextmenu', e => e.preventDefault()); return () => set(false);
  };

  /* ---------- touch steering ---------- */
  const touchInput = { x: 0, y: 0, boost: false, brake: false, active: false }, RING = 58;
  const release = [hold($('.ss-thumb.fast'), v => touchInput.boost = v), hold($('.ss-thumb.slow'), v => touchInput.brake = v), hold($('[data-act=overview]'), v => on.overview?.(v))];
  let tid = null, ox = 0, oy = 0;
  const letGo = () => { tid = null; touchInput.x = touchInput.y = 0; touchInput.active = false; el.ring.hidden = true; };
  function dropTouch() { letGo(); release.forEach(f => f()); }
  addEventListener('pointerdown', e => {
    const t = e.pointerType === 'touch'; if (t !== touch) setTouch(t);
    if (!t || tid !== null || H.last.cinch || !doc.documentElement.classList.contains('ss-flying') || e.target.closest?.('button')) return;
    tid = e.pointerId; ox = e.clientX; oy = e.clientY; touchInput.active = true; touchInput.x = touchInput.y = 0;
    el.ring.hidden = false; el.ring.style.transform = `translate(${ox}px,${oy}px)`; T.knob.style.transform = '';
  }, { passive: true });
  addEventListener('pointermove', e => {
    if (e.pointerId !== tid) return;
    let x = (e.clientX - ox) / RING, y = (e.clientY - oy) / RING; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    touchInput.x = x; touchInput.y = -y; T.knob.style.transform = `translate(${x * RING}px,${y * RING}px)`;
  }, { passive: true });
  const end = e => { if (e.pointerId === tid) letGo(); };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);

  /* ---------- menu ---------- */
  let prog = {}, unlocked = 0, suggest = 0;
  const starsOf = l => prog[l.id]?.stars, isOpen = (l, i) => l.bonus || i <= unlocked || starsOf(l) != null;
  const nameOf = (l, i) => l.bonus ? l.name : `${i + 1}. ${l.name}`;
  function caption(i) {
    const l = levels[i]; if (!l) return;
    $('.ss-cap').innerHTML = `<span><small></small><b></b></span>${isOpen(l, i) ? golds(starsOf(l) || 0) : '<em>Sew the patch before it first</em>'}`;
    $('.ss-cap small').textContent = l.bonus ? 'A present for you' : l.chapter || 'Story'; $('.ss-cap b').textContent = nameOf(l, i);
  }
  function showMenu({ levels: ls = [], progress = {}, unlocked: u = 0, best = 0, muted: m } = {}) {
    clearTimers(); levels = ls; prog = progress; unlocked = u;
    const won = ls.filter(l => starsOf(l) != null).length, all = ls.length && won === ls.length;
    let first = ls.findIndex((l, i) => starsOf(l) == null && !l.bonus && i <= u); if (first < 0) first = ls.findIndex((l, i) => starsOf(l) == null && isOpen(l, i));
    suggest = Math.max(0, first);
    $('.ss-acts').innerHTML = `${plate('go', 'play', '', `data-i="${suggest}" data-first`)}${plate('alt', 'endless', '')}<div class="two">${plate('plain small', 'mute', '')}${plate('plain small howbtn', 'how', 'How it works')}</div>`;
    $('.go span').innerHTML = '<b></b><small></small>'; $('.go b').textContent = won ? all ? 'Play again' : 'Keep sewing' : 'Start sewing'; $('.go small').textContent = ls[suggest] ? nameOf(ls[suggest], suggest) : '';
    $('.alt span').innerHTML = `<b>Free stitch</b><small>${best ? 'Best ' + Math.round(best) : 'See how far you get'}</small>`;
    layoutQuilt();
    $('.ss-quilt').innerHTML = ls.map((l, i) => {
      const s = starsOf(l), st = s != null ? 'won' : isOpen(l, i) ? 'open' : 'locked';
      return `<button type="button" class="ss-patch ${st}${l.bonus ? ' gift' : ''}${i === suggest && !all ? ' now' : ''}" data-act="play" data-i="${i}" ${st === 'locked' ? 'aria-disabled="true"' : ''}>${patchSVG(l, i, st)}${st === 'won' ? `<span class="g">${[1, 2, 3].map(k => gold(k <= s)).join('')}</span>` : l.bonus ? '' : `<span class="n">${i + 1}</span>`}</button>`;
    }).join('') + Array.from({ length: 6 }, (_, k) => `<span class="ss-patch scrap" aria-hidden="true">${scrap(CLOTH[(k * 5 + 1) % 12])}</span>`).join('');
    layoutQuilt();
    $$('.ss-quilt button').forEach((b, i) => { const l = ls[i], s = starsOf(l); b.setAttribute('aria-label', `${nameOf(l, i)}, ${s != null ? `${s} of 3 gold buttons` : isOpen(l, i) ? 'not sewn yet' : 'locked'}`); b.onfocus = b.onpointerenter = () => caption(i); b.onpointerleave = () => caption(suggest); });
    caption(suggest); setMuted(m ?? muted); show(menu); menu.scrollTop = 0;
  }
  function layoutQuilt() {
    const n = levels.length || 1, wide = innerWidth / innerHeight > 1.15, cols = wide ? Math.max(3, Math.ceil(Math.sqrt(n * 1.25))) : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols);
    $('.ss-quiltbox').style.setProperty('--cols', cols); $('.ss-quiltbox').style.setProperty('--rows', rows);
    $$('.scrap').forEach((s, i) => s.hidden = i >= cols * rows - n);
  }
  addEventListener('resize', () => { if (!menu.hidden) layoutQuilt(); });

  /* ---------- HUD ---------- */
  const H = { hoops: null, cards: [], goal: null, rules: [], raw: [], red: [], beads: [], used: 0, last: {}, level: null, popAt: 0, dirty: false, measure: false };
  const shrinkLabel = () => after(3200, () => el.label.classList.add('min'));
  function showHud(level = {}) {
    if (level.resume && H.level) { hud.hidden = false; return show(null, true); }
    clearTimers(); H.level = level; H.hoops = null; H.cards = []; H.goal = level.goal || null; H.raw = []; H.red = []; H.used = 0; H.last = {}; H.popAt = 0;
    $$('.bd', el.string).forEach(b => b.remove()); H.beads = []; size(); el.string.classList.remove('ready');
    el.goals.innerHTML = ''; hud.classList.remove('cinch'); markers();
    if (level.hoops) cards(level.hoops);
    if (innerWidth > 600 && innerHeight > 520) el.tip.before(el.ready); else el.label.after(el.ready);
    el.label.className = 'ss-label'; $('b', el.label).textContent = level.endless ? 'Free stitch' : level.name || ''; $('p', el.label).textContent = level.brief || (level.endless ? 'Beat the clock. Every stitch adds seconds. A mistake costs 8.' : '');
    shrinkLabel(); el.ready.hidden = true;
    el.run.hidden = !level.endless; hud.classList.toggle('endless', !!level.endless); el.clock.hidden = true; T.score.textContent = '0'; el.moth.hidden = true; tip(touch && level.touchTip || level.tip, true);
    const par = level.par && level.spool; el.par.style.display = par ? '' : 'none'; if (par) el.par.setAttribute('transform', `translate(0 ${74 - 60 * Math.max(0, 1 - level.par / level.spool)})`);
    hud.hidden = false; show(null, true);
    updateHud({ word: [], counts: {}, used: 0, spool: level.spool });
  }
  const signed = v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0';
  const dockTip = () => { el.tip.className = 'ss-tip dock'; after(6000, () => el.tip.classList.add('gone')); };
  const tip = (t, big) => { el.tip.hidden = !t; el.tip.className = 'ss-tip'; if (t) { if (!big) dockTip(); el.tip.textContent = t; anim(el.tip, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); } };
  function cards(hoops) {
    H.cards = []; let html = '';
    for (const h of hoops) {
      const pin = h.kind === 'pin', t = h.target; if (!pin && t == null) continue;
      H.cards.push({ id: h.id, pin, t, val: 0 });
      html += pin ? `<div class="ss-goal pin" role="listitem">${bead(h.id, false)}<span class="txt">Must stay empty</span>${IC.tick}</div>`
        : `<div class="ss-goal" role="listitem">${bead(h.id, t < 0)}<span class="num"><b>0</b><i>wants ${signed(t)}</i></span>${IC.tick}</div>`;
    }
    const g = H.goal || {}; H.rules = [];
    const row = (type, ids, body, label) => { H.rules.push({ type, ids }); return `<div class="rule" role="img" aria-label="${label}">${body}${IC.tick}</div>`; };
    let r = g.holds ? row('holds', null, `${IC.hang}<span class="txt">Must hold</span>`, 'The stitch must hold') : '';
    const cut = (ids, falls) => row(falls ? 'fallsWithout' : 'holdsWithout', ids, `<span class="cut">${IC.scissors}${ids.map(i => bead(i, false)).join('')}</span>${IC.arrow}${falls ? IC.fall : IC.hang}`, `Snip the ${ids.map(i => hue(i)[0].toLowerCase()).join(' and ')} hoop and the stitch ${falls ? 'falls' : 'stays up'}`);
    for (const ids of g.fallsWithout || []) r += cut(ids, true); for (const ids of g.holdsWithout || []) r += cut(ids, false);
    if (r) html += `<div class="ss-goal rules" role="listitem">${r}</div>`;
    el.goals.innerHTML = html; el.goals.classList.toggle('many', H.cards.length + H.rules.length > 4);
    const n = $$('.ss-goal:not(.rules)', el.goals); H.cards.forEach((c, i) => { c.el = n[i]; c.b = $('.num b', n[i]); }); $$('.rule', el.goals).forEach((e, i) => H.rules[i].el = e);
    H.hoops = hoops; H.dirty = H.measure = true;
  }
  const sameHoops = (a, b) => { if (a === b) return true; if (!a || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id || a[i].target !== b[i].target || a[i].kind !== b[i].kind) return false; return true; };
  const size = () => { // beads shrink so any string fits between the edges (and the thumb buttons when low)
    const n = H.red.length, w = innerWidth, room = Math.min(w - 24, innerHeight <= 520 ? w - 200 : 800) - (w <= 600 ? 124 : 172), d = Math.round(Math.max(13, Math.min(w <= 600 ? 36 : 42, room / Math.max(1, n) - 4)));
    if (d !== H.d) { H.d = d; el.string.style.setProperty('--d', d + 'px'); }
  };
  const mkBead = l => { const s = doc.createElement('span'); s.className = 'bd'; s.innerHTML = bead(l.h, l.s < 0); return s; };
  const pop = node => { node.classList.add('pop'); setTimeout(() => node.remove(), reduced.matches ? 350 : 640); };
  function setWord(word, quiet) {
    const next = reduce(word), old = H.red; let k = 0; while (k < old.length && k < next.length && old[k].h === next[k].h && old[k].s === next[k].s) k++;
    const gone = H.beads.splice(k);
    if (quiet) gone.forEach(b => b.remove());
    else if (gone.length) {
      if (gone.length === 1 && next.length === k) { const g = mkBead({ h: old[k].h, s: -old[k].s }); g.classList.add('mate'); gone[0].after(g); pop(g); }
      gone.forEach(pop); H.popAt = performance.now();
    }
    for (let i = k; i < next.length; i++) { const b = mkBead(next[i]); b.classList.add('in'); T.nd.before(b); H.beads.push(b); }
    H.red = next.map(l => ({ h: l.h, s: l.s })); size();
    el.string.setAttribute('aria-label', next.length ? 'On your thread: ' + next.map(l => `${hue(l.h)[0].toLowerCase()} ${l.s > 0 ? 'solid' : 'hollow'}`).join(', ') : 'Your thread is empty');
  }
  function goals(counts) {
    const tight = cyclicReduce(H.red), ev = H.hoops ? evaluate(H.red, H.hoops, H.goal || {}) : null;
    for (const c of H.cards) {
      const got = counts[c.id] || 0; let ok, bad;
      if (c.pin) { bad = tight.some(l => l.h === c.id); ok = !bad; }
      else {
        const v = c.t < 0 ? -got : got; ok = got === c.t && (c.t !== 0 || tight.length > 0); bad = got !== c.t && (c.t ? v < 0 || v > Math.abs(c.t) : true);
        if (got !== c.val) { c.val = got; c.b.textContent = signed(got); anim(c.el, [{ transform: 'none' }, { transform: 'scale(1.14) rotate(-2deg)' }, { transform: 'none' }], 260); }
      }
      if (c.ok !== ok) { c.ok = ok; c.el.classList.toggle('ok', ok); }
      if (c.bad !== bad) { c.bad = bad; c.el.classList.toggle('bad', bad); }
    }
    if (!ev) return;
    for (const r of H.rules) { const c = ev.checks.find(q => q.type === r.type && (!r.ids || q.ids === r.ids)), ok = !!c?.ok && tight.length > 0; if (ok !== r.ok) { r.ok = ok; r.el.classList.toggle('ok', ok); } }
    el.string.classList.toggle('ready', ev.win && H.raw.length > 0);
  }
  const NONE = [], NOC = {};
  function updateHud(s) {
    const L = H.last;
    if (s.hoops && !sameHoops(H.hoops, s.hoops)) { if (s.goal) H.goal = s.goal; cards(s.hoops); }
    const w = s.word || NONE; let ch = w.length !== H.raw.length; if (!ch) for (let i = 0; i < w.length; i++) if (w[i].h !== H.raw[i].h || w[i].s !== H.raw[i].s) { ch = true; break; }
    const used = s.used || 0;
    if (ch) { H.raw = w.map(l => ({ h: l.h, s: l.s })); setWord(H.raw, used < H.used - .5); H.dirty = true; }
    H.used = used;
    if (H.dirty) { H.dirty = false; goals(s.counts || NOC); }
    if (!!s.cinch !== !!L.cinch) { L.cinch = !!s.cinch; hud.classList.toggle('cinch', L.cinch); if (L.cinch) release.forEach(f => f()); }
    if (!!s.ready !== !!L.ready) { L.ready = !!s.ready; el.ready.hidden = !L.ready; hud.classList.toggle('waiting', L.ready); clearTimers(); if (L.ready) el.label.classList.remove('min'); else { shrinkLabel(); dockTip(); } }
    const spool = s.spool || H.level?.spool || 0;
    if (spool) {
      const f = Math.max(0, Math.min(1, 1 - used / spool)), px = Math.round(f * 120) / 2, left = Math.ceil(f * spool);
      if (px !== L.px) {
        L.px = px; const y = 74 - px; T.yarn.setAttribute('height', px); T.yarn.setAttribute('y', y); T.shade.setAttribute('height', px); T.shade.setAttribute('y', y);
        for (let i = 0; i < 11; i++) { const v = 17.5 + i * 5 > y; if (T.rows[i].v !== v) { T.rows[i].v = v; T.rows[i].style.display = v ? '' : 'none'; } }
        const low = f < .2; if (low !== L.low) { L.low = low; el.spool.classList.toggle('low', low); }
      }
      if (left !== L.left) { L.left = left; T.left.textContent = left; }
    }
    if (s.score !== undefined && s.score !== L.score) { if (L.score !== undefined) anim(el.score, [{ transform: 'scale(1.2)' }, { transform: 'none' }], 300); L.score = s.score; T.score.textContent = Math.round(s.score); }
    if (s.time !== undefined) { const c = Math.max(0, Math.ceil(s.time)); if (c !== L.clock) { if (L.clock === undefined) el.clock.hidden = false; const hot = c <= 10; if (hot !== L.hot) { L.hot = hot; el.clock.classList.toggle('hot', hot); } L.clock = c; T.clock.textContent = c; } }
    const dg = s.danger === true ? 1 : Math.round((s.danger || 0) * 25) / 25;
    if (dg !== L.dg) { if (!dg !== !L.dg) { el.moth.hidden = !dg; if (dg) $$('.ss-toast.moth').forEach(t => t.remove()); } L.dg = dg; T.chew.style.transform = `scaleX(${dg})`; }
    if (s.tip !== undefined && s.tip !== L.tip) { L.tip = s.tip; if (s.tip !== el.tip.textContent || el.tip.hidden) tip(s.tip, s.ready); }
  }
  function cancelFx() { if (performance.now() - H.popAt > 500) anim(el.string, [{ transform: 'none' }, { transform: 'scale(1.06)' }, { transform: 'none' }], 300); }

  /* ---------- hoop markers ---------- */
  const pool = [], keep = { w: 0, h: 0, foot: 90 };
  const measure = () => { size(); keep.w = el.goals.offsetLeft + el.goals.offsetWidth + 36; keep.h = el.goals.offsetTop + el.goals.offsetHeight + 34; keep.foot = innerHeight - el.string.getBoundingClientRect().top + 34; };
  addEventListener('resize', () => { if (!hud.hidden) measure(); });
  function markers(list = NONE) {
    if (list.length && H.measure) { H.measure = false; measure(); }
    for (let i = 0; i < Math.max(list.length, pool.length); i++) {
      const m = list[i]; let p = pool[i];
      if (!m) { if (!p.off) { p.off = true; p.el.hidden = true; } continue; }
      if (!p) { p = pool[i] = { el: doc.createElement('div'), off: true }; p.el.className = 'mk'; p.el.innerHTML = '<svg class="pt" viewBox="-30 -30 60 60"><path d="M29,0L12,-13A17,17 0 0 1 12,13Z" fill="#fff3df" stroke="#1d1b2e" stroke-width="2" stroke-linejoin="round"/></svg><span class="fc"></span><em></em>'; p.pt = p.el.firstChild; p.fc = p.el.children[1]; p.em = p.el.lastChild; el.marks.append(p.el); }
      if (p.off) { p.off = false; p.el.hidden = false; }
      if (p.kind !== m.kind || p.id !== m.id) { p.kind = m.kind; p.id = m.id; p.el.dataset.kind = m.kind || 'hoop'; p.fc.innerHTML = m.kind === 'home' ? fourHole('#fff3df', '#7d5200', '', '#7d5200') : m.kind === 'moth' ? IC.moth : bead(m.id || 'A', false); }
      const lb = m.label == null ? '' : m.label; if (p.lb !== lb) { p.lb = lb; p.em.textContent = lb; }
      if (p.on !== !!m.on) { p.on = !!m.on; p.el.classList.toggle('on', p.on); }
      let x = Math.round(m.x), y = Math.round(m.y); if (!m.on) { x = Math.max(34, Math.min(innerWidth - 34, x)); y = Math.min(y, innerHeight - keep.foot); if (y < keep.h && x < keep.w) x = keep.w; if (y < 180) x = Math.min(x, innerWidth - 124); } const a = Math.round((m.angle || 0) * 57.3);
      if (x !== p.x || y !== p.y) { p.x = x; p.y = y; p.el.style.transform = `translate(${x}px,${y}px)`; }
      if (a !== p.a) { p.a = a; p.pt.style.transform = `rotate(${a}deg)`; }
    }
  }

  function toast(text, kind = 'info') {
    if (toasts.children.length > 1) toasts.firstChild.remove();
    const t = doc.createElement('div'); t.className = `ss-toast ${kind}`; const s = doc.createElement('span'); s.textContent = text; t.append(s); toasts.append(t);
    setTimeout(() => t.classList.add('out'), 2300); setTimeout(() => t.remove(), 2650);
  }

  /* ---------- pause and results ---------- */
  const row = (...b) => `<div class="ss-row">${b.join('')}</div>`;
  function showPause() {
    const g = touch ? [['Drag', 'steer'], ['Fast, Slow', 'hold with a thumb'], ['Eye', 'hold to look from above']] : [['Mouse', 'the needle follows it'], ['Arrows', 'steer too'], ['Space or hold click', 'faster'], ['Shift', 'slower, tighter turns'], ['Hold C', 'look from above'], ['R', 'restart']];
    $('.body', pause).innerHTML = `<h2>Tea break</h2><p class="lv"></p><dl class="ss-keys">${g.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
<div class="ss-col">${plate('go', 'resume', 'Carry on', 'data-first')}<div class="two">${plate('alt small', 'restart', 'Restart')}${plate('plain small', 'mute', '')}</div>${plate('plain small', 'menu', 'Back to the quilt')}</div>`;
    $('.lv', pause).textContent = H.level?.brief || (H.level?.endless ? 'Free stitch' : H.level?.name) || ''; setMuted(muted); show(pause, true);
  }
  const NUM = ['no times', 'once', 'twice', 'three times', 'four times'], times = n => NUM[n] || n + ' times';
  function explain(c, counts) {
    const nm = c.id && hue(c.id)[0], T1 = nm + ' hoop';
    if (c.type === 'pin') return c.ok ? 'Pincushion left alone' : 'The pincushion caught your thread. Go back out the way you went in, before you touch another hoop.';
    if (c.type === 'target') {
      if (c.ok) return c.want === 0 ? `${T1} ends up free` : `${T1} is wound just right`;
      const want = Math.abs(c.want), v = c.want < 0 ? -c.got : c.got, side = c.want < 0 ? 'hollow' : 'solid';
      if (c.want === 0) return `${T1} should end up free. Fly back through it the other way to undo it.`;
      if (c.got === 0) return c.id in counts ? `${T1} slipped off: you went in and back out again.` : `You missed the ${T1.toLowerCase()}. Fly in from its ${side} side.`;
      if (v < 0) return `${T1} is sewn backwards. Fly in from its ${side} side.`;
      return v < want ? `${T1} needs the thread through it ${times(want)}. You did it ${times(v)}.` : `${T1} is wound ${times(v)}. It only wants ${times(want)}.`;
    }
    const who = (c.ids || []).map(i => hue(i)[0].toLowerCase()).join(' and ') + ' hoop' + (c.ids?.length > 1 ? 's' : '');
    if (c.type === 'holds') return c.ok ? 'The stitch holds' : 'The thread slipped off everything, so nothing holds the picture up.';
    if (c.type === 'fallsWithout') return c.ok ? `Snip the ${who} and it falls` : `Snip the ${who} and the picture still hangs. It should fall.`;
    if (c.type === 'holdsWithout') return c.ok ? `Snip the ${who} and it stays up` : `Snip the ${who} and the picture falls. It should stay up.`;
    return '';
  }
  const REASON = { moth: ['Chewed through', 'A moth bit through your thread. Next time, fly close to shoo it off.'], spool: ['Out of thread', 'The spool ran empty before you got home. Slow down to turn tighter, and loop closer to the hoops.'] };
  function sewIn(host) {
    const rev = $('.rev', host), ndl = $('.ndl', host); if (reduced.matches || !rev) return; host.classList.add('sew');
    const len = rev.getTotalLength(), t0 = performance.now(), D = 1500, W = 420; rev.style.strokeDashoffset = 100;
    (function f(t) {
      const k = Math.max(0, Math.min(1, (t - t0 - W) / D)), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; rev.style.strokeDashoffset = 100 - 100 * e;
      const p = rev.getPointAtLength(len * e), q = rev.getPointAtLength(Math.min(len, len * e + 1));
      if (k < 1) { ndl.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${Math.atan2(q.y - p.y, q.x - p.x) * 57.3}) translate(12 0)`); raf = requestAnimationFrame(f); }
      ndl.setAttribute('opacity', k > 0 && k < 1 ? 1 : 0);
    })(t0);
  }
  function tape(used, par, spool) {
    const max = Math.max(spool || 0, used, par || 0) * 1.03 || 1, x = v => (6 + v / max * 268).toFixed(1);
    let ticks = ''; for (let i = 0; i <= 25; i++) ticks += `M${6 + i * 10.7},44V${i % 5 ? 38 : 32}`;
    return `<div class="ss-tape">${svg('0 0 280 50', `<rect x="1" y="28" width="278" height="18" rx="2" fill="#f7cf52" stroke="#7d5200" stroke-width="1.4"/><path d="${ticks}" stroke="#7d5200" stroke-width="1.2"/><path d="M6,18H${x(used)}" stroke="#a3170f" stroke-width="7" stroke-linecap="round"/><path d="M6,18H${x(used)}" stroke="#ff3b2f" stroke-width="5" stroke-linecap="round"/>${par ? `<path d="M${x(par)},6V46" stroke="#1d1b2e" stroke-width="1.8"/><circle cx="${x(par)}" cy="6" r="5" fill="#f5b92e" stroke="#7d5200" stroke-width="1.5"/>` : ''}`)}<p><span>Thread used <b>${Math.round(used)}</b></span>${par ? `<span>3 golds <b>${Math.round(par)}</b> · 2 golds <b>${Math.round(par * 1.35)}</b></span>` : ''}</p></div>`;
  }
  function showResult({ win, level = {}, result: res, used = 0, par, stars = 0, isLast, attempts = 0, failReason } = {}) {
    clearTimers(); res = res || {}; const b = $('.body', result); let i = levels.indexOf(level); if (i < 0) i = Math.max(0, levels.findIndex(l => l.id === level.id));
    result.dataset.kind = win ? 'win' : 'lose'; par = par ?? level.par;
    if (win) {
      b.innerHTML = `<div class="ss-win"><div class="ss-new">${level.hoops ? patchSVG(level, i, 'won') : ''}</div><div class="r"><h2>${stars > 2 ? 'Beautifully sewn!' : stars > 1 ? 'Neatly sewn!' : 'It holds!'}</h2><p class="lv"></p><div class="ss-prize">${golds(stars)}</div>${tape(used, par, level.spool)}
${stars < 3 && par ? '<p class="nudge">A shorter thread earns more gold.</p>' : ''}${row(isLast ? plate('go', 'menu', 'See the quilt', 'data-first') : plate('go', 'next', 'Next patch', 'data-first'), plate('plain small', 'restart', 'Sew again'), isLast ? '' : plate('plain small', 'menu', 'Quilt'))}</div></div>`;
    } else {
      const why = REASON[failReason], checks = why ? [] : res.checks || [], bad = checks.filter(c => !c.ok), counts = res.counts || {};
      // when nothing holds at all, "still falls" lines only repeat that, and "it falls" is no achievement
      const fails = bad.filter(c => !(res.slipped && c.type === 'holdsWithout')), list = [...fails, ...(checks.length > 5 && fails.length ? [] : checks).filter(c => c.ok && c.type !== 'pin' && !(res.slipped && (c.type === 'fallsWithout' || c.type === 'holds')))].slice(0, 5);
      b.innerHTML = `<h2>${why ? why[0] : res.slipped ? 'It slipped off' : bad.length < 2 ? 'So close' : 'Not quite'}</h2><p class="lv"></p>${why ? `<div class="ss-sorry">${failReason === 'moth' ? IC.moth : svg('0 0 64 88', '<path d="M12,14V74H52V14Z" fill="#a8703a" stroke="#6d4018" stroke-width="1.8"/><path d="M52,40C64,44 44,58 58,66S50,82 62,86" fill="none" stroke="#ff3b2f" stroke-width="3.4" stroke-linecap="round"/><g fill="#e0a868" stroke="#6d4018" stroke-width="1.8"><rect x="2" y="4" width="60" height="11" rx="5"/><rect x="2" y="73" width="60" height="11" rx="5"/></g>', 'ss-empty')}<p>${why[1]}</p></div>`
        : `<ul class="ss-why">${list.map(c => `<li class="${c.ok ? 'ok' : ''}">${c.id ? bead(c.id, c.want < 0) : c.ids ? bead(c.ids[0], false) : IC.hang}<span>${explain(c, counts)}</span>${c.ok ? IC.tick : IC.cross}</li>`).join('')}</ul>`}
${attempts >= 2 && level.hint ? '<div class="ss-hint"><b>A hint</b><p></p></div>' : ''}${row(plate('go', 'restart', 'Try again', 'data-first'), plate('plain small', 'menu', 'Quilt'))}`;
      const h = $('.ss-hint p', b); if (h) h.textContent = level.hint;
    }
    $('.lv', b).textContent = level.name || ''; show(result); $('.ss-card', result).scrollTop = 0;
    if (win) sewIn($('.ss-new', b));
  }
  function showEndlessResult({ score = 0, best = 0, failReason } = {}) {
    clearTimers(); const nb = score > 0 && score >= best, why = REASON[failReason]; result.dataset.kind = 'endless';
    $('.body', result).innerHTML = `<h2>${why ? why[0] : 'Off the needle'}</h2><p class="lv">Free stitch</p><div class="ss-big">${nb ? '<span class="rib">New best!</span>' : ''}<b>${Math.round(score)}</b><small>${nb ? 'Your best score yet' : 'Best ' + Math.round(best)}</small></div>${why ? `<p class="nudge">${why[1]}</p>` : ''}${row(plate('go', 'endless', 'Sew again', 'data-first'), plate('plain small', 'menu', 'Quilt'))}`;
    show(result);
  }
  setMuted(false);
  return { showMenu, showHud, updateHud, markers, toast, cancelFx, showPause, hidePause: () => { if (!pause.hidden) show(null, true); }, showResult, showEndlessResult, setMuted, hide: () => { clearTimers(); show(null); }, get isTouch() { return touch; }, touchInput, el: ss };
}
