// SLIPSTITCH actors: thread, hoops, needle, home, moth, scissors, charm, bursts.
// Everything is procedural. Solid parts share one "craft" shader (felt, wood, brass,
// ribbon...) with per-vertex material ids, so a whole prop is a single draw call.
import * as THREE from 'three';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const col = (h) => new THREE.Color(h);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const VERMILION = '#ff3b2f', CREAM = '#fff3df', INK = '#1d1b2e';

const IDENT = {
  A: ['#ffb81c', 'star'], B: ['#8a5be0', 'moon'], C: ['#2fa8f5', 'drop'], D: ['#ff74b1', 'heart'], E: ['#9ed43a', 'leaf'],
};
const SHAPES = { star: 0, moon: 1, drop: 2, heart: 3, leaf: 4, pin: 5 };

/* ------------------------------------------------------------------ GLSL -- */
const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
// Signed distances of the identity shapes, all roughly filling the unit circle.
const SDF = /* glsl */`
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
float sdStar(vec2 p, float r, float rf){
  const vec2 k1=vec2(.809016994,-.587785252), k2=vec2(-.809016994,-.587785252);
  p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r;
  vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);
  return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
float sdHeart(vec2 p){ p.x=abs(p.x);
  if(p.y+p.x>1.) return sqrt(dot(p-vec2(.25,.75),p-vec2(.25,.75)))-.35355;
  vec2 a=p-vec2(0,1), b=p-.5*max(p.x+p.y,0.); return sqrt(min(dot(a,a),dot(b,b)))*sign(p.x-p.y); }
float sdDrop(vec2 p, float r1, float r2, float h){ p.x=abs(p.x);
  float b=(r1-r2)/h, a=sqrt(1.-b*b), k=dot(p,vec2(-b,a));
  if(k<0.) return length(p)-r1; if(k>a*h) return length(p-vec2(0,h))-r2; return dot(p,vec2(a,b))-r1; }
float sdShape(vec2 p, float k){
  if(k<.5) return sdStar(p,.86,.46)-.07;
  if(k<1.5) return max(length(p-vec2(-.05,0))-.88, .66-length(p-vec2(.4,.22)));
  if(k<2.5) return sdDrop(p-vec2(0,-.3),.6,.05,1.12);
  if(k<3.5) return sdHeart(p*.66+vec2(0,.55))/.66-.06;
  if(k<4.5){ vec2 q=mat2(.7071,.7071,-.7071,.7071)*p; q.x=abs(q.x);
    float d=length(q+vec2(.52,0))-1.03; return min(d, sdSeg(p,vec2(-.55,-.55),vec2(-.82,-.82))-.07); }
  return min(sdSeg(p,vec2(-.62),vec2(.62)),sdSeg(p,vec2(-.62,.62),vec2(.62,-.62)))-.17; }
float veins(vec2 p, float k){ if(k<3.5||k>4.5) return 1.; return smoothstep(.02,.06,sdSeg(p,vec2(-.5),vec2(.42))); }
`;

/* ------------------------------------------------------- craft material --- */
// Material ids (attribute aK.x). aK.y is a free animation tag, aK.z a glow weight.
const PLASTIC = 0, METAL = 1, WOOD = 2, FELT = 3, RIM = 4, GLOW = 5;

