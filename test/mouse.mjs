// Plays the real game in headless Chrome. Needs `npm i playwright`; CHROME=/path/to/chrome picks a browser.
// node test/mouse.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
const server = createServer(async (q, r) => {
  const path = normalize(q.url.split('?')[0]).replace(/^\/$/, '/index.html');
  try { const b = await readFile(join(root, path)); r.writeHead(200, { 'content-type': mime[extname(path)] || 'text/plain' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], failed = [];
const check = (name, ok, detail = '') => { console.log(ok ? 'ok  ' : 'FAIL', name, detail); if (!ok) failed.push(name); };

async function open() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/googleapis|gstatic/, r => r.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__slip, null, { timeout: 60000 });
  await page.evaluate(async () => {
  const G = window.G = __slip; G.stop();
  const mv = window.mv = (x, y) => dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, movementX: 9, movementY: 9, pointerType: 'mouse' }));
  window.key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
  window.start = i => { G.play(i, { calm: true }); mv(640, 360); G.launch(); mv(700, 360); G.step(3); mv(640, 360); G.step(3); };
  const {flyLevel}=await import('./core/autopilot.js');const D3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  // keep the pointer on a point of a known-good path a little ahead of the needle, as a person tracing a line would
  window.route=(i,wob)=>{const L=G.LEVELS[i],tr=flyLevel(L).trace;tr.push([...L.home.p]);G.play(i,{calm:true});for(const m of G.S.moths)m.mode='off';mv(640,360);G.launch();mv(700,360);G.step(1);
   let n=0,at=0,worst=0;while(G.state==='fly'&&n++<7200){const p=G.S.flight.p;
    for(let j=at;j<Math.min(tr.length,at+25);j++)if(D3(tr[j],p)<D3(tr[at],p))at=j;worst=Math.max(worst,D3(tr[at],p));
    let j=at;while(j<tr.length-1&&D3(tr[j],p)<2.6)j++;
    const d=tr[j].map((c,k)=>c-p[k]),l=Math.hypot(...d),C=G.camera.position,o=[p[0]-C.x,p[1]-C.y,p[2]-C.z],b=(o[0]*d[0]+o[1]*d[1]+o[2]*d[2])/l,c=o[0]**2+o[1]**2+o[2]**2-(625+21.2),t=-b+Math.sqrt(b*b-c);
    const v=C.clone().set(...p.map((q,k)=>q+d[k]/l*t)).project(G.camera);let x=v.x,y=v.y;const m=Math.max(Math.abs(x),Math.abs(y));if(m>.98){x*=.98/m;y*=.98/m}
    mv((x+1)*640+Math.sin(n*.07)*wob,(1-y)*360+Math.cos(n*.06)*wob);
    const slow=D3(tr[at],tr[Math.min(tr.length-1,at+1)])<.19;dispatchEvent(new KeyboardEvent(slow?'keydown':'keyup',{code:'ShiftLeft'}));G.step(1)}
   const used=Math.round(G.S.used),end=G.state;let g=0;while(G.state==='cinch'&&g++<2400)G.step(1);
   const w=G.save.stars[L.id]||0;delete G.save.stars[L.id];return { id: L.id, win: w > 0, used, par: L.par, off: +worst.toFixed(1) }};
  });
  return page;
}

const LEVELS = 17, WORKERS = 3;
const runs = Array.from({ length: LEVELS }, (_, i) => [[i, 0], [i, 15]]).flat();
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const page = await open();
  for (let job; (job = runs.shift());) {
    const r = await page.evaluate(([i, w]) => route(i, w), job);
    check(`${r.id} is winnable by mouse, ${job[1] ? 'shaky' : 'steady'} hand`, r.win, `thread ${r.used}, par ${r.par}`);
  }
  await page.close();
}));