function craft(key, { uniforms = {}, vert = '', frag = '', ...params } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: 0, ...params });
  m.userData.u = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aK; varying vec3 vK; varying vec2 vQ; varying vec3 vObj;
        ${vert || 'void actorAnim(inout vec3 p, inout vec3 n){}'}`)
      .replace('#include <beginnormal_vertex>', `vec3 aP=position, objectNormal=normal; vK=aK; vQ=uv; vObj=position; actorAnim(aP,objectNormal);`)
      .replace('#include <begin_vertex>', 'vec3 transformed=aP;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vK; varying vec2 vQ; varying vec3 vObj;
        ${NOISE}
        vec3 fakeEnv(vec3 d){
          vec3 c=mix(vec3(.95,.52,.27),vec3(.10,.30,.36),smoothstep(-.02,.75,d.y));
          c=mix(c,vec3(.16,.09,.07),smoothstep(.06,-.28,d.y));
          c+=vec3(1.,.82,.55)*smoothstep(.10,.0,abs(d.y-.12))*.7;
          return c+vec3(1.,.9,.7)*pow(max(dot(d,normalize(vec3(.5,.62,.6))),0.),40.)*3.; }
        vec3 gGlow=vec3(0); ${frag || 'void actorFrag(inout vec3 c, inout vec3 n, inout float r){}'}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kd=floor(vK.x+.5);
        if(kd==2.){ float g=vnoise(vec3(vQ*vec2(9.,70.),1.)); g=g*.6+.4*vnoise(vec3(vQ*vec2(22.,190.),4.)); diffuseColor.rgb*=.68+.5*g; }
        if(kd==3.){ float g=vnoise(vObj*24.)*.55+vnoise(vObj*61.)*.45; diffuseColor.rgb*=.76+.46*g; }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = kd==1. ? .32 : kd==0. ? .28 : kd==2. ? .55 : .95;`)
      .replace('#include <normal_fragment_maps>', `
        if(kd==3.){ vec3 q=vObj*30.; float a=vnoise(q); normal=normalize(normal+.22*vec3(vnoise(q+7.)-.5,a-.5,0.)); }
        actorFrag(diffuseColor.rgb,normal,roughnessFactor);
        if(kd==1.) diffuseColor.rgb*=.45;`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=gGlow; if(kd==5.) totalEmissiveRadiance+=diffuseColor.rgb*.7;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float amb=clamp(dot(irradiance,vec3(.3333))*.42,.12,1.3);
          vec3 V=normalize(vViewPosition); float fr=pow(1.-clamp(dot(normal,V),0.,1.),3.);
          if(kd==1.||kd==0.){ vec3 rd=inverseTransformDirection(reflect(-V,normal),viewMatrix);
            vec3 e=fakeEnv(rd)*amb;
            reflectedLight.indirectSpecular += kd==1. ? e*(diffuseColor.rgb/.45)*1.5 : e*(.05+.6*fr); }
          else reflectedLight.indirectDiffuse += diffuseColor.rgb*fr*amb*(kd==3.?.75:.3); }`);
  };
  m.customProgramCacheKey = () => 'slip-' + key;
  return m;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
/** part(geometry, colour, kind, {p,r,s,tag,glow}) -> bakes the transform. */
function part(g, color, kind, o = {}) {
  const s = o.s ?? 1;
  _m.compose(new V3(...(o.p || [0, 0, 0])), _q.setFromEuler(_e.set(...(o.r || [0, 0, 0]))), Array.isArray(s) ? new V3(...s) : new V3(s, s, s));
  g.applyMatrix4(_m); if (o.then) g.applyMatrix4(o.then);
  return { g, c: col(color), kind, tag: o.tag || 0, glow: o.glow || 0 };
}
function merge(parts) {
  let nv = 0, ni = 0;
  for (const { g } of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), K = new Float32Array(nv * 3), U = new Float32Array(nv * 2);
  const I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
  let v = 0, i = 0;
  for (const { g, c, kind, tag, glow } of parts) {
    const a = g.attributes, n = a.position.count;
    P.set(a.position.array, v * 3); N.set(a.normal.array, v * 3); if (a.uv) U.set(a.uv.array, v * 2);
    for (let k = v; k < v + n; k++) { C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; K[k * 3] = kind; K[k * 3 + 1] = tag; K[k * 3 + 2] = glow; }
    if (g.index) for (let k = 0; k < g.index.count; k++) I[i++] = g.index.array[k] + v; else for (let k = 0; k < n; k++) I[i++] = k + v;
    v += n; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.setAttribute('aK', new THREE.BufferAttribute(K, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  return out;
}
const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const cyl = (a, b, h, n = 12, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
/** Tube through [x,y,z] points. */
const pipe = (pts, r, seg = 16, rad = 6, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), closed), seg, r, rad, closed);
const slab = (shape, depth, bevel, curve = 10, bs = 2) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bs, curveSegments: curve });

const freeAll = (...xs) => () => { for (const o of xs) { o.parent?.remove(o); o.traverse?.(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose?.(); }); } };
const OUT = `
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
`;

/* ----------------------------------------------------------------- THREAD -- */
// One instance per segment. Every ring is 12 floats (centre+arc length, normal+chew,
// tangent+scale); a segment reads ring i and ring i+1 from the same buffer, and the
// vertex shader joins them with a Hermite curve. A push therefore uploads ~100 bytes.
export const THREAD_RADIUS = .11;
const STRIDE = 12;

function threadBase(radial, along) {
  const p = [], idx = [], w = radial + 1;
  for (let j = 0; j <= along; j++) for (let i = 0; i <= radial; i++) p.push(i / radial * TAU, 0, j / along);
  for (let j = 0; j < along; j++) for (let i = 0; i < radial; i++) { const a = j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.instanceCount = 0;
  return g;
}
const THREAD_VERT = /* glsl */`
attribute vec4 a0,b0,c0,a1,b1,c1;
uniform float uR,uPx,uShell,uSnapU,uSnapT; 
varying float vU,vAng,vChew,vFar,vEnd; varying vec3 vAxis;
vec3 tP,tN,tT;
void threadPoint(){
  float s=position.z, s2=s*s, s3=s2*s, L=distance(a0.xyz,a1.xyz);
  vec3 p=a0.xyz*(2.*s3-3.*s2+1.)+c0.xyz*L*(s3-2.*s2+s)+a1.xyz*(3.*s2-2.*s3)+c1.xyz*L*(s3-s2);
  tT=mix(c0.xyz,c1.xyz,s); tT/=max(length(tT),1e-5);
  vec3 n=mix(b0.xyz,b1.xyz,s); n-=tT*dot(n,tT); n/=max(length(n),1e-5); vec3 b=cross(tT,n);
  vU=mix(a0.w,a1.w,s); vAng=position.x; vChew=mix(b0.w,b1.w,s);
  float rs=mix(c0.w,c1.w,s); vEnd=0.;
  if(uSnapT>0.){ // the broken ends spring back, curl and fray
    float d=vU-uSnapU, ad=abs(d), gap=1.5*uSnapT; vEnd=uSnapT*exp(-max(ad-gap,0.)*1.1);
    float curl=uSnapT*exp(-ad*.45);
    p+=(n*sin(ad*2.2+uSnapT*5.)+b*(cos(ad*2.2+uSnapT*5.)-1.))*.55*curl; p.y-=uSnapT*uSnapT*2.2*exp(-ad*.12);
    rs*=smoothstep(gap,gap+.5,ad)*(1.+vEnd*.3); }
  vec4 c=projectionMatrix*modelViewMatrix*vec4(p,1.); vFar=c.w;
  float r=uR*(1.-.62*vChew), mn=max(c.w,0.)*uPx*1.45; // never thinner than ~3 css px
  if(uShell>0.) r = c.w>17. ? 0. : r*(1.32+1.5*vChew+1.2*vEnd); else r=max(r,mn*(1.-.45*vChew));
  tN=n*cos(position.x)+b*sin(position.x);
  tP=p+tN*r*rs; vAxis=normalMatrix*tT;
}`;

export function createThread(maxPoints = 1600) {
  const rings = maxPoints + 2, data = new Float32Array(rings * STRIDE);
  const ib = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1); ib.setUsage(THREE.DynamicDrawUsage);
  const bind = (g) => { ['a0', 'b0', 'c0', 'a1', 'b1', 'c1'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); return g; };
  const core = bind(threadBase(8, 2)), shell = bind(threadBase(6, 1));
  const u = { uR: { value: THREAD_RADIUS }, uPx: { value: .001 }, uSnapU: { value: 0 }, uSnapT: { value: 0 }, uGlow: { value: 0 }, uTime: { value: 0 } };

  const mat = (isShell) => {
    const m = new THREE.MeshStandardMaterial({ color: VERMILION, roughness: .82, metalness: 0, fog: false, side: isShell ? THREE.DoubleSide : THREE.FrontSide });
    m.alphaToCoverage = isShell;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u, { uShell: { value: isShell ? 1 : 0 } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + THREAD_VERT)
        .replace('#include <beginnormal_vertex>', 'threadPoint(); vec3 objectNormal=tN;').replace('#include <begin_vertex>', 'vec3 transformed=tP;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying float vU,vAng,vChew,vFar,vEnd; varying vec3 vAxis; uniform float uGlow,uTime; ${NOISE} float ao=1., rim=0.;`)
        .replace('#include <normal_fragment_maps>', isShell ? `
          { // stray fibres: long thin hashed cells lying across the twist
            float a=vAng/6.28318*22., k=vU*11.; float best=0.;
            for(int i=0;i<2;i++){ float f=float(i); vec2 q=vec2(a+k*(.55-f*1.25)+f*5., k*.62+f*3.1); vec2 c=floor(q), l=fract(q)-.5;
              float w=(.07+.07*h21(c+3.7))*(1.-1.3*abs(l.y)), on=step(.74-.42*max(vChew,vEnd),h21(c)); float d=abs(l.x+.25*sin(l.y*4.+c.x)); best=max(best,on*(1.-smoothstep(w*.5,w+fwidth(q.x)*.6,d))*step(abs(l.y),.46)); }
            best*=1.-smoothstep(5.,17.,vFar); if(best<.12) discard; diffuseColor.a=best; ao=1.25; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.16,.09),.4)*(1.-.75*vChew); }` : `
          { vec3 ax=normalize(vAxis), cr=normalize(cross(ax,normal)), V=normalize(vViewPosition);
            float ph=vAng*3./6.28318-vU*3.3, fw=fwidth(ph), fade=1.-smoothstep(.35,.9,fw);
            float s=fract(ph)*2.-1.; vec3 across=normalize(cr*.8-ax*.6), n0=normal;
            normal=normalize(normal*sqrt(max(1.-.72*s*s,.05))+across*s*.85*fade);
            float groove=smoothstep(.55,1.,abs(s)); ao=mix(.80,1.-.72*groove,fade);
            float fib=vnoise(vec3(ph*13.,vU*5.+ph*2.,1.)), ff=fade*(1.-smoothstep(8.,22.,vFar)); // spun fibres
            normal=normalize(normal+across*(fib-.5)*.7*ff); ao*=mix(1.,.72+.5*fib,ff);
            rim=pow(1.-clamp(dot(n0,V),0.,1.),2.5); }`)
        .replace('#include <emissivemap_fragment>', `
          diffuseColor.rgb*=ao; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.035,.03)*(.4+ao),clamp(vChew*1.05,0.,.9));
          totalEmissiveRadiance+=vec3(1.,.045,.02)*(.20*ao+.30*rim)*(1.-.8*vChew)+vec3(1.,.22,.05)*uGlow*(.12+.75*pow(.5+.5*sin(vU*.35-uTime*9.),6.));`);
    };
    m.customProgramCacheKey = () => 'slip-thread' + isShell;
    return m;
  };
  const a = new THREE.Mesh(core, mat(false)), b = new THREE.Mesh(shell, mat(true)), object = new THREE.Group();
  a.frustumCulled = b.frustumCulled = false; object.add(a, b); object.name = 'thread';
  const size = new THREE.Vector2();
  a.onBeforeRender = (r, s, cam) => { r.getSize(size); u.uPx.value = 2 / (cam.projectionMatrix.elements[5] * size.y); };

  let n = 0, head = false, snapping = false, warned = false;
  const peaks = []; // {i, v}: chewed places
  const upload = (r0, r1) => { // inclusive rings
    if (ib.updateRanges.length > 60) { ib.clearUpdateRanges(); r0 = 0; r1 = rings - 1; }
    ib.addUpdateRange(r0 * STRIDE, (r1 - r0 + 1) * STRIDE); ib.needsUpdate = true;
  };
  const setCount = () => { const c = Math.max(0, n + (head ? 1 : 0) - 1); core.instanceCount = shell.instanceCount = c; };
  // Writes tangent, carried-over normal and arc length of ring i. `prev`/`next` are ring numbers.
  function frame(i, prev, next) {
    const o = i * STRIDE, p = prev * STRIDE, q = next * STRIDE;
    let ax = data[o] - data[p], ay = data[o + 1] - data[p + 1], az = data[o + 2] - data[p + 2];
    let bx = data[q] - data[o], by = data[q + 1] - data[o + 1], bz = data[q + 2] - data[o + 2];
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz), ia = la > 1e-6 ? 1 / la : 0, ibb = lb > 1e-6 ? 1 / lb : 0;
    let tx = ax * ia + bx * ibb, ty = ay * ia + by * ibb, tz = az * ia + bz * ibb, l = Math.hypot(tx, ty, tz);
    if (l < 1e-4) { tx = ax * ia; ty = ay * ia; tz = az * ia; l = Math.hypot(tx, ty, tz); if (l < 1e-4) { tz = 1; l = 1; } }
    tx /= l; ty /= l; tz /= l;
    const f = i > 0 ? o - STRIDE : o;
    let nx = data[f + 4], ny = data[f + 5], nz = data[f + 6], d = nx * tx + ny * ty + nz * tz;
    nx -= tx * d; ny -= ty * d; nz -= tz * d; l = Math.hypot(nx, ny, nz);
    if (l < 1e-3) { if (Math.abs(ty) < .9) { nx = -ty * tx; ny = 1 - ty * ty; nz = -ty * tz; } else { nx = 1 - tx * tx; ny = -tx * ty; nz = -tx * tz; } l = Math.hypot(nx, ny, nz); }
    data[o + 4] = nx / l; data[o + 5] = ny / l; data[o + 6] = nz / l;
    data[o + 8] = tx; data[o + 9] = ty; data[o + 10] = tz;
    data[o + 3] = i > 0 ? data[f + 3] + Math.hypot(data[o] - data[f], data[o + 1] - data[f + 1], data[o + 2] - data[f + 2]) : 0;
  }
  const put = (i, x, y, z) => { const o = i * STRIDE; data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 7] = 0; data[o + 11] = 1; };
  function clearFx() { peaks.length = 0; snapping = false; u.uSnapT.value = 0; }
  function recomputeChew(from, to) {
    for (let i = from; i <= to; i++) {
      let c = 0; const w = data[i * STRIDE + 3];
      for (const k of peaks) { const d = (w - data[k.i * STRIDE + 3]) / .95; c = Math.max(c, k.v * Math.exp(-d * d)); }
      data[i * STRIDE + 7] = c < .004 ? 0 : c;
    }
    upload(from, to);
  }
  return {
    object, radius: THREAD_RADIUS,
    get count() { return n; },
    reset() { n = 0; head = false; warned = false; clearFx(); data.fill(0, 0, STRIDE); setCount(); },
    push(v) {
      if (n >= maxPoints) { if (!warned) { warned = true; console.warn('thread full'); } return n - 1; }
      put(n, v.x, v.y, v.z); head = false;
      if (n > 0) frame(n - 1, Math.max(0, n - 2), n);
      frame(n, Math.max(0, n - 1), n);
      upload(Math.max(0, n - 1), n); n++; setCount(); return n - 1;
    },
    setHead(v) {
      if (!n) return; head = true; put(n, v.x, v.y, v.z);
      frame(n - 1, Math.max(0, n - 2), n); frame(n, n - 1, n); upload(n - 1, n); setCount();
    },
    setCurve(arr, count, closed = false) {
      count = Math.min(count, maxPoints); head = false; peaks.length = 0;
      if (count < 2) { n = 0; setCount(); return; }
      for (let i = 0; i < count; i++) put(i, arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
      if (closed) put(count, arr[0], arr[1], arr[2]);
      const last = closed ? count : count - 1;
      for (let i = 0; i <= last; i++) frame(i, i > 0 ? i - 1 : closed ? count - 1 : 0, i < last ? i + 1 : closed ? 1 : last);
      n = last + 1; ib.clearUpdateRanges(); upload(0, last); setCount();
    },
    setChew(index, v) {
      if (index < 0 || index >= n) return;
      let k = peaks.find(q => q.i === index);
      if (!k) { if (v <= 0) return; peaks.push(k = { i: index, v: 0 }); }
      k.v = clamp(v, 0, 1); if (k.v <= 0) peaks.splice(peaks.indexOf(k), 1);
      const at = data[index * STRIDE + 3]; let i0 = index, i1 = index;
      while (i0 > 0 && at - data[i0 * STRIDE + 3] < 2.4) i0--;
      while (i1 < n - 1 && data[i1 * STRIDE + 3] - at < 2.4) i1++;
      recomputeChew(i0, i1);
    },
    snap(index) { u.uSnapU.value = data[clamp(index | 0, 0, Math.max(0, n - 1)) * STRIDE + 3]; u.uSnapT.value = .02; snapping = true; },
    /** Extra: 0..1 warm light running along the thread (win / cinch). */
    setGlow(v) { u.uGlow.value = v; },
    update(dt, t) { u.uTime.value = t; if (snapping) u.uSnapT.value = damp(u.uSnapT.value, 1, 5, dt); },
    dispose: freeAll(object),
  };
}

/* ------------------------------------------------------------------ HOOPS -- */
const RIM_VERT = /* glsl */`uniform float uOpen,uSquash,uTurns;
void actorAnim(inout vec3 p, inout vec3 n){ // a snipped hoop springs open at the top
  float a=(aK.x>3.5&&aK.x<4.5?(uv.x/uTurns-.5)*6.28318:atan(p.x,-p.y))*-.16*uOpen, c=cos(a), s=sin(a); mat2 m=mat2(c,s,-s,c); p.xy=m*p.xy; n.xy=m*n.xy;
  p.xy*=1.+uSquash*vec2(1.,-1.); }`;
const RIM_FRAG = /* glsl */`uniform vec3 uCol; uniform float uGlow,uDim,uFlash,uTime;
void actorFrag(inout vec3 c, inout vec3 n, inout float r){
  if(floor(vK.x+.5)==4.){
    float front=smoothstep(.015,-.015,vObj.z), nw=floor(vQ.x), wrap=vQ.x+vQ.y;    // vQ.x counts ribbon turns, vQ.y goes round the tube
    float e=abs(fract(wrap)*2.-1.), fw=1.-smoothstep(.25,.7,fwidth(wrap));
    vec3 rib=uCol*mix(.9,(.74+.36*smoothstep(1.,.5,e))*(.93+.14*h21(vec2(floor(wrap),3.))),fw);
    rib*=.94+.12*vnoise(vec3(wrap*30.,vQ.y*8.,2.))*fw;
    float g=vnoise(vec3(vQ.x*1.3,vObj.z*46.,length(vObj.xy)*46.)); g=.6*g+.4*vnoise(vec3(vQ.x*3.,vObj.z*110.,length(vObj.xy)*110.));
    vec3 wood=c*(.66+.55*g); wood=mix(wood,uCol*1.05,smoothstep(.012,.0,abs(vQ.y-.25)-.028));               // thin coloured outline on the bare side
    float seam=exp(-pow(vObj.z/.045,2.)); c=mix(wood,rib,front)*(1.-.6*seam); r=mix(.5,.42,front);
  }
  float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l)*vec3(.62,.66,.8)*.75,uDim);
  float run=pow(.5+.5*sin(atan(vObj.y,vObj.x)*2.-uTime*3.),4.);
  gGlow=mix(uCol,vec3(1.,.8,.4),.25)*(uGlow*(.16+.4*run)+uFlash*.8+.10*(1.-uDim))*(floor(vK.x+.5)==4.?1.:.35); }`;
const camLocal = 'vec3 camL=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;';

function rimGeometry(R, tubeR, seg, rad, turns, groove) {
  const g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= rad; j++) {
    const a = (i / seg + .25) * TAU, b = j / rad * TAU, z = Math.sin(b), r = tubeR * (1 - groove * Math.exp(-((z / .22) ** 2)));
    const cb = Math.cos(b); P.push((R + cb * r) * Math.cos(a), (R + cb * r) * Math.sin(a), z * r); N.push(cb * Math.cos(a), cb * Math.sin(a), z); U.push(i / seg * turns, j / rad);
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return g;
}