const page = await open();
const r = await page.evaluate(() => {
  const o = {}, deg = 180 / Math.PI, f = () => G.S.flight;
  start(0); G.step(30); let a = [f().yaw, f().pitch]; G.step(60); o.drift = Math.hypot(f().yaw - a[0], f().pitch - a[1]) * deg;
  mv(960, 360); a = f().yaw; G.step(6); o.turn = (a - f().yaw) * deg;
  start(0); mv(640, 719); G.step(400); o.low = 99; o.jitter = 0;
  for (let i = 0, p = f().pitch; i < 300; i++) { G.step(1); o.low = Math.min(o.low, f().p[1]); o.jitter = Math.max(o.jitter, Math.abs(f().pitch - p)); p = f().pitch; }
  start(0); key('keydown', 'ArrowRight'); G.step(20); a = f().yaw; G.step(20); o.keys = a - f().yaw; key('keyup', 'ArrowRight');
  o.keysKeep = !G.S.mouse; mv(800, 360); G.step(2); o.mouseBack = G.S.mouse;
  key('keydown', 'KeyC'); G.step(120); const h = f().yaw; mv(100, 100); G.step(30); o.above = Math.abs(f().yaw - h); key('keyup', 'KeyC');
  G.pause(); const at = [...f().p]; G.step(30); o.paused = f().p.every((v, i) => v === at[i]);
  const touch = (type, x, y) => document.getElementById('view').dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, bubbles: true, button: 0 }));
  G.play(0, { calm: true }); G.launch(); G.step(5); touch('pointerdown', 300, 400); touch('pointermove', 358, 400); a = f().yaw; G.step(30); o.touch = a - f().yaw; o.touchOnly = !G.S.mouse; touch('pointerup', 358, 400);
  // resting pointer, far from the middle: nothing may steer until it really moves
  const rest = (fn, n = 30) => { const b = f().yaw; fn?.(); G.step(n); return Math.abs(f().yaw - b); };
  start(0); G.step(20); G.pause(); mv(1100, 500); document.querySelector('[data-act=resume]').click(); a = f().yaw; o.resumed = rest();
  start(0); touch('pointerdown', 300, 400); G.step(5); mv(1150, 360); G.step(5); touch('pointerup', 300, 400); o.lifted = rest();
  G.playEndless(); G.launch(); mv(1100, 150); key('keydown', 'ArrowRight'); G.step(5); key('keyup', 'ArrowRight'); G.S.used = 1e6; G.step(2); o.wiped = rest();
  start(0); mv(900, 360); G.step(60); key('keydown', 'KeyD'); G.step(1); key('keyup', 'KeyD'); o.jump = 0; mv(903, 360); mv(909, 360);
  const facing = () => G.camera.getWorldDirection(G.camera.position.clone()); for (let i = 0, d = facing(); i < 20; i++) { G.step(1); const e = facing(); o.jump = Math.max(o.jump, d.angleTo(e) * deg); d = e; }
  start(0); mv(1100, 360); G.step(30); key('keydown', 'KeyC'); G.step(90); key('keyup', 'KeyC'); o.backJump = 0;
  for (let i = 0, d = facing(), at = G.camera.position.clone(); i < 120; i++) { G.step(1); const e = facing(); if (i > 60) o.backJump = Math.max(o.backJump, d.angleTo(e) * deg); d = e; }
  o.bot = []; for (let i = 0; i < G.LEVELS.length; i++) { G.play(i, { bot: true, calm: true }); G.launch(); for (let n = 0; G.state !== 'cinch' && G.state !== 'result' && n < 9000; n++) G.step(1); if (!G.show?.result.win) o.bot.push(G.LEVELS[i].id); }
  G.playEndless(); G.launch(); for (let k = 0; k < 1200; k++) { mv(640 + 400 * Math.sin(k / 60), 360 + 200 * Math.cos(k / 45)); G.step(1); } o.endless = f().p.every(Number.isFinite);
  return o;
});
check('a centred pointer flies dead straight', r.drift < .01, r.drift);
check('the needle turns at least 30 degrees within 100 ms', r.turn > 30, r.turn.toFixed(1));
check('diving skims the quilt without sticking or shaking', r.low >= -41 && r.jitter < .03, `${r.low.toFixed(1)}, ${r.jitter.toFixed(3)}`);
check('arrow keys steer, and the mouse takes over again when it moves', r.keys > .1 && r.keysKeep && r.mouseBack);
check('dragging a finger steers', r.touch > .2 && r.touchOnly, r.touch);
check('the pointer is ignored while looking from above', r.above < .01, r.above);
check('resuming leaves the needle on course', r.resumed < .1, r.resumed);
check('lifting a finger does not steer to the mouse', r.lifted < .3, r.lifted);
check('losing a wave leaves keyboard players in charge', r.wiped < .15, r.wiped);
check('the view never jumps after a key tap', r.jump < 4, r.jump);
check('the view settles smoothly after looking from above', r.backJump < 6, r.backJump);
check('pause freezes the needle', r.paused);
check('the autopilot still wins every level', !r.bot.length, r.bot.join(' '));
check('Free stitch runs under the mouse', r.endless);
check('no page errors', !errors.length, errors.join('; '));
await browser.close(); server.close();
console.log(failed.length ? `${failed.length} failed` : 'all passed'); process.exitCode = failed.length ? 1 : 0;