export function createHoop(def) {
  const R = def.R || 4.5, pin = def.kind === 'pin';
  const [c0, s0] = pin ? ['#5b1f3d', 'pin'] : IDENT[def.id] || IDENT.A;
  const color = col(pin ? c0 : def.color || c0), shape = SHAPES[pin ? 'pin' : def.shape || s0] ?? 0;
  const target = pin ? null : def.target ?? null;
  const u = {
    uCol: { value: color }, uGlow: { value: 0 }, uDim: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uOpen: { value: 0 }, uSquash: { value: 0 }, uTurns: { value: 46 },
    uR: { value: R }, uShape: { value: shape }, uPulse: { value: 9 }, uSign: { value: 1 }, uShow: { value: 1 }, uWrong: { value: 0 },
    uTarget: { value: target === null ? 99 : target }, uNet: { value: 0 }, uPop: { value: 0 }, uPin: { value: pin ? 1 : 0 },
  };
  /* 1: the solid parts */
  const parts = [];
  if (!pin) {
    parts.push(part(rimGeometry(R, .35, 96, 16, 46, .16), '#d99a5b', RIM));
    const at = new THREE.Matrix4().makeRotationZ(-.62).multiply(new THREE.Matrix4().makeTranslation(0, R + .35, 0)), o = (x) => ({ ...x, then: at });
    for (const s of [-1, 1]) { // brass lugs
      parts.push(part(new THREE.BoxGeometry(.16, .72, .5), '#e2a93f', METAL, o({ p: [s * .27, .26, 0] })));
      parts.push(part(cyl(.25, .25, .16, 16), '#e2a93f', METAL, o({ p: [s * .27, .62, 0], r: [0, 0, Math.PI / 2] })));
    }
    parts.push(part(cyl(.085, .085, 1.5, 10), '#f3cf7a', METAL, o({ p: [.12, .62, 0], r: [0, 0, Math.PI / 2] })));
    parts.push(part(cyl(.27, .27, .3, 9).toNonIndexed(), '#ffd479', METAL, o({ p: [.92, .62, 0], r: [0, 0, Math.PI / 2] })));
    parts.push(part(cyl(.16, .16, .14, 6).toNonIndexed(), '#c98a2c', METAL, o({ p: [-.5, .62, 0], r: [0, 0, Math.PI / 2] })));
  } else {
    parts.push(part(rimGeometry(R, .4, 84, 12, 1, 0), '#5b1f3d', FELT));
    for (let i = 0; i < 28; i++) { // cord round the cushion
      const a = i / 28 * TAU; parts.push(part(new THREE.TorusGeometry(.405, .035, 5, 12), '#2d0d20', PLASTIC, { p: [Math.cos(a) * R, Math.sin(a) * R, 0], r: [Math.PI / 2, a, 0] }));
    }
    const mt = new THREE.Matrix4(), up = new V3(0, 1, 0), d = new V3();
    for (let i = 0; i < 56; i++) { // steel, points outward, on every side of the rim
      const a = (i + .5) / 56 * TAU, k = i % 4, inw = k === 2, b = [0, 2.2, Math.PI, -2.2][k] * 1 + (k & 1 ? 0 : (i % 8 < 4 ? .35 : -.35)), len = inw ? .95 : 1.75 + .35 * ((i * 7) % 5) / 5;
      const rx = Math.cos(b === 0 ? 0 : b), rz = Math.sin(b); const kx = k & 1 ? .35 : rx; d.set(kx * Math.cos(a), kx * Math.sin(a), rz).normalize();
      mt.makeRotationFromQuaternion(_q.setFromUnitVectors(up, d)); mt.setPosition(Math.cos(a) * R + d.x * (len / 2 + .25), Math.sin(a) * R + d.y * (len / 2 + .25), d.z * (len / 2 + .25));
      parts.push(part(new THREE.ConeGeometry(.1, len, 6), '#eef3f8', METAL, { then: mt.clone() }));
    }
  }
  const rim = new THREE.Mesh(merge(parts), craft('rim', { uniforms: u, vert: RIM_VERT, frag: RIM_FRAG, side: THREE.DoubleSide }));

  /* 2: sheer tulle. Seen from the front: solid shape. From behind: only its stitched outline. */
  const membrane = new THREE.Mesh(new THREE.RingGeometry(0, R - .2, 64, 5), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `uniform float uTime,uR,uPulse,uSign; varying vec2 vP; varying float vFront,vD; void main(){ ${camLocal} vP=position.xy/uR; float r=length(vP);
      vec3 p=position; p.z+=(1.-r*r)*(.16*sin(uTime*1.3+p.x*.5)+uSign*1.6*exp(-uPulse*3.2)*cos(uPulse*13.)); vFront=smoothstep(.4,-.4,camL.z);
      vec4 mv=modelViewMatrix*vec4(p,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime,uShape,uGlow,uDim,uPulse,uSign,uShow,uPin,uFlash; uniform vec3 uCol; varying vec2 vP; varying float vFront,vD; ${SDF}
      void main(){ float r=length(vP), a=atan(vP.y,vP.x); vec3 base=mix(uCol,vec3(1.,.93,.82),.12); if(uPin>.5) base=vec3(.20,.03,.10);
        vec2 w=abs(fract(vP*34.+vec2(0.,.5)*floor(vP.x*34.))-.5); float net=1.-smoothstep(.0,.16,.5-max(w.x,w.y)), nf=smoothstep(34.,12.,vD);
        float al=mix(.10,.13+.24*r*r,vFront)+net*nf*.10;
        float d=sdShape(vP*(uPin>.5?1.25:1.75),uShape)/1.75, px=fwidth(d)+.004;
        float fill=smoothstep(px,-px,d), dash=smoothstep(-.1,.1,sin((a+(uShape<.5?0.:.0))*26.)), line=smoothstep(px,-px,abs(d)-.022);
        float solid=max(fill*.72,line*.9), hollow=line*(.25+.75*dash)*.85;
        vec3 c=base; float sh=mix(hollow,solid,vFront); al=max(al,sh); c=mix(c,mix(vec3(1.,.95,.86),uPin>.5?vec3(1.,.93,.82):base,vFront),sh);
        float rs=1.-smoothstep(.0,.02,abs(r-.88)-.008); float st=rs*smoothstep(-.1,.15,sin(a*60.)); c=mix(c,vec3(1.,.95,.86),st); al=max(al,st*.7);
        if(uPin>.5){ float z=smoothstep(.0,.04,sin(a*7.+r*9.)*.5+.1); al=.20+.28*z*smoothstep(.45,.95,r)+sh*.55; }
        float w1=uSign>0.?1.-uPulse*1.7:uPulse*1.7; float rip=exp(-pow((r-w1)*9.,2.))*exp(-uPulse*1.6)*step(uPulse,2.); al+=rip*.75; c+=rip*.6*(uSign>0.?base:vec3(.8));
        al+=uGlow*.10+uFlash*.12; float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l),uDim*.8); al*=(1.-.75*uDim)*uShow*smoothstep(1.,3.,vD);
        gl_FragColor=vec4(c,clamp(al,0.,.9)); ${OUT} }`,
  }));

  /* 3: stitched chevrons streaming into the front and out of the back */
  const LANES = 6, PER = 3, cp = [], cl = [], ci = [];
  for (let l = 0; l < LANES; l++) for (let k = 0; k < PER; k++) {
    const v = cp.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { cp.push(x, y, 0); cl.push((l + .5) / LANES * TAU, k / PER); }
    ci.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('aL', new THREE.Float32BufferAttribute(cl, 2)); cg.setIndex(ci);
  cg.boundingSphere = new THREE.Sphere(new V3(), R + 5);
  const chev = pin ? null : new THREE.Mesh(cg, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `attribute vec2 aL; uniform float uTime,uR; varying vec2 vP; varying float vA,vFront; void main(){ ${camLocal}
      float f=fract(aL.y+uTime*.26); vec2 dir=vec2(cos(aL.x),sin(aL.x));
      float r0=uR*1.02, r1=uR*.42, z0=-4.2, z1=1.1; vec3 c=vec3(dir*mix(r0,r1,f),mix(z0,z1,f)), fl=normalize(vec3(dir*(r1-r0),z1-z0));
      vec3 toC=camL-c; float dist=length(toC); vec3 side=cross(fl,toC/dist); side/=max(length(side),.15);
      float sz=(.62+.25*f)*clamp(dist/30.,1.,1.4); c+=side*position.x*sz+fl*position.y*sz;
      vP=position.xy; vFront=smoothstep(1.,-1.,camL.z); vA=smoothstep(0.,.2,f)*smoothstep(1.,.82,f)*smoothstep(4.,9.,dist);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(c,1.); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uDim,uGlow,uShow; varying vec2 vP; varying float vA,vFront; void main(){
      float d=abs(vP.y-.42+abs(vP.x)*.95)*.72-.27; d=max(d,abs(vP.x)-.88); float px=fwidth(d)+.01;
      float in1=smoothstep(px,-px,d), core=smoothstep(px,-px,d+.13);
      float st=smoothstep(px,-px,abs(d+.25)-.035)*step(.0,sin(vP.x*22.));
      vec3 solid=mix(mix(vec3(.11,.10,.17),uCol,core),vec3(1.,.95,.86),st*.9); vec3 c=mix(mix(vec3(1.,.95,.86),uCol,.55),solid,vFront);
      float a=mix(in1*(1.-core)*.8,in1*.95,vFront)*vA; c+=uGlow*.15*uCol; float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l),uDim*.8); a*=(1.-.8*uDim)*uShow; if(a<.01) discard; gl_FragColor=vec4(c,a); ${OUT} }`,
  }));

  /* 4: felt badge that always turns to you, riding the highest point of the rim, with target pips as a crown */
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, toneMapped: false,
    vertexShader: `uniform float uTime,uR,uPop,uWrong,uShow; varying vec2 vP; varying float vFront; void main(){ ${camLocal} vP=position.xy;
      vec2 up=(transpose(mat3(modelMatrix))*vec3(0.,1.,0.)).xy+vec2(0.,.12); up/=max(length(up),1e-3);
      float dist=length((modelViewMatrix*vec4(0.,0.,0.,1.)).xyz), sz=1.02*clamp(dist/34.,1.,1.75); sz*=(1.+uPop*.45)*uShow;
      vec4 mv=modelViewMatrix*vec4(up*(uR+.2+sz*.95),0.,1.); mv.x+=uWrong*.22*sin(uTime*38.); vFront=smoothstep(.6,-.6,camL.z);
      mv.xy+=position.xy*sz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uShape,uTarget,uNet,uGlow,uDim,uTime,uPin,uFlash; uniform vec3 uCol; varying vec2 vP; varying float vFront; ${NOISE}${SDF}
      void main(){ vec2 p=vP; float r=length(p), a=atan(p.y,p.x), px=fwidth(p.y)*.9+.002; vec3 cream=vec3(1.,.90,.74), ink=vec3(.018,.016,.04), hot=mix(uCol,vec3(1.),.08);
        if(uPin>.5){ hot=vec3(1.,.90,.74); ink=vec3(.13,.012,.05); }
        float edge=uPin>.5? 1.02+.17*(abs(fract(a*14./6.28318)-.5)*4.-1.) : 1.06+.035*cos(a*18.);
        float al=smoothstep(px,-px,r-edge); float fb=.82+.36*vnoise(vec3(p*22.,1.));
        vec3 c=(uPin>.5?vec3(.82,.86,.92):cream)*fb*(.82+.18*smoothstep(-1.,1.,p.y));
        float disc=smoothstep(px,-px,r-.89); c=mix(c,ink*(.7+.9*fb),disc); c*=1.-.45*smoothstep(.06,.0,abs(r-.905));
        float d=sdShape(p*1.62,uShape)/1.62; float fill=smoothstep(px,-px,d)*veins(p*1.62,uShape), line=smoothstep(px,-px,abs(d+.03)-.06);
        float k=mix(line,fill,vFront); vec3 sc=hot*(.86+.28*fb*.8)*(.9+.2*smoothstep(-.6,.6,p.y)); c*=1.-.5*smoothstep(.10,.0,d)*disc*(1.-k)*vFront; c=mix(c,sc,k);
        c+=vec3(1.,.72,.25)*uGlow*.5*smoothstep(.12,.0,abs(r-.98));
        if(uTarget<50.){ float cnt=max(abs(uTarget),1.), step_=.50; 
          for(int i=0;i<6;i++){ if(float(i)>=cnt) break; float an=1.5708-(float(i)-(cnt-1.)*.5)*step_; vec2 q=p-1.36*vec2(cos(an),sin(an)); float rr=length(q);
            bool zero=abs(uTarget)<.5; float lit=zero?1.-step(.5,abs(uNet)):step(float(i)+.5,uNet*sign(uTarget));
            float o=smoothstep(px,-px,rr-.335); vec3 b=vec3(.03,.026,.06); vec3 on=mix(uCol*.42+.03,mix(uCol,vec3(1.),.22)*1.15,lit);
            float ring=smoothstep(px,-px,abs(rr-.205)-.062), full=smoothstep(px,-px,rr-.265);
            if(zero){ b=mix(b,mix(cream*.5,cream,lit),max(ring,smoothstep(px,-px,sdSeg(q,vec2(-.2),vec2(.2))-.045)*full)); }
            else { b=mix(b,on,uTarget>0.?full:ring); if(uTarget>0.) b+=smoothstep(.1,.0,length(q-vec2(-.08,.09)))*(.25+.5*lit); }
            b=mix(b,lit>.5?vec3(1.,.93,.8):vec3(.35,.32,.36),smoothstep(px,-px,abs(rr-.305)-.022)); c=mix(c,b,o); al=max(al,o); } }
        c+=uFlash*.35*uCol; float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l)*.7,uDim*.8); al*=1.-.45*uDim; if(al<.03) discard;
        gl_FragColor=vec4(c,al); ${OUT} }`,
  }));
  badge.renderOrder = 2;
  badge.geometry.boundingSphere = new THREE.Sphere(new V3(), R + 4);

  const object = new THREE.Group(), body = new THREE.Group(); object.name = 'hoop-' + def.id;
  body.add(rim, membrane, badge); if (chev) body.add(chev); object.add(body);
  let state = 'idle', st = 0, bounce = 0, bv = 0;
  return {
    object, def, get state() { return state; },
    pulse(sign = 1) { u.uPulse.value = 0; u.uSign.value = sign < 0 ? -1 : 1; u.uFlash.value = 1; u.uPop.value = 1; bv += .9; },
    setState(s) {
      if (s === state) return; if (state === 'snipped') { body.visible = true; u.uOpen.value = 0; }
      state = s; st = 0; if (s === 'held') { bv += 1.6; u.uFlash.value = 1; } if (s === 'wrong') u.uWrong.value = 1; if (s === 'ok') u.uPop.value = .8;
    },
    update(dt, t, o) {
      st += dt; u.uTime.value = t; u.uPulse.value += dt; if (o && o.net !== undefined) u.uNet.value = o.net;
      const snip = state === 'snipped';
      u.uGlow.value = damp(u.uGlow.value, state === 'held' ? 1.1 : state === 'ok' ? .6 : 0, 6, dt);
      u.uDim.value = damp(u.uDim.value, state === 'dim' ? 1 : state === 'wrong' ? .35 : snip ? .6 : 0, 6, dt);
      u.uFlash.value = damp(u.uFlash.value, 0, 5, dt); u.uPop.value = damp(u.uPop.value, 0, 6, dt); u.uWrong.value = damp(u.uWrong.value, 0, 3, dt);
      u.uOpen.value = damp(u.uOpen.value, snip ? 1 : 0, 9, dt); u.uShow.value = damp(u.uShow.value, snip ? 0 : 1, 9, dt);
      bv += (-bounce * 260 - bv * 9) * Math.min(dt, .033); bounce += bv * Math.min(dt, .033); u.uSquash.value = bounce;
      if (pin && state !== 'dim') u.uFlash.value = Math.max(u.uFlash.value, .05 + .05 * Math.sin(t * 3));
      const k = snip ? clamp((st - .55) / .5, 0, 1) : 0; body.scale.setScalar(Math.max(.001, 1 - k * k)); body.rotation.x = snip ? st * st * .9 : 0; if (k >= 1) body.visible = false;
    },
    dispose: freeAll(object),
  };
}

/* ----------------------------------------------------------------- NEEDLE -- */
export function createNeedle() {
  const parts = [], steel = '#eef4f8', gold = '#ffd06a';
  // shaft: slim, with a proper point
  const prof = [[0, 1.25], [.018, 1.18], [.05, .95], [.082, .55], [.098, .1], [.1, -.35], [.112, -.5]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  parts.push(part(new THREE.LatheGeometry(prof, 14), steel, METAL, { r: [Math.PI / 2, 0, 0] }));
  parts.push(part(new THREE.TorusGeometry(.115, .035, 6, 16), gold, METAL, { p: [0, 0, -.42] }));
  // golden eye, a long loop you can really see through
  const loop = []; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; loop.push([Math.sin(a) * .17 * (1 - .15 * Math.cos(a)), 0, -.84 + Math.cos(a) * .37]); }
  parts.push(part(pipe(loop, .062, 40, 8, true), gold, METAL));
  // thread knot + bow: from behind this is what shows the bank angle
  parts.push(part(ball(.135, 10, 8), VERMILION, FELT, { p: [0, .02, -1.12], tag: 0 }));
  for (const s of [-1, 1]) {
    const l = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; l.push([s * (.30 - .30 * Math.cos(a)), .05 + .16 * Math.sin(a) + .05, -1.14 - .10 * (1 - Math.cos(a))]); }
    parts.push(part(pipe(l, .052, 26, 6, true), VERMILION, FELT, { tag: s }));
    parts.push(part(pipe([[0, 0, -1.14], [s * .15, -.08, -1.35], [s * .2, -.16, -1.62], [s * .34, -.14, -1.86]], .042, 12, 6), VERMILION, FELT, { tag: s * 2 }));
  }
  const u = { uTime: { value: 0 }, uSpeed: { value: 0 }, uBoost: { value: 0 } };
  const mesh = new THREE.Mesh(merge(parts), craft('needle', {
    uniforms: u,
    vert: `uniform float uTime,uSpeed,uBoost; void actorAnim(inout vec3 p, inout vec3 n){ float k=abs(aK.y), s=sign(aK.y);
      if(k>.5){ float w=max(0.,-1.1-p.z)+abs(p.x)*.5; p.y+=sin(uTime*(9.+uSpeed*.6)+p.z*5.+s)*.10*w*(k>1.5?1.6:1.); p.x+=s*sin(uTime*13.+p.z*4.)*.05*w; p.z-=w*uSpeed*.012; }
      p.z*=1.+.12*uBoost*step(p.z,2.); }`,
    frag: `uniform float uTime,uBoost; void actorFrag(inout vec3 c, inout vec3 n, inout float r){ float g=fract(uTime*.45)*6.-2.5; gGlow=(floor(vK.x+.5)==1.?1.:0.)*vec3(1.,.93,.8)*(.9*exp(-pow((vObj.z-g)*5.,2.))+.35*uBoost*smoothstep(0.,1.2,vObj.z)); }`,
  }));
  // boost streaks: running stitches rushing past
  const N = 14, sp = [], sl = [], si = [];
  for (let i = 0; i < N; i++) { const v = i * 4; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { sp.push(x, y, 0); sl.push(i * 2.399, (i * .618) % 1, .45 + .5 * ((i * .37) % 1)); } si.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aL', new THREE.Float32BufferAttribute(sl, 3)); sg.setIndex(si);
  const streak = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `attribute vec3 aL; uniform float uTime,uBoost; varying vec2 vP; varying float vA; void main(){ float f=fract(aL.y+uTime*2.6); vec3 c=vec3(cos(aL.x),sin(aL.x),0.)*aL.z*1.25; c.z=1.6-f*5.; c.z-=position.y*1.1;
      vec3 cm=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz, s=normalize(cross(vec3(0,0,1),cm-c)); c+=s*position.x*.028; vP=position.xy; vA=uBoost*smoothstep(0.,.15,f)*smoothstep(1.,.5,f); gl_Position=projectionMatrix*modelViewMatrix*vec4(c,1.); }`,
    fragmentShader: `varying vec2 vP; varying float vA; void main(){ gl_FragColor=vec4(1.,.93,.8,vA*.75*(1.-vP.y*.8)*(1.-vP.x*vP.x*.6)); ${OUT} }`,
  }));
  streak.frustumCulled = false; streak.visible = false;
  const object = new THREE.Group(), body = new THREE.Group(); body.add(mesh, streak); object.add(body); object.name = 'needle';
  /** Local point where the thread should leave the needle. */
  const eye = new V3(0, 0, -1.12);
  return {
    object, eye,
    update(dt, t, o = {}) {
      u.uTime.value = t; u.uSpeed.value = o.speed || 0; u.uBoost.value = damp(u.uBoost.value, +(o.boost || 0), 7, dt); streak.visible = u.uBoost.value > .03;
      body.rotation.z = o.bank || 0; body.rotation.x = Math.sin(t * 2.1) * .015;
    },
    dispose: freeAll(object),
  };
}

/* ------------------------------------------------------------------- HOME -- */
export function createHome() {
  const parts = [], B = 3.3;
  const sh = new THREE.Shape(); sh.absarc(0, 0, B * .8, 0, TAU);
  for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { const h = new THREE.Path(); h.absarc(x * .82, y * .82, .43, 0, TAU, true); sh.holes.push(h); }
  parts.push(part(slab(sh, .16, .1, 40, 3), VERMILION, PLASTIC, { p: [0, 0, -.08] }));
  const prof = [[.76, -.12], [.79, -.34], [.9, -.42], [.99, -.3], [1.02, 0], [.99, .3], [.9, .44], [.81, .36], [.76, .14]].map(([r, y]) => new THREE.Vector2(r * B, y));
  parts.push(part(new THREE.LatheGeometry(prof, 72), '#ff4a3a', PLASTIC, { r: [Math.PI / 2, 0, 0] }));
  parts.push(part(new THREE.TorusGeometry(B * .905, .075, 8, 72), CREAM, PLASTIC, { p: [0, 0, .4], glow: 1 })); parts.push(part(new THREE.TorusGeometry(B * .905, .075, 8, 72), CREAM, PLASTIC, { p: [0, 0, -.4], glow: 1 }));
  for (let i = 0; i < 28; i++) for (const s of [1, -1]) { // running stitch
    const a = i / 28 * TAU; parts.push(part(new THREE.CapsuleGeometry(.055, .24, 3, 6), CREAM, PLASTIC, { p: [Math.cos(a) * 2.25, Math.sin(a) * 2.25, s * .2], r: [0, 0, a], glow: 1 }));
  }
  for (const s of [1, -1]) for (const k of [-.13, .13]) { // cream thread crossing through the holes
    for (const d of [1, -1]) { const nx = -d * k * .7, ny = k * .7; parts.push(part(pipe([[-.82 + nx, -.82 * d + ny, 0], [-.6 + nx, -.6 * d + ny, s * .3], [nx, ny, s * (d > 0 ? .42 : .3)], [.6 + nx, .6 * d + ny, s * .3], [.82 + nx, .82 * d + ny, 0]], .105, 18, 7), CREAM, FELT, { glow: 1 })); }
  }
  const u = { uTime: { value: 0 }, uReady: { value: 0 }, uFlash: { value: 0 } };
  const mesh = new THREE.Mesh(merge(parts), craft('home', { uniforms: u, frag: `uniform float uTime,uReady; void actorFrag(inout vec3 c, inout vec3 n, inout float r){ float p=.5+.5*sin(uTime*4.); gGlow=c*(.10+uReady*(.18+.22*p)*(.6+vK.z)); }` }));
  // Beacon: two crossed yarns of light rising from the button in WORLD up, plus rings that call you in when ready.
  const H = 60, g = new THREE.BufferGeometry(), P = [], K = [], I = [];
  const quadStrip = (kind, seg, ph) => { for (let i = 0; i <= seg; i++) for (const x of [-1, 1]) { P.push(x, i / seg, ph); K.push(kind); if (i < seg && x < 0) { const v = P.length / 3 - 1; I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } } };
  quadStrip(0, 40, 0); for (let r = 0; r < 3; r++) quadStrip(1, 48, r / 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I);
  const beacon = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `attribute float aT; uniform float uTime,uReady; varying vec3 vP; varying float vT,vA,vW; void main(){ vP=position; vT=aT; vA=1.; vW=1.; vec4 w;
      if(aT<.5){ w=modelMatrix*vec4(0.,0.,0.,1.); float y=position.y*${H}.; vec3 c=w.xyz+vec3(0.,y+3.1,0.); float d=distance(c,cameraPosition); vW=max(mix(.55,.85,uReady),d*.0085); vec3 s=normalize(cross(vec3(0,1,0),c-cameraPosition)+1e-4); w.xyz=c+s*position.x*vW*1.9; vA=smoothstep(3.,14.,d); }
      else { float f=fract(position.z+uTime*.45), r=mix(7.5,3.5,f), a=position.y*6.28318; r+=position.x*.14; vA=uReady*smoothstep(0.,.3,f)*smoothstep(1.,.8,f); w=modelMatrix*vec4(cos(a)*r,sin(a)*r,(1.-f)*2.4,1.); }
      gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vP; varying float vT,vA,vW; uniform float uTime,uReady; void main(){ vec3 red=vec3(1.,.045,.028), cream=vec3(1.,.90,.74); vec4 o;
      if(vT<.5){ float x=vP.x*1.9, y=vP.y*${H}.; float body=smoothstep(1.,.86,abs(x)), z=sqrt(max(1.-x*x,0.));
        float ph=fract((y-uTime*mix(1.6,5.,uReady))/(vW*5.2)+asin(clamp(x,-1.,1.))*.22), e=fwidth(y/(vW*5.2))+.03; float st=smoothstep(0.,e,ph)*smoothstep(.5+e,.5,ph); // barber-pole twist
        vec3 c=mix(cream,red,st)*(.62+.45*z); float fadeY=pow(1.-vP.y,1.15)*smoothstep(0.,.02,vP.y); float glow=exp(-x*x*1.3)*.38*(.5+uReady);
        float a=max(body*mix(.62,.92,uReady),glow)*fadeY; o=vec4(mix(mix(red,cream,.45),c,body),a); }
      else { float dash=smoothstep(-.1,.2,sin(vP.y*6.28318*20.)); o=vec4(mix(cream,red,.2),dash*(1.-pow(abs(vP.x),4.))); }
      o.a*=vA; if(o.a<.004) discard; gl_FragColor=o; ${OUT} }`,
  }));
  beacon.frustumCulled = false;
  const object = new THREE.Group(), body = new THREE.Group(); body.add(mesh); object.add(body, beacon); object.name = 'home'; let ready = false;
  return {
    object, radius: B, setReady(b) { ready = !!b; },
    update(dt, t) { u.uTime.value = t; u.uReady.value = damp(u.uReady.value, ready ? 1 : 0, 4, dt); body.rotation.z = Math.sin(t * .5) * .08; body.scale.setScalar(1 + u.uReady.value * .045 * Math.sin(t * 4)); },
    dispose: freeAll(object),
  };
}

/* ------------------------------------------------------------------- MOTH -- */
export function createMoth() {
  const parts = [], fur = '#cdb6a0', dark = '#6d5363', wing = '#a98a9c', wing2 = '#e9d3bd';
  // body along +Z (head forward), tag 0 = body, ±1 fore wing, ±2 hind wing, 5 = head, 6 = jaws
  parts.push(part(ball(.34, 16, 12), fur, FELT, { p: [0, 0, .08], s: [1, .95, 1.05] }));
  for (let i = 0; i < 4; i++) parts.push(part(ball(.27 - i * .042, 14, 10), i % 2 ? fur : dark, FELT, { p: [0, -.03 - i * .035, -.26 - i * .2], s: [1, .95, .8] }));
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; parts.push(part(ball(.13, 8, 6), wing2, FELT, { p: [Math.cos(a) * .25, Math.sin(a) * .23, .33 + .03 * (i % 2)], s: [1, 1, 1.25] })); } // ruff
  parts.push(part(ball(.29, 16, 12), fur, FELT, { p: [0, .04, .58], tag: 5 }));
  for (const s of [-1, 1]) {
    parts.push(part(ball(.135, 14, 10), '#171325', PLASTIC, { p: [s * .165, .1, .75], tag: 5 }));
    parts.push(part(ball(.042, 8, 6), '#ffffff', GLOW, { p: [s * .19, .165, .865], tag: 5 }));
    parts.push(part(new THREE.CapsuleGeometry(.035, .2, 3, 6), '#3c2a38', FELT, { p: [s * .16, .255, .80], r: [.35, 0, Math.PI / 2 + s * .5], tag: 5 })); // cross little eyebrows
    parts.push(part(new THREE.BoxGeometry(.07, .12, .035), '#fff8ea', PLASTIC, { p: [s * .043, -.17, .81], tag: 6 })); // teeth
    parts.push(part(pipe([[s * .08, .24, .7], [s * .2, .52, .85], [s * .42, .72, 1.02], [s * .6, .7, 1.12]], .025, 12, 5), dark, FELT, { tag: 5 })); // antennae with combs
    for (let i = 1; i < 7; i++) { const f = i / 7; parts.push(part(new THREE.CapsuleGeometry(.016, .22 * (1 - f * .45), 2, 5), dark, FELT, { p: [s * (.12 + .46 * f), .36 + .40 * f - .06 * f * f, .76 + .33 * f], r: [.5, 0, s * (-.5 + f * .5)], tag: 5 })); }
    for (let i = 0; i < 3; i++) parts.push(part(pipe([[s * .16, -.2, .3 - i * .22], [s * .36, -.3, .34 - i * .25], [s * .3, -.56, .36 - i * .27]], .028, 6, 5), dark, FELT));
    const S = (pts) => { const h = new THREE.Shape(); h.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) h.bezierCurveTo(...pts[i]); return h; };
    const fore = S([[.1, .1], [.5, .75, 1.1, 1.05, 1.62, .92], [1.72, .5, 1.5, .1, 1.2, -.12], [.8, -.25, .35, -.2, .1, -.05]]);
    const hind = S([[.1, 0], [.5, .1, 1.0, .05, 1.2, -.3], [1.2, -.75, .75, -1.0, .5, -.82], [.25, -.7, .1, -.35, .1, 0]]);
    const flat = new THREE.Matrix4().makeRotationX(Math.PI / 2); if (s < 0) flat.premultiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    const w = (shape, c, tag, y, depth, k = 1, off = [0, 0]) => { const p = part(slab(shape, depth, .022, 8, 1), c, FELT, { s: [k, k, 1], p: [off[0], off[1], -y - depth / 2], then: flat, tag: tag * s });
      if (s < 0) { const pos = p.g.attributes; if (p.g.index) { const a = p.g.index.array; for (let i = 0; i < a.length; i += 3) { const x = a[i]; a[i] = a[i + 1]; a[i + 1] = x; } } else for (const key in pos) { const a = pos[key], z = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let c2 = 0; c2 < z; c2++) { const x = a.array[i * z + c2]; a.array[i * z + c2] = a.array[(i + 1) * z + c2]; a.array[(i + 1) * z + c2] = x; } } }
      parts.push(p); };
    const spot = (r) => { const h = new THREE.Shape(); h.absarc(0, 0, r, 0, TAU); return h; };
    // hind first, fore on top; layered felt appliqué, spots on both faces
    w(hind, wing2, 2, .0, .045); w(hind, '#8c6b84', 2, .0, .069, .74, [.12, -.06]);
    w(fore, wing, 1, .06, .05); w(fore, wing2, 1, .06, .074, .76, [.16, .07]); w(fore, '#8c6b84', 1, .06, .098, .60, [.2, .12]);
    for (const [r, c, d] of [[.2, CREAM, .13], [.135, '#2a1d33', .15], [.05, '#ffdf9a', .17]]) w(spot(r), c, 1, .06, d, 1, [1.12, .5]);
    for (const [r, c, d] of [[.14, CREAM, .10], [.08, '#2a1d33', .12]]) w(spot(r), c, 2, .0, d, 1, [.74, -.46]);
  }
  const u = { uFlap: { value: 0 }, uSweep: { value: 0 }, uHead: { value: 0 }, uJaw: { value: 0 }, uMad: { value: 0 } };
  const mesh = new THREE.Mesh(merge(parts), craft('moth', {
    uniforms: u,
    vert: `uniform float uFlap,uSweep,uHead,uJaw; void actorAnim(inout vec3 p, inout vec3 n){ float k=abs(aK.y), s=sign(aK.y);
      if(k>.5&&k<2.5){ float x=abs(p.x), a=(uFlap*(k>1.5?.8:1.)-.22*uFlap*x*x*.4)*s, c=cos(a), q=sin(a); mat2 m=mat2(c,q,-q,c); p.xy=m*p.xy; n.xy=m*n.xy;
        float b=uSweep*s*(k>1.5?.35:1.); c=cos(b); q=sin(b); m=mat2(c,q,-q,c); p.xz=m*p.xz; n.xz=m*n.xz; }
      if(k>4.5){ float c=cos(uHead), q=sin(uHead); mat2 m=mat2(c,q,-q,c); vec2 o=vec2(0.,.4); p.yz=m*(p.yz-o)+o; n.yz=m*n.yz; if(k>5.5) p.y-=uJaw*.08; } }`,
    frag: `uniform float uMad; void actorFrag(inout vec3 c, inout vec3 n, inout float r){ gGlow=c*.06; }`,
  }));
  const object = new THREE.Group(), body = new THREE.Group(); body.add(mesh); object.add(body); object.name = 'moth';
  const seed = Math.random() * 9; let ph = seed, chewK = 0, fleeK = 0;
  return {
    object,
    // Origin: middle of the body when flying; the thread under its feet when chewing.
    update(dt, t, o = {}) {
      chewK = damp(chewK, o.mode === 'chew' ? 1 : 0, 6, dt); fleeK = damp(fleeK, o.mode === 'flee' ? 1 : 0, 9, dt);
      ph += dt * (13 + 22 * fleeK - 9 * chewK); const f = Math.sin(ph), bite = Math.sin(t * 17 + seed) * chewK;
      u.uFlap.value = (.12 + .82 * f) * (1 - chewK) + chewK * (.62 + .13 * f); u.uSweep.value = .12 - .55 * chewK - .1 * fleeK;
      u.uHead.value = chewK * (.62 + .16 * bite) - .1; u.uJaw.value = chewK * Math.max(0, bite);
      body.position.y = chewK * .6 - f * .09 * (1 - chewK); body.position.x = fleeK * Math.sin(t * 31) * .09;
      body.rotation.z = Math.sin(t * 2.3 + seed) * .14 * (1 - chewK) + fleeK * Math.sin(t * 24) * .25; body.rotation.x = -.18 * (1 - chewK) + .12 * chewK;
      const sw = 1 + .1 * chewK * (o.chew || 0); body.scale.setScalar(sw); // gets fatter as it eats
    },
    dispose: freeAll(object),
  };
}

/* --------------------------------------------------------------- SCISSORS -- */
// Blades point along +Z and meet at the origin; the pair opens in the local XZ plane.
export function createScissors() {
  const parts = [], teal = '#0f7c86', flat = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const b = new THREE.Shape(); const X = (x) => x * s; b.moveTo(X(-.04), 1.9); b.lineTo(X(.04), 1.9); b.quadraticCurveTo(X(.62), .4, X(.42), -1.6); b.lineTo(X(.2), -2.35); b.lineTo(X(-.42), -2.35); b.lineTo(X(-.3), -1.5); b.closePath();
    parts.push(part(slab(b, .1, .035, 12, 1), '#eaf1f5', METAL, { p: [0, 0, s * .075 - .05], then: flat, tag: s }));
    const o = []; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; o.push([-s * (.92 + Math.cos(a) * .62), 0, -4.0 + Math.sin(a) * .98 + Math.cos(a) * .12]); }
    parts.push(part(pipe(o, .2, 48, 10, true), teal, PLASTIC, { tag: s })); parts.push(part(pipe([[-s * .02, 0, -2.0], [-s * .2, 0, -2.6], [-s * .5, 0, -3.15]], .22, 10, 10), teal, PLASTIC, { tag: s }));
  }
  parts.push(part(cyl(.24, .24, .42, 18), '#ffcf66', METAL, { p: [0, 0, -1.75] })); parts.push(part(new THREE.BoxGeometry(.34, .46, .06), '#a8762a', METAL, { p: [0, 0, -1.75], r: [0, .6, 0] }));
  const u = { uOpen: { value: 0 } };
  const mesh = new THREE.Mesh(merge(parts), craft('scissors', { uniforms: u, vert: `uniform float uOpen; void actorAnim(inout vec3 p, inout vec3 n){ float a=-uOpen*aK.y, c=cos(a), s=sin(a); mat2 m=mat2(c,s,-s,c); p.z+=1.75; p.xz=m*p.xz; p.z-=1.75; n.xz=m*n.xz; }`, frag: `void actorFrag(inout vec3 c, inout vec3 n, inout float r){ gGlow=c*.05; }` }));
  const object = new THREE.Group(), body = new THREE.Group(); body.add(mesh); object.add(body); object.visible = false; object.name = 'scissors'; let T = -1;
  return {
    object, duration: .7,
    /** Starts the animation; the blades close at 0.42s. Returns the length in seconds. */
    snip() { T = 0; object.visible = true; body.scale.setScalar(.001); return .7; },
    /** Extra for menus and staging: hold a pose (0 closed .. 1 open). */
    pose(k) { T = -1; object.visible = true; body.scale.setScalar(1); body.position.z = 0; u.uOpen.value = k * .55; },
    update(dt) {
      if (T < 0) return; T += dt; const a = clamp(T / .16, 0, 1), close = clamp((T - .3) / .12, 0, 1), out = clamp((T - .55) / .15, 0, 1);
      u.uOpen.value = .55 * a * (1 - close * close) ; const over = a < 1 ? a * (1.6 - .6 * a) : 1;
      body.scale.setScalar(Math.max(.001, over * (1 - out * out))); body.position.z = -2.4 * (1 - a) + .3 * close - 2.4 * out; if (T >= .7) { T = -1; object.visible = false; }
    },
    dispose: freeAll(object),
  };
}

/* ------------------------------------------------------------------ CHARM -- */
// Origin is the hook: put it on the thread and the picture hangs below, facing +Z.
export function createCharm() {
  const parts = [], W = 1.5, Hh = 1.15, fr = '#c07f3f';
  for (const s of [-1, 1]) {
    parts.push(part(new THREE.CapsuleGeometry(.15, W * 2, 5, 10), fr, WOOD, { p: [0, -2.35 + s * Hh, 0], r: [0, 0, Math.PI / 2], s: [1, 1, .9] }));
    parts.push(part(new THREE.CapsuleGeometry(.15, Hh * 2, 5, 10), fr, WOOD, { p: [s * W, -2.35, 0], s: [1, 1, .9] }));
    parts.push(part(ball(.1, 10, 8), '#ffcf66', METAL, { p: [s * W, -2.35 + Hh, .12] }));
    parts.push(part(pipe([[0, 0, 0], [s * W * .5, -.6, 0], [s * W, -2.35 + Hh, 0]], .038, 8, 6), CREAM, FELT));
    for (const k of [-1, 1]) parts.push(part(ball(.2, 12, 8), '#ffcf66', METAL, { p: [s * W, -2.35 + k * Hh, .02], s: [1, 1, .75] }));
  }
  parts.push(part(new THREE.TorusGeometry(.17, .05, 8, 20), '#ffcf66', METAL)); parts.push(part(new THREE.BoxGeometry(W * 2, Hh * 2, .06), '#8a5a30', WOOD, { p: [0, -2.35, -.06] }));
  const frame = new THREE.Mesh(merge(parts), craft('charm'));
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = 296; const c = cv.getContext('2d');
  const gr = c.createLinearGradient(0, 0, 0, 296); gr.addColorStop(0, '#2b8a90'); gr.addColorStop(.6, '#f7bd8c'); c.fillStyle = gr; c.fillRect(0, 0, 384, 296);
  c.fillStyle = '#fff3df'; c.beginPath(); c.arc(276, 92, 34, 0, TAU); c.fill();
  const stitch = (path, color, w = 3) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round'; c.setLineDash([9, 8]); c.stroke(path); c.setLineDash([]); };
  for (const [y, a, f, k, s2] of [[178, 24, 90, '#e58f5a', '#ffd9b5'], [212, 20, 130, '#4d9a72', '#c7ecc9'], [250, 14, 70, '#1f6a5c', '#8fd3bd']]) {
    const mk = (d, close) => { const p = new Path2D(); for (let x = -8; x <= 392; x += 8) { const yy = y + d + Math.sin(x / f + y) * a; x < 0 ? p.moveTo(x, yy) : p.lineTo(x, yy); } if (close) { p.lineTo(392, 300); p.lineTo(-8, 300); } return p; };
    c.fillStyle = k; c.fill(mk(0, true)); stitch(mk(9), s2);
  }
  c.fillStyle = '#fff3df'; c.fillRect(92, 150, 52, 44); c.fillStyle = '#8a5be0'; c.beginPath(); c.moveTo(82, 152); c.lineTo(118, 118); c.lineTo(154, 152); c.fill(); c.fillStyle = '#ffb81c'; c.fillRect(111, 168, 15, 26);
  c.globalAlpha = .10; for (let i = 0; i < 384; i += 4) { c.fillStyle = i % 8 ? '#000' : '#fff'; c.fillRect(i, 0, 1.6, 296); if (i < 296) c.fillRect(0, i, 384, 1.6); } c.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 - .1, Hh * 2 - .1), new THREE.MeshLambertMaterial({ map: tex })); pic.position.set(0, -2.35, .02);
  const object = new THREE.Group(), body = new THREE.Group(); body.add(frame, pic); object.add(body); object.name = 'charm'; let ang = .35, vel = 0;
  return {
    object, /** Extra: a push, in rad/s, e.g. when the loop tightens. */ kick(v) { vel += v; },
    update(dt, t) { const d = Math.min(dt, .033); vel += (-ang * 9 - vel * .7 + Math.sin(t * 1.1) * .22) * d; ang += vel * d; body.rotation.z = ang; body.rotation.y = Math.sin(t * .8) * .12; },
    dispose: freeAll(object),
  };
}

/* ------------------------------------------------------------------ BURST -- */
// Ballistic particles computed on the GPU; fire() writes only the new instances.
export function createBurst(scene, max = 480) {
  const S = 12, data = new Float32Array(max * S), ib = new THREE.InstancedInterleavedBuffer(data, S, 1); ib.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < max; i++) data[i * S + 3] = -99;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = max;
  ['p0', 'v0', 'k0'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
  const u = { uTime: { value: 0 } };
  const object = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 p0,v0,k0; uniform float uTime; varying vec2 vP; varying vec3 vC; varying float vK,vF; void main(){ float a=uTime-p0.w, f=a/v0.w; vF=f; vK=floor(k0.w); vC=k0.rgb; vP=position.xy; float sd=fract(k0.w)*6.28318;
      if(f<0.||f>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float dr=vK==0.?2.6:1.5; vec3 p=p0.xyz+v0.xyz*(1.-exp(-dr*a))/dr; p.y-=(vK==2.?4.5:vK==0.?.5:.9)*a*a; if(vK==0.) p+=vec3(sin(a*3.+sd),cos(a*2.3+sd),sin(a*2.+sd*2.))*.35*f;
      float s=(vK==2.?.30:vK==1.?.36:.26)*(.7+.6*fract(sd*3.7))*smoothstep(0.,.06,f)*(vK==2.?smoothstep(1.,.8,f):1.-f*.6);
      float r=sd+a*(vK==2.?7.:2.); vec2 q=position.xy; if(vK==2.) q.x*=max(abs(cos(a*6.+sd)),.12); q=mat2(cos(r),sin(r),-sin(r),cos(r))*q; vec4 mv=viewMatrix*vec4(p,1.); mv.xy+=q*s*max(1.,-mv.z/32.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vK,vF; void main(){ float r=length(vP), a; vec3 c=vC;
      if(vK==0.){ float an=atan(vP.y,vP.x); a=smoothstep(1.,.1,r+.22*sin(an*5.)+.12*sin(an*11.))*.85*(1.-vF); c=mix(c,vec3(1.,.93,.82),.35); }
      else if(vK==1.){ vec2 q=abs(vP); a=clamp(.10/(q.x*q.y*9.+.05)-.18-r*.3,0.,1.)*(1.-vF); a*=smoothstep(1.,.6,r); c=mix(c,vec3(1.,.95,.8),.55)*1.3; }
      else { a=smoothstep(1.,.92,r); vec2 q=abs(vP); a*=smoothstep(.13,.2,length(q-.24)); c*=.72+.4*smoothstep(-1.,1.,vP.y+vP.x*.5); c*=1.-.35*smoothstep(.08,.0,abs(r-.72)); }
      if(a<.01) discard; gl_FragColor=vec4(c,a); ${OUT} }`,
  }));
  object.frustumCulled = false; object.renderOrder = 3; object.name = 'burst'; object.visible = false; scene?.add(object);
  let next = 0, until = 0; const c = new THREE.Color();
  return {
    object,
    fire(pos, color = CREAM, count = 24) {
      count = Math.min(count | 0, max); c.set(color); const now = u.uTime.value;
      for (let i = 0; i < count; i++) {
        const o = next * S, z = Math.random() * 2 - 1, a = Math.random() * TAU, q = Math.sqrt(1 - z * z), k = i % 5 === 0 ? 2 : i % 5 < 3 ? 1 : 0, v = (k === 0 ? 4 : 9) * (.4 + Math.random());
        data[o] = pos.x; data[o + 1] = pos.y; data[o + 2] = pos.z; data[o + 3] = now;
        data[o + 4] = Math.cos(a) * q * v; data[o + 5] = Math.sin(a) * q * v + 1.5; data[o + 6] = z * v; data[o + 7] = .8 + Math.random() * .9;
        const w = Math.random() * .3; data[o + 8] = c.r + (1 - c.r) * w; data[o + 9] = c.g + (1 - c.g) * w; data[o + 10] = c.b + (1 - c.b) * w; data[o + 11] = k + Math.random() * .99;
        if (ib.updateRanges.length > 60) { ib.clearUpdateRanges(); ib.addUpdateRange(0, data.length); } else if (i === 0 || next === 0) ib.addUpdateRange(o, Math.min(count - i, max - next) * S);
        next = (next + 1) % max;
      }
      ib.needsUpdate = true; until = now + 1.8; object.visible = true;
    },
    update(dt) { u.uTime.value += dt; if (u.uTime.value > until) object.visible = false; },
    dispose: freeAll(object),
  };
}
