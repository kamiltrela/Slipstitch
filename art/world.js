// WORLD — the haberdashery sky: felt dome, quilted hills, giant notions, lint and snow.
// One shared uniform block drives every material, so a mood change is a single cross-fade.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const WHITE = new THREE.Color(1, 1, 1);
const GROUND_R = 1000;
const SHADOW_SPAN = 900; // world units covered by the baked shadow texture
const SUN_AZ = new THREE.Vector2(0.56, -0.83).normalize(); // compass direction of sun and moon (x,z)

const K = { FELT: 0, WIND: 1, WOOD: 2, METAL: 3, PLASTIC: 4, DIMPLE: 5, TAPE: 6, CLOUD: 7, YARN: 8, PINE: 9 };

// ---------------------------------------------------------------- moods
const MOODS = {
  day: {
    top: '#0e4f57', upper: '#2c8487', lower: '#a6cdb8', hor: '#f7c396', glow: '#ff9a4a', sun: '#ffe9ae',
    light: '#ffd9a0', ambSky: '#8fbcc0', ambGnd: '#8a5f58', cloud: '#fff3df', stitch: '#fff3df',
    lightI: 1.0, ambI: 0.62, el: 0.27, fogD: 0.0016, snow: 0, night: 0, glowI: 0.55, shadow: 0.5, sat: 1,
    dir: 2.4, hemi: 2.7, lint: 0.75,
  },
  dusk: {
    top: '#2a2350', upper: '#4a3c78', lower: '#8d6699', hor: '#efb49c', glow: '#ff9a62', sun: '#ffd9a0',
    light: '#e2b3d0', ambSky: '#8a88cc', ambGnd: '#574878', cloud: '#f5cfcd', stitch: '#ffe0cf',
    lightI: 0.78, ambI: 0.6, el: 0.14, fogD: 0.0017, snow: 0, night: 0.18, glowI: 0.5, shadow: 0.5, sat: 0.84,
    dir: 2.0, hemi: 2.6, lint: 0.7,
  },
  night: {
    top: '#0a1230', upper: '#15264f', lower: '#28477a', hor: '#5b7fa6', glow: '#7fa8d8', sun: '#fdf3d6',
    light: '#a9c4f2', ambSky: '#4a66a0', ambGnd: '#2f2f58', cloud: '#9db0d6', stitch: '#bcd0f0',
    lightI: 0.55, ambI: 0.62, el: 0.42, fogD: 0.0017, snow: 0, night: 1, glowI: 0.28, shadow: 0.45, sat: 0.85,
    dir: 1.6, hemi: 3.0, lint: 0.5,
  },
  snow: {
    top: '#245a72', upper: '#5a9bb0', lower: '#b5d6da', hor: '#f7dccb', glow: '#ffc08a', sun: '#fff2cf',
    light: '#fff0dc', ambSky: '#b4d2ee', ambGnd: '#8f93c0', cloud: '#fffaf2', stitch: '#ffffff',
    lightI: 0.82, ambI: 0.66, el: 0.22, fogD: 0.0019, snow: 1, night: 0, glowI: 0.42, shadow: 0.42, sat: 1,
    dir: 2.0, hemi: 2.7, lint: 0.25,
  },
};
const COLOR_KEYS = ['top', 'upper', 'lower', 'hor', 'glow', 'sun', 'light', 'ambSky', 'ambGnd', 'cloud', 'stitch'];
const NUM_KEYS = ['lightI', 'ambI', 'el', 'fogD', 'snow', 'night', 'glowI', 'shadow', 'sat', 'dir', 'hemi', 'lint'];

const PATCHES = ['#c0893a', '#63304d', '#2a6c72', '#e6d3ae', '#c27a7f', '#7c8c5c', '#34507a', '#d9b98c'];

// ---------------------------------------------------------------- helpers
function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/** Terrain height. Flat and low under the arena, rolling further out, rising to a hilly horizon. */
function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const a = smooth(85, 380, r), far = smooth(380, 800, r);
  let h = -50 + 1.8 * (Math.sin(x * 0.034 + 1) + Math.sin(z * 0.039 + 0.4));
  h += a * (15 + 15 * Math.sin(x * 0.0135 + 0.6) * Math.cos(z * 0.0118 - 0.8) + 9 * Math.sin((x + z) * 0.021 + 2) + 5 * Math.sin((x - z * 0.6) * 0.036));
  h += far * (14 + 17 * Math.sin(Math.atan2(z, x) * 7 + 1) + 9 * Math.sin(Math.atan2(z, x) * 13));
  return h;
}

/** Collects geometries into one buffer with per-vertex colour and (kind, tint) data. */
class Bag {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.u = []; this.i = []; }
  add(geo, color, kind = K.FELT, tint = 0, matrix = null) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    const base = this.p.length / 3, v = new THREE.Vector3(), col = new THREE.Color(color);
    const nm = matrix && new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); if (matrix) v.applyMatrix4(matrix); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i); if (nm) v.applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(col.r, col.g, col.b); this.k.push(kind, tint);
      this.u.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.i.push(base + geo.index.getX(i));
    else for (let i = 0; i < pos.count; i++) this.i.push(base + i);
    geo.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 2));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** Tiling felt: matted short fibres around mid grey. */
function feltTexture(rng) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const x = rng() * S, y = rng() * S, a = rng() * TAU, l = 5 + rng() * 16, b = (rng() - 0.5) * 2;
    g.strokeStyle = rng() < 0.5 ? `rgba(255,255,255,${0.05 + rng() * 0.13})` : `rgba(0,0,0,${0.05 + rng() * 0.13})`;
    g.lineWidth = 0.6 + rng() * 1.2;
    g.beginPath();
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    for (const ox of (x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0])) for (const oy of (y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0])) {
      g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * 0.5 - dy * b * 0.4, y + oy + dy * 0.5 + dx * b * 0.4, x + ox + dx, y + oy + dy);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function tapeTexture() {
  const c = canvas(1024, 128), g = c.getContext('2d');
  g.fillStyle = '#f3d67e'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#e2bb58'; g.fillRect(0, 0, 1024, 7); g.fillRect(0, 121, 1024, 7);
  g.fillStyle = '#2a2740'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 40; i++) {
    const x = (i + 0.5) * 25.6, big = i % 10 === 0, half = i % 5 === 0;
    const h = big ? 52 : half ? 38 : 24;
    g.fillRect(x - (big ? 3 : 1.7), 7, big ? 6 : 3.4, h);
    if (!big) g.fillRect(x - 1.2, 121 - h * 0.45, 2.4, h * 0.45);
  }
  g.font = '900 58px Nunito, "Arial Black", Arial, sans-serif';
  for (let i = 0; i < 4; i++) g.fillText(String((i + 1) * 10), i * 256 + 128 + 12.8, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** 2x2 atlas of cut-felt snowflakes. */
function flakeTexture() {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    g.save(); g.translate((k % 2) * 128 + 64, (k >> 1) * 128 + 64);
    for (let a = 0; a < 6; a++) {
      g.save(); g.rotate(a * TAU / 6); g.lineWidth = 9;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 50);
      if (k !== 2) { g.moveTo(0, 28); g.lineTo(13, 42); g.moveTo(0, 28); g.lineTo(-13, 42); }
      if (k === 1) { g.moveTo(0, 14); g.lineTo(9, 22); g.moveTo(0, 14); g.lineTo(-9, 22); }
      g.stroke();
      if (k > 1) { g.beginPath(); g.arc(0, 46, 9, 0, TAU); g.fill(); }
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, k === 3 ? 20 : 13, 0, TAU); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); return t;
}

// ---------------------------------------------------------------- shaders
const COMMON = /* glsl */`
uniform vec3 uTop,uUpper,uLower,uHor,uGlow,uSun,uLight,uAmbSky,uAmbGnd,uCloud,uStitch,uSunDir,uLightDir;
uniform float uFogD,uSnow,uNight,uGlowI,uShadow,uSat,uTime;
uniform sampler2D uFelt;
float hash(vec2 p){p=fract(p*vec2(.1031,.1030)+.17);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13+p.y);}
vec3 skyBase(vec3 d){
  float e=d.y;
  vec3 c=mix(uHor,uLower,smoothstep(-.01,.2,e));
  c=mix(c,uUpper,smoothstep(.14,.5,e));
  c=mix(c,uTop,smoothstep(.42,.95,e));
  float s=max(dot(d,uSunDir),0.);
  return c+uGlow*uGlowI*(pow(s,5.)*.22+pow(s,30.)*.4);
}
vec3 fogged(vec3 c,vec3 wp){
  vec3 v=wp-cameraPosition;float d=length(v);v/=d;v.y=max(v.y,0.);
  float f=d*uFogD;f=1.-exp(-f*f);
  return mix(c,skyBase(normalize(v)),f);
}
float felt3(vec3 p,vec3 n){
  vec3 w=abs(n);w*=w;w/=(w.x+w.y+w.z);
  return texture2D(uFelt,p.zy).r*w.x+texture2D(uFelt,p.xz).r*w.y+texture2D(uFelt,p.xy).r*w.z;
}
// matte cloth: wrapped sun, hemisphere bounce
vec3 cloth(vec3 n,float sh){
  float l=dot(n,uLightDir)*.62+.38;l=max(l,0.);
  return mix(uAmbGnd,uAmbSky,n.y*.5+.5)+uLight*l*l*1.25*sh;
}
vec3 satur(vec3 c){return mix(vec3(dot(c,vec3(.25,.6,.15))),c,uSat);}
`;
const OUT = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;

const SKY_VS = /* glsl */`varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`;
const SKY_FS = COMMON + /* glsl */`
varying vec3 vD;
void main(){
  vec3 d=normalize(vD);
  float el=asin(clamp(d.y,-1.,1.)),az=atan(d.z,d.x),px=max(fwidth(el),.0008);
  vec3 col=skyBase(d);
  float shade=1.,st=0.;
  // overlapping cut-felt layers, highest first, each with its own shadow and running stitch
  for(int i=0;i<7;i++){
    float f=float(i),b=1.02-f*.155-f*f*.0015;
    float amp=.05-.004*f;
    float ed=b+amp*(sin(az*(3.+mod(f,3.))+f*2.1)*.6+sin(az*(7.+mod(f*2.,5.))+f*4.7+uTime*.006)*.4);
    float in_=smoothstep(px,-px,el-ed);
    float up=max(el-ed,0.);
    shade=mix(shade*(1.-.16*exp(-up*42.)),1.+.035*smoothstep(.05,0.,ed-el),in_);
    vec3 dd=d;dd.y=mix(d.y,sin(b-.1),.75);
    col=mix(col,skyBase(normalize(dd)),in_);
    float N=floor(cos(b)*132.),u=abs(fract(az*N/6.28318)-.5);
    float line=smoothstep(.0021+px,.0021,abs(el-ed+.017))*smoothstep(.34,.30,u);
    st=mix(st,line,in_);
  }
  float fel=felt3(d*2.6,d);
  col*=shade;
  col=mix(col,uStitch,st*.42);
  // stars are little cross-stitches
  if(uNight>.02&&el>.05){
    float row=floor(el*20.),re=(row+.5)/20.,n=floor(cos(re)*20.*6.28318);
    vec2 q=vec2(fract((az/6.28318+.5)*n),fract(el*20.))-.5;vec2 id=vec2(floor((az/6.28318+.5)*n),row);
    float h=hash(id+3.1);
    if(h>.72){
      q-=(vec2(hash(id+9.),hash(id+17.))-.5)*.5;
      float ca=cos(h*40.),sa=sin(h*40.);q=mat2(ca,-sa,sa,ca)*q;
      float s=.10+.13*fract(h*91.),w=px*20.*.6+.012;
      float cr=max(smoothstep(w,w*.4,abs(q.x))*smoothstep(s,s*.7,abs(q.y)),smoothstep(w,w*.4,abs(q.y))*smoothstep(s,s*.7,abs(q.x)));
      col+=cr*uNight*smoothstep(.05,.3,el)*vec3(1.,.93,.78)*(.55+.35*sin(uTime*1.3+h*200.));
    }
  }
  // sun: appliqued felt disc with stitched rays. at night it is a mother-of-pearl button
  vec3 sx=normalize(cross(uSunDir,vec3(0.,1.,0.))),sy=cross(sx,uSunDir);
  vec2 q=vec2(dot(d,sx),dot(d,sy));float front=step(0.,dot(d,uSunDir));
  float r=length(q),a=atan(q.y,q.x);
  float moon=smoothstep(.4,.7,uNight),day=1.-moon;
  float R2=.128+.006*cos(a*18.);
  float ring=smoothstep(px,-px,r-R2)*front*day;
  col*=1.-.14*front*exp(-max(r-mix(R2,.088,moon),0.)*60.)*(1.-step(r,.05));
  col=mix(col,mix(col,uSun,.42),ring);
  float disc=smoothstep(px,-px,r-.088)*front;
  vec3 sc=uSun*(1.04-.12*smoothstep(.05,.09,r));
  float ms=smoothstep(.070,.074,r)*.14;
  float hole=smoothstep(px,-px,length(abs(q)-.019)-.0095);
  sc=mix(sc,sc*(1.-ms)*mix(1.,.45,hole),moon);
  col=mix(col*(1.-.0*disc),sc,disc);
  float sr=smoothstep(.0017+px,.0017,abs(r-.079))*step(abs(fract(a*30./6.28318)-.5),.3)*day;
  float rayw=abs(fract(a*18./6.28318+.5)-.5)/18.*6.28318*r;
  float ray=smoothstep(.0022+px,.0022,rayw)*step(.145,r)*step(r,.2)*step(.25,fract(r*36.))*day*front;
  col=mix(col,vec3(1.,.72,.38),sr*disc*.7);
  col=mix(col,uSun,ray*.75);
  col*=1.+(fel-.5)*.34;
  gl_FragColor=vec4(satur(col),1.);${OUT}
}`;

const GROUND_VS = /* glsl */`varying vec3 vW,vN;void main(){vW=position;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const GROUND_FS = COMMON + /* glsl */`
varying vec3 vW,vN;
uniform vec3 uPatch[8];
uniform sampler2D uShade;
void main(){
  vec2 w=vW.xz;
  vec2 p=w+vec2(11.*sin(w.y*.016+.7)+4.*sin(w.x*.031),11.*sin(w.x*.0145)+4.*sin(w.y*.027+2.));
  const float S=42.;const mat2 R=mat2(.94,-.342,.342,.94);
  p=R*p;
  float fw=length(fwidth(p))*.7;
  vec2 id=floor(p/S),q=fract(p/S);float s=S;
  float h=hash(id+40.);
  if(h>.72){id=id*2.+floor(q*2.)+100.;q=fract(q*2.);s=S*.5;}
  // nearest seam of the patch: distance, direction away from it, coordinate along it
  vec2 m=min(q,1.-q);float e;vec2 g;float al;
  if(m.x<m.y){e=m.x;g=vec2(q.x<.5?1.:-1.,0.);al=q.y;}else{e=m.y;g=vec2(0.,q.y<.5?1.:-1.);al=q.x;}
  float h2=hash(id*1.7+11.);
  if(h2>.55){ // half-square triangles
    bool fl=h2>.78;vec2 t=fl?vec2(1.-q.x,q.y):q;
    float dd=(t.x-t.y)*.7071;float sd=dd>0.?1.:-1.;
    if(abs(dd)<e){e=abs(dd);g=vec2(fl?-1.:1.,-1.)*.7071*sd;al=(t.x+t.y)*.7071;}
    id+=sd*.37;
  }
  e*=s;al*=s;
  float hc=hash(id*2.3+5.),hp=hash(id*3.1+71.);
  int ci=int(floor(hc*7.999));
  vec3 base=uPatch[0];
  for(int i=0;i<8;i++)if(i==ci)base=uPatch[i];
  vec3 alt=mix(base,uPatch[3],.42);if(ci==3||ci==7)alt=mix(base,uPatch[4],.45);
  // printed cottons, faded out before they can shimmer
  float det=1.-smoothstep(.35,1.4,fw);vec2 c=q*s;float pr=0.;
  if(hp<.2)pr=smoothstep(.75+fw,.75-fw,length(fract(c/4.25)*4.25-2.125));
  else if(hp<.36)pr=smoothstep(.5-fw*.2,.5+fw*.2,abs(fract((c.x+c.y)/5.)-.5)*2.);
  else if(hp<.52)pr=.5*(step(.5,fract(c.x/4.25))+step(.5,fract(c.y/4.25)));
  else if(hp<.62)pr=smoothstep(.62+fw,.62-fw,abs(abs(fract(c.x/8.5)*8.5-4.25)-abs(fract(c.y/4.25)*4.25-2.125)))*.8;
  vec3 col=mix(base,alt,mix(.22,pr,det)*step(hp,.62)*.8);
  // snow keeps the quilt readable: white batting with a tint of each patch
  float sn=uSnow*smoothstep(.55,.85,vN.y);
  col=mix(col,mix(vec3(.9,.94,1.),col,.34+.2*step(.7,hp)),sn);
  float tex=texture2D(uFelt,p*.045).r;
  // pillow relief
  vec3 n=normalize(vN);
  vec2 gw=g*R;
  float sl=exp(-e*.34)*.85*(1.-smoothstep(2.,7.,fw));
  n=normalize(n-vec3(gw.x,0.,gw.y)*sl*.9);
  float ao=mix(.42,1.,smoothstep(-.1,1.7+fw,e+fw*.25))*mix(.92,1.05,smoothstep(0.,s*.35,e));
  vec2 suv=w/${SHADOW_SPAN.toFixed(1)}+.5;
  float sh=1.-texture2D(uShade,suv).r*uShadow*1.35;
  vec3 lit=cloth(n,sh)*mix(1.,sh,.35);
  ao=mix(ao,sqrt(ao),uSnow);
  col*=lit*ao*(1.+(tex-.5)*.7*det+(texture2D(uFelt,p*.006).r-.5)*.3);
  // running stitch, two units inside every seam
  float sw=.2+fw*.35;
  float stl=smoothstep(sw+fw*.6,sw*.6,abs(e-2.1))*smoothstep(.36+fw*.1,.30-fw*.1,abs(fract(al/3.1)-.5));
  float hole=smoothstep(.55+fw,.2,length(vec2((abs(fract(al/3.1)-.5)-.4)*3.1,e-2.1)));
  float vis=1.-smoothstep(.7,2.6,fw);
  col*=1.-.4*hole*det;
  col=mix(col,mix(uStitch,mix(vec3(.12,.42,.42),vec3(.75,.35,.42),step(.5,hc)),uSnow*.85)*lit,stl*vis*.7);
  col=mix(col,(uLower+uHor)*.36,.15); // a little air between the flyer and the quilt, so thread stays in front
  gl_FragColor=vec4(satur(fogged(col,vW)),1.);${OUT}
}`;

const PROP_VS = /* glsl */`
attribute vec3 aCol;attribute vec2 aK;
varying vec3 vW,vN,vC,vL;varying vec2 vU;varying float vKind;
uniform float uGrow;
void main(){
  vec3 p=position*uGrow,n=normal;vC=aCol;vKind=aK.x;vU=uv;vL=position;
  #ifdef USE_INSTANCING
    mat3 m=mat3(instanceMatrix);
    n=m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
    p=(instanceMatrix*vec4(p,1.)).xyz;
  #else
    p=position;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vC=mix(vC,vC*instanceColor,aK.y);
  #endif
  vW=p;vN=normalize(n);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const PROP_FS = COMMON + /* glsl */`
varying vec3 vW,vN,vC,vL;varying vec2 vU;varying float vKind;
uniform sampler2D uTape;
vec3 bump(vec3 n,float H){
  vec3 a=dFdx(vW),b=dFdy(vW),r1=cross(b,n),r2=cross(n,a);float det=dot(a,r1);
  vec3 g=sign(det)*(dFdx(H)*r1+dFdy(H)*r2);
  return normalize(abs(det)*n-g+n*1e-9);
}
void main(){
  vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
  int k=int(vKind+.5);
  vec3 col=vC,V=normalize(cameraPosition-vW);
  float fw=length(fwidth(vW)),det=1.-smoothstep(.25,1.3,fw);
  float gloss=0.,spw=40.,fuzz=.3,ao=1.;
  float tex=felt3(vW*.07,n);
  if(k==${K.WIND}){ // wound thread
    float y=vU.y*46.+vU.x*2.;float wv=abs(fract(y)-.5)*2.;float d2=1.-smoothstep(.25,.8,fwidth(y));
    ao=mix(.8,mix(1.08,.5,wv*wv),d2);n=normalize(n+vec3(0.,(fract(y)-.5)*.9*d2,0.));gloss=.16;spw=14.;
    col*=.94+.12*hash(vec2(floor(y),3.));
  }else if(k==${K.WOOD}){
    float gr=texture2D(uFelt,vec2(vW.y*.012+vU.x*.3,(vW.x+vW.z)*.09)).r;
    col*=.86+.5*(gr-.36);gloss=.14;spw=22.;fuzz=.08;
  }else if(k==${K.METAL}||k==${K.DIMPLE}){
    if(k==${K.DIMPLE}){
      vec2 u=vU*vec2(34.,26.);u.x+=.5*mod(floor(u.y),2.);float l=length(fract(u)-.5);
      float on=smoothstep(.22,.26,vU.y)*smoothstep(1.,.96,vU.y);
      float dm=smoothstep(.36,.2,l)*on*(1.-smoothstep(.3,.9,fwidth(u.y)));
      ao=1.-.5*dm;n=bump(n,-dm*.7);
    }
    vec3 r=reflect(-V,n);
    vec3 env=mix(uAmbGnd*.9,skyBase(normalize(vec3(r.x,abs(r.y),r.z))),smoothstep(-.25,.12,r.y));
    col=col*(env*.85+cloth(n,1.)*.35);
    col+=uLight*pow(max(dot(r,uLightDir),0.),38.)*.9;
    col*=ao;
  }else if(k==${K.PLASTIC}){gloss=.55;spw=70.;fuzz=.05;col*=.96+(tex-.5)*.1;
  }else if(k==${K.TAPE}){
    col=texture2D(uTape,vU).rgb;if(!gl_FrontFacing)col=vec3(.8,.62,.28);fuzz=.1;
  }else if(k==${K.CLOUD}){
    // quilted pillow: diamond channels, blanket stitch near the edge
    vec2 c=mat2(.7071,.7071,-.7071,.7071)*vL.xy*3.1+.3;vec2 f=abs(fract(c)-.5);
    float seam=.5-max(f.x,f.y);float inside=smoothstep(.9,.8,vU.y);
    float fd=1.-smoothstep(.06,.3,length(fwidth(c)));
    float H=(1.-exp(-seam*7.))*inside;
    n=bump(n,H*2.6*fd);
    ao=mix(1.,mix(.86,1.04,smoothstep(0.,.16,seam)),inside*fd);
    float ed=abs(vU.y-.885),aw=fwidth(vU.y);
    float s=smoothstep(.012+aw,.010,ed)*step(abs(fract(vU.x)-.5),.3);
    ao*=mix(1.,.84,smoothstep(.035,.0,ed));
    col=vC*uCloud*mix(1.,.98,0.);
    vec3 L=cloth(n,1.)*.8+uCloud*.42;
    col=col*L*ao*(1.+(tex-.5)*.45);
    col=mix(col,mix(uUpper,uGlow,.25)*.9+.1*uCloud,s*.62);
    float back=pow(max(dot(-V,uSunDir),0.),4.);
    col+=uGlow*uGlowI*back*smoothstep(.55,1.,vU.y)*.55;
    gl_FragColor=vec4(satur(fogged(col,vW)),1.);${OUT}
    return;
  }else if(k==${K.YARN}){
    float y=vU.y*3.+vU.x*70.;float d2=1.-smoothstep(.3,.9,fwidth(y));
    ao=mix(.88,1.1-.5*pow(abs(fract(y)-.5)*2.,2.),d2);fuzz=.45;
  }else{col*=1.+(tex-.5)*.75*det;}
  if(k!=${K.METAL}&&k!=${K.DIMPLE}){
    vec3 L=cloth(n,1.)+uAmbSky*.32;
    float fr=pow(1.-max(dot(n,V),0.),3.);
    vec3 h=normalize(V+uLightDir);
    col=col*L*ao+col*fr*fuzz*(uAmbSky+uLight*.4)+uLight*gloss*pow(max(dot(n,h),0.),spw);
  }
  float cap=uSnow*smoothstep(.45,.72,n.y+(tex-.5)*.5);
  if(k==${K.PINE})cap=uSnow*smoothstep(.29,.17,vU.y+(tex-.5)*.5);
  if(k!=${K.TAPE})col=mix(col,vec3(.93,.96,1.)*cloth(n,1.)*.95,cap);
  float grd=smoothstep(-60.,-34.,vW.y); // settle props into the ground
  col*=mix(.78,1.,grd);
  gl_FragColor=vec4(satur(fogged(col,vW)),1.);${OUT}
}`;

const BULB_VS = /* glsl */`
attribute vec3 aC;attribute float aPh;varying vec3 vC,vW;varying vec2 vQ;varying float vB;
uniform float uTime,uSnow;
void main(){
  vec3 c=instanceMatrix[3].xyz;vC=aC;vB=.62+.38*sin(uTime*(1.1+fract(aPh*7.)*1.4)+aPh*40.);vQ=position.xy;
  #ifdef HALO
    vec4 mv=viewMatrix*vec4(c,1.);mv.xy+=position.xy*9.*uSnow;vW=c;gl_Position=projectionMatrix*mv;
  #else
    vec3 p=(instanceMatrix*vec4(position*uSnow,1.)).xyz;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  #endif
}`;
const BULB_FS = COMMON + /* glsl */`
varying vec3 vC,vW;varying vec2 vQ;varying float vB;
void main(){
  #ifdef HALO
    float r=length(vQ)*2.;float g=max(0.,1.-r);float d=length(vW-cameraPosition)*uFogD;
    gl_FragColor=vec4(vC*g*g*g*.7*vB*uSnow*exp(-d*d),1.);
  #else
    gl_FragColor=vec4(fogged(mix(vC,vec3(1.),.35)*(.7+.6*vB),vW),1.);
  #endif
  ${OUT}
}`;

const FLOAT_VS = /* glsl */`
attribute vec4 aS;uniform float uTime,uLint,uSnow,uBox;uniform vec3 uVel;
varying vec2 vQ;varying float vA,vH;
void main(){
  vH=aS.w;vec3 p=aS.xyz*uBox;float t=uTime;
  #ifdef FLAKE
    p+=vec3(sin(t*.5+vH*50.)*2.+t*.7,-t*(2.6+vH*2.4),cos(t*.43+vH*70.)*2.);
  #else
    p+=vec3(sin(t*.21+vH*60.)*1.6+t*.35,sin(t*.17+vH*90.)*1.2+t*.12,cos(t*.19+vH*30.)*1.6);
  #endif
  p=mod(p-cameraPosition,uBox)-uBox*.5; // wraps round the camera for ever
  vec3 mv=mat3(viewMatrix)*p;float d=length(p);
  vA=smoothstep(uBox*.5,uBox*.32,d)*smoothstep(1.5,uBox*.1,-mv.z);
  #ifdef FLAKE
    vA*=uSnow;float a=t*(vH-.5)*1.6+vH*30.,s=(.32+.5*fract(vH*13.))*(.4+.6*uSnow);
    vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy;
    mv.xy+=q*vec2(.55+.45*abs(sin(t*.8+vH*20.)),1.)*s*2.;
    vQ=(position.xy+.5)*.5+.5*vec2(step(.5,fract(vH*3.)),step(.5,fract(vH*5.)));
  #else
    vA*=uLint;float a=t*(vH-.5)*.8+vH*30.,s=.08+.12*fract(vH*17.);
    vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*(position.xy*vec2(1.,2.6));
    vec3 v=mat3(viewMatrix)*uVel;float L=length(v.xy);
    float str=smoothstep(4.,16.,length(uVel));
    vec2 dir=L>.01?v.xy/L:vec2(0.,1.);
    vec2 sq=vec2(-dir.y,dir.x)*position.x*.55*s+dir*position.y*(s+L*.028);
    mv.xy+=mix(q*s,sq,str);mv.z+=position.y*v.z*.028*str*2.;
    vQ=position.xy*2.;
  #endif
  gl_Position=projectionMatrix*vec4(mv,1.);
}`;
const FLOAT_FS = COMMON + /* glsl */`
varying vec2 vQ;varying float vA,vH;uniform sampler2D uFlake;
void main(){
  #ifdef FLAKE
    float a=texture2D(uFlake,vQ).a*vA*.92;if(a<.02)discard;gl_FragColor=vec4(mix(vec3(1.),vec3(.8,.9,1.),fract(vH*9.)),a);
  #else
    float a=smoothstep(1.,.35,length(vQ))*vA;gl_FragColor=vec4(mix(uStitch,uCloud,vH)*1.08,a*.9);
  #endif
  ${OUT}
}`;

// ---------------------------------------------------------------- geometry
function groundGeometry() {
  const A = 150, N = 92, pos = new Float32Array((A + 1) * (N + 1) * 3), nor = new Float32Array(pos.length), idx = [];
  let o = 0;
  for (let i = 0; i <= N; i++) {
    const r = GROUND_R * Math.pow(i / N, 1.75);
    for (let j = 0; j <= A; j++, o += 3) {
      const a = (j % A) / A * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r, e = 2;
      const h = heightAt(x, z), nx = h - heightAt(x + e, z), nz = h - heightAt(x, z + e), l = Math.hypot(nx, e, nz);
      pos[o] = x; pos[o + 1] = h; pos[o + 2] = z; nor[o] = nx / l; nor[o + 1] = e / l; nor[o + 2] = nz / l;
      if (i < N && j < A) { const b = i * (A + 1) + j, c = b + A + 1; idx.push(b, b + 1, c); idx.push(b + 1, c + 1, c); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

function spoolGeometry() { // radius 1, y from 0 to 2.8
  const S = 24, b = new Bag();
  const flange = y => [[0.16, y], [0.9, y], [1, y + 0.06], [1, y + 0.2], [0.92, y + 0.27], [0.16, y + 0.27]];
  b.add(lathe(flange(0), S).toNonIndexed(), '#c08a55', K.WOOD);
  b.add(lathe([[0.7, 0.25], [0.8, 0.42], [0.84, 0.9], [0.85, 1.4], [0.84, 1.9], [0.8, 2.38], [0.7, 2.55]], S), '#ffffff', K.WIND, 1);
  b.add(lathe(flange(2.53), S).toNonIndexed(), '#cf9a62', K.WOOD);
  b.add(lathe([[0.66, 2.803], [0.16, 2.803]], S), '#fff3df', K.FELT);
  b.add(lathe([[0.5, 2.808], [0.42, 2.808]], S), '#ffffff', K.FELT, 1);
  b.add(lathe([[0.17, 2.8], [0.17, 2.3], [0, 2.3]], 12), '#3a2430', K.FELT);
  const g = b.build();
  return g;
}

function buttonGeometry() { // radius 1, faces +Z
  const s = new THREE.Shape(); s.absarc(0, 0, 0.97, 0, TAU);
  for (let i = 0; i < 4; i++) { const pts = []; for (let j = 0; j < 10; j++) pts.push(new THREE.Vector2((i & 1 ? 0.25 : -0.25) + Math.cos(j * -TAU / 10) * 0.125, (i & 2 ? 0.25 : -0.25) + Math.sin(j * -TAU / 10) * 0.125)); s.holes.push(new THREE.Path(pts)); }
  const b = new Bag();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 18 }).translate(0, 0, -0.05), '#ffffff', K.PLASTIC, 1);
  b.add(new THREE.TorusGeometry(0.87, 0.13, 6, 36).scale(1, 1, 0.95), '#ffffff', K.PLASTIC, 1);
  b.add(new THREE.TorusGeometry(0.56, 0.025, 3, 28).translate(0, 0, 0.08), '#dddddd', K.PLASTIC, 1);
  for (const a of [Math.PI / 4, -Math.PI / 4]) for (const o of [-0.045, 0.045])
    b.add(new THREE.CylinderGeometry(0.036, 0.036, 0.74, 5).rotateZ(a).translate(o * Math.cos(a), o * Math.sin(a), 0.115), '#fff3df', K.FELT);
  return b.build();
}

function pinGeometry() { // point at y=0, head at y=1
  return new Bag()
    .add(new THREE.CylinderGeometry(0.011, 0.007, 0.95, 5, 1, true).translate(0, 0.475, 0), '#cfd6e2', K.METAL)
    .add(new THREE.SphereGeometry(0.062, 8, 6).translate(0, 0.98, 0), '#ffffff', K.PLASTIC, 1).build();
}

function pineGeometry() { // three scalloped felt skirts, height ~1
  const b = new Bag();
  b.add(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 6).translate(0, 0.08, 0), '#7a4c34', K.WOOD);
  [[0.4, 0.15, 0.45, '#1f5c4d'], [0.31, 0.4, 0.38, '#27705a'], [0.21, 0.64, 0.36, '#328368']].forEach(([r, y, h, c]) => {
    const g = new THREE.ConeGeometry(r, h, 16, 1, true).translate(0, y + h / 2, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < y + 0.01) { const k = i % 2 ? 1.08 : 0.9; p.setXYZ(i, p.getX(i) * k, y - (i % 2 ? 0.035 : 0), p.getZ(i) * k); }
    b.add(g, c, K.PINE);
  });
  b.add(new THREE.OctahedronGeometry(0.06).translate(0, 1.02, 0), '#ffd76a', K.PLASTIC);
  return b.build();
}

/** Inflated pillow with a scalloped cloud outline. uv.x counts stitches, uv.y runs 0 (middle) to 1 (rim). */
function cloudGeometry(lobes) {
  const A = 64, N = 5, B = -0.3, b = { p: [], n: [], u: [], i: [] };
  const rad = []; let len = [0];
  for (let j = 0; j <= A; j++) {
    const a = j / A * TAU, dx = Math.cos(a), dy = Math.sin(a); let r = 0.2;
    for (const [cx, cy, cr] of lobes) { const pr = cx * dx + cy * dy, q = cr * cr - (cx * cx + cy * cy - pr * pr); if (q > 0) r = Math.max(r, pr + Math.sqrt(q)); }
    if (dy < 0) r = Math.min(r, B / dy * (1 - 0.06 * Math.pow(Math.abs(dx), 3)));
    rad.push([dx * r, dy * r]);
    if (j) len.push(len[j - 1] + Math.hypot(rad[j][0] - rad[j - 1][0], rad[j][1] - rad[j - 1][1]));
  }
  const count = Math.round(len[A] / 0.085);
  for (const side of [1, -1]) {
    const base = b.p.length / 3;
    for (let i = 0; i <= N; i++) {
      const s = [0, 0.45, 0.72, 0.87, 0.96, 1][i], z = 0.24 * Math.sqrt(1 - Math.pow(s, 2.6)) * side;
      for (let j = 0; j <= A; j++) { b.p.push(rad[j][0] * s, rad[j][1] * s, z); b.u.push(len[j] / len[A] * count, s); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < A; j++) {
      const p = base + i * (A + 1) + j, q = p + A + 1;
      if (side > 0) { if (i) b.i.push(p, q, p + 1); b.i.push(q, q + 1, p + 1); } else { if (i) b.i.push(p, p + 1, q); b.i.push(q, p + 1, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i);
  g.computeVertexNormals();
  return new Bag().add(g, '#ffffff', K.CLOUD, 1).build();
}

function cushion(bag, x, z, r, color, leaf) {
  const y = heightAt(x, z) + r * 0.28, g = new THREE.SphereGeometry(1, 48, 16), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), c = Math.hypot(X, Z), a = Math.atan2(Z, X);
    const k = 1 - 0.16 * Math.pow(1 - Math.abs(Math.sin(a * 4)), 3) * Math.min(1, c * 1.6);
    p.setXYZ(i, X * k, Y * 0.68 - 0.2 * Math.exp(-c * c * 9) * Math.sign(Y), Z * k);
  }
  g.computeVertexNormals();
  bag.add(g, color, K.FELT, 0, mat(x, y, z, 0, 0.3, 0, r));
  const lf = new THREE.CircleGeometry(0.52, 40), q = lf.attributes.position; // felt calyx
  for (let i = 1; i < q.count; i++) { const a = Math.atan2(q.getY(i), q.getX(i)), k = 0.45 + 0.75 * Math.pow(Math.abs(Math.cos(a * 2.5)), 1.5); q.setXY(i, q.getX(i) * k, q.getY(i) * k); }
  lf.rotateX(-Math.PI / 2);
  for (let i = 0; i < q.count; i++) { const c = Math.hypot(q.getX(i), q.getZ(i)); q.setY(i, 0.72 * Math.sqrt(Math.max(0, 1 - c * c)) - 0.2 * Math.exp(-c * c * 9) + 0.02); }
  lf.computeVertexNormals();
  bag.add(lf, leaf, K.FELT, 0, mat(x, y, z, 0, 0.3, 0, r));
  return y;
}

function scissors(bag, x, z, size, ry) {
  const root = mat(x, heightAt(x, z) - size * 0.09, z, 0, ry, 0.1, size);
  for (const s of [1, -1]) {
    const sh = new THREE.Shape(); // blade: point down, pivot at y=.52
    sh.moveTo(0, 0); sh.lineTo(0.075, 0.42); sh.quadraticCurveTo(0.085, 0.56, 0.03, 0.66); sh.lineTo(-0.03, 0.66); sh.lineTo(-0.035, 0.5); sh.closePath();
    const half = mat(0, 0.52, s * 0.012, 0, 0, s * 0.2).multiply(new THREE.Matrix4().makeScale(-s, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -0.52, 0));
    const M = root.clone().multiply(half);
    bag.add(new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.008), '#c9d2de', K.METAL, 0, M);
    const curve = new THREE.CatmullRomCurve3([[0, 0.62], [-0.01, 0.72], [-0.03, 0.8]].map(p => new THREE.Vector3(p[0], p[1], 0)));
    bag.add(new THREE.TubeGeometry(curve, 6, 0.028, 8), '#d8a544', K.METAL, 0, M);
    bag.add(new THREE.TorusGeometry(0.105, 0.026, 8, 30).scale(0.9, 1.3, 1.1).translate(-0.045, 0.92, 0), '#d8a544', K.METAL, 0, M);
  }
  bag.add(new THREE.CylinderGeometry(0.03, 0.034, 0.075, 16).rotateX(Math.PI / 2).translate(0, 0.52, 0), '#e8bd5c', K.METAL, 0, root);
}

function yarnBall(bag, x, z, r, color, rng, bands) {
  const y = heightAt(x, z) + r * 0.72, c = new THREE.Color(color);
  bag.add(new THREE.SphereGeometry(0.98, 22, 14), c.clone().multiplyScalar(0.55), K.FELT, 0, mat(x, y, z, 0, 0, 0, r));
  for (let i = 0; i < bands; i++) {
    const off = (rng() - 0.5) * 0.9, R = Math.sqrt(1 - off * off), t = 0.055 + rng() * 0.02;
    const g = new THREE.TorusGeometry(R, t, 4, 34).translate(0, 0, off);
    bag.add(g, c.clone().multiplyScalar(0.85 + rng() * 0.3), K.YARN, 0, mat(x, y, z, rng() * 3, rng() * 6, 0, r));
  }
  for (const [rz, ry, col] of [[0.62, 0.5, '#e9c98f'], [-0.55, 1.1, '#e9c98f']]) {
    const m = mat(x, y + r * 0.3, z, 0, ry, rz);
    bag.add(new THREE.CylinderGeometry(r * 0.045, r * 0.045, r * 3.3, 8), col, K.WOOD, 0, m);
    bag.add(new THREE.SphereGeometry(r * 0.12, 12, 8).translate(0, r * 1.65, 0), '#2a7f86', K.PLASTIC, 0, m);
  }
}

/** The tape measure: a road over the hills that takes off into a loop and lands in its own roll. */
function tapeMeasure(bag) {
  const W = 5.5, pts = [], side = [];
  const put = (x, y, z, sx, sy, sz) => { pts.push(new THREE.Vector3(x, y, z)); side.push(new THREE.Vector3(sx, sy, sz)); };
  const road = [[-420, -250], [-330, -190], [-250, -165], [-175, -120], [-110, -95], [-40, -62], [30, -30], [62, 30], [30, 82], [-20, 122], [-10, 180], [70, 190], [135, 130], [160, 75]];
  road.forEach(([x, z], i) => {
    const a = road[Math.max(0, i - 1)], b = road[Math.min(road.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    put(x, 0, z, -(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l);
  });
  const n0 = pts.length - 1;
  // loop-the-loop at the eastern side, drifting north
  const lx = 176, r = 34, y0 = heightAt(lx, -10) + 3;
  for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; put(lx + i * 1.7 - 6, y0 + r - Math.cos(a) * r, 22 - i * 5.5 - Math.sin(a) * r, 1, 0, 0.12); }
  put(196, heightAt(196, -90) + 2, -90, 1, 0, 0.2); put(214, heightAt(214, -135) + 2, -135, 1, 0, 0.3);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), sc = new THREE.CatmullRomCurve3(side, false, 'centripetal');
  const SEG = 420, p = [], u = [], idx = [], v = new THREE.Vector3(), s = new THREE.Vector3(), last = new THREE.Vector3(); let L = 0;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG; curve.getPoint(t, v); sc.getPoint(t, s).normalize();
    const g = Math.max(heightAt(v.x, v.z), heightAt(v.x + s.x * W, v.z + s.z * W), heightAt(v.x - s.x * W, v.z - s.z * W)) + 1.1;
    const k = smooth(n0 - 0.6, n0 + 0.7, t * (pts.length - 1)) * (1 - smooth(pts.length - 3.2, pts.length - 2, t * (pts.length - 1)));
    v.y = Math.max(g, g * (1 - k) + v.y * k);
    if (i) L += v.distanceTo(last); last.copy(v);
    p.push(v.x - s.x * W, v.y - s.y * W, v.z - s.z * W, v.x + s.x * W, v.y + s.y * W, v.z + s.z * W);
    u.push(L / 88, 1, L / 88, 0);
    if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals();
  bag.add(g, '#ffffff', K.TAPE);
  // the roll it came from
  const sp = [], su = [], si = [], T = 150, rx = 214, rz = -157, ry = heightAt(rx, rz) + 19;
  for (let i = 0; i <= T; i++) {
    const a = i / T * TAU * 5 + Math.PI / 2, rr = 21 - i / T * 13;
    for (const w of [-1, 1]) { sp.push(rx + w * W, ry - Math.sin(a) * rr, rz + Math.cos(a) * rr); su.push(i * 0.05, w < 0 ? 1 : 0); }
    if (i) { const b = i * 2; si.push(b - 2, b - 1, b, b - 1, b + 1, b); }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.setIndex(si); sg.computeVertexNormals();
  bag.add(sg, '#ffffff', K.TAPE);
}

// ---------------------------------------------------------------- createWorld
export function createWorld(scene, renderer) {
  const rng = mulberry(20251225), root = new THREE.Group(); root.name = 'world';
  const trash = []; const own = x => (trash.push(x), x);

  // ---- uniforms and mood state
  const U = {
    uSunDir: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() }, uTime: { value: 0 }, uVel: { value: new THREE.Vector3() },
    uFogD: { value: 0 }, uSnow: { value: 0 }, uNight: { value: 0 }, uGlowI: { value: 0 }, uShadow: { value: 0 }, uSat: { value: 1 }, uLint: { value: 0 },
    uPatch: { value: PATCHES.map(c => new THREE.Color(c)) }, uFelt: { value: own(feltTexture(rng)) },
  };
  const cur = {}, targets = {};
  for (const k of COLOR_KEYS) { cur[k] = new THREE.Color(); U['u' + k[0].toUpperCase() + k.slice(1)] = { value: new THREE.Color() }; }
  for (const k of NUM_KEYS) cur[k] = 0;
  for (const m in MOODS) { targets[m] = { ...MOODS[m] }; for (const k of COLOR_KEYS) targets[m][k] = new THREE.Color(MOODS[m][k]); }
  let target = targets.day, started = false, settled = false;

  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sunLight = new THREE.DirectionalLight(0xffffff, 1);
  const fill = new THREE.DirectionalLight(0xffffff, 1); // soft bounce from behind, so thread and hoops never go dark against the sun
  fill.position.set(-SUN_AZ.x, 0.25, -SUN_AZ.y);
  sunLight.target.position.set(0, 0, 0);
  root.add(hemi, sunLight, sunLight.target, fill, fill.target);
  const oldFog = scene.fog, oldBg = scene.background;
  scene.background = null; scene.fog = new THREE.Fog(0xffffff, 110, 760);

  function applyMood(k) {
    let diff = 0;
    for (const c of COLOR_KEYS) { cur[c].lerp(target[c], k); diff += Math.abs(cur[c].r - target[c].r) + Math.abs(cur[c].g - target[c].g) + Math.abs(cur[c].b - target[c].b); }
    for (const n of NUM_KEYS) { cur[n] += (target[n] - cur[n]) * k; diff += Math.abs(cur[n] - target[n]); }
    settled = diff < 1e-3;
    if (settled && k < 1) { applyMood(1); return; }
    U.uTop.value.copy(cur.top); U.uUpper.value.copy(cur.upper); U.uLower.value.copy(cur.lower); U.uHor.value.copy(cur.hor);
    U.uGlow.value.copy(cur.glow); U.uSun.value.copy(cur.sun); U.uCloud.value.copy(cur.cloud); U.uStitch.value.copy(cur.stitch);
    U.uLight.value.copy(cur.light).multiplyScalar(cur.lightI); U.uAmbSky.value.copy(cur.ambSky).multiplyScalar(cur.ambI); U.uAmbGnd.value.copy(cur.ambGnd).multiplyScalar(cur.ambI);
    U.uFogD.value = cur.fogD; U.uSnow.value = cur.snow; U.uNight.value = cur.night; U.uGlowI.value = cur.glowI; U.uShadow.value = cur.shadow; U.uSat.value = cur.sat; U.uLint.value = cur.lint;
    const ce = Math.cos(cur.el);
    U.uSunDir.value.set(SUN_AZ.x * ce, Math.sin(cur.el), SUN_AZ.y * ce);
    U.uLightDir.value.set(SUN_AZ.x * 0.75, 0.62, SUN_AZ.y * 0.75).normalize(); // lit from higher than the disc so cloth keeps its form
    sunLight.position.copy(U.uLightDir.value).multiplyScalar(100);
    sunLight.color.copy(cur.light); sunLight.intensity = cur.dir;
    hemi.color.copy(cur.ambSky).lerp(WHITE, 0.62); hemi.groundColor.copy(cur.ambGnd).lerp(WHITE, 0.35);
    fill.color.copy(cur.cloud).lerp(WHITE, 0.6); fill.intensity = cur.dir * 0.55; hemi.intensity = cur.hemi;
    scene.fog.color.copy(cur.hor);
    const on = cur.snow > 0.01;
    for (const o of snowOnly) o.visible = on;
    motes.visible = cur.lint > 0.01;
    pineMat.uniforms.uGrow.value = Math.max(0.001, cur.snow * (1.15 - 0.15 * cur.snow));
  }

  // ---- sky
  const sky = new THREE.Mesh(own(new THREE.SphereGeometry(10, 24, 16)), own(new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false })));
  sky.renderOrder = -1000; sky.frustumCulled = false; root.add(sky);

  // ---- props
  const propU = { ...U, uGrow: { value: 1 }, uTape: { value: own(tapeTexture()) } };
  const propMat = own(new THREE.ShaderMaterial({ uniforms: propU, vertexShader: PROP_VS, fragmentShader: PROP_FS, side: THREE.DoubleSide }));
  const pineMat = own(new THREE.ShaderMaterial({ uniforms: { ...propU, uGrow: { value: 0 } }, vertexShader: PROP_VS, fragmentShader: PROP_FS, side: THREE.DoubleSide }));
  const shadows = []; // [x, z, radius, height]
  const tmpC = new THREE.Color();
  function instanced(geo, list, material = propMat) {
    const m = new THREE.InstancedMesh(own(geo), material, list.length);
    list.forEach((it, i) => { m.setMatrixAt(i, it.m); if (it.c) m.setColorAt(i, tmpC.set(it.c)); });
    m.computeBoundingSphere(); own(m); root.add(m); return m;
  }

  // spool towers: a skyline to the east, singles elsewhere
  const spoolList = [], towers = [];
  const spool = (x, z, r, tall, c, tilt = 0, base = null) => {
    const y = base ?? heightAt(x, z) - 3;
    spoolList.push({ m: mat(x, y, z, tilt, rng() * 6, 0, r, r * tall, r), c });
    if (base === null) shadows.push([x, z, r, r * tall * 2.8]);
    towers.push({ x, z, y, r, h: r * tall * 2.8 }); return y + r * tall * 2.8;
  };
  spool(206, 74, 27, 1.25, '#2f8f94');
  spool(262, 22, 25, 1.0, '#d9a441');
  spool(238, 128, 20, 0.95, '#e9d9bd');
  let top = spool(-128, -196, 22, 1.0, '#8c4668'); spool(-128, -196, 16, 0.95, '#6f9a86', 0, top);
  spool(-92, -232, 15, 0.9, '#cf9a3f');
  spool(-262, 172, 26, 1.2, '#3b5c8f');
  spool(120, -290, 24, 1.1, '#5f8f7a');
  spool(-20, 330, 30, 1.2, '#a2566f');
  spool(365, -190, 34, 1.3, '#c98a94');
  spool(-390, -60, 34, 1.25, '#2d6f74');
  const spools = instanced(spoolGeometry(), spoolList);

  // giant buttons, standing or sunk
  const btn = [];
  const button = (x, z, r, sink, lean, ry, c) => { btn.push({ m: mat(x, heightAt(x, z) + r * sink, z, lean, ry, 0, r), c }); shadows.push([x, z, r * (0.5 + Math.abs(lean) * 0.3), r * (1 + sink) * Math.max(0.15, 1 - Math.abs(lean) / 1.6)]); };
  button(58, 240, 50, 0.42, -0.16, Math.PI + 0.25, '#e8b04a');
  button(-4, 262, 27, 0.35, -0.3, Math.PI - 0.3, '#4c8f90');
  button(-190, -92, 24, 0.3, -0.35, 1.2, '#efdcc0');
  button(140, -178, 26, 0.35, -0.3, -0.6, '#c06f86');
  button(-60, 118, 11, 0.02, -1.45, 0.6, '#3b5c8f');
  button(96, 62, 9, 0.02, -1.5, 0.2, '#efdcc0');
  button(52, -104, 12, 0.02, -1.4, 2, '#7c4a68');
  button(-104, 22, 10, 0.03, -1.42, 4, '#d29a3e');
  button(-330, 60, 40, 0.4, -0.2, 1.5, '#b9667b');
  button(320, 250, 44, 0.4, -0.2, -2.3, '#5f9a93');
  button(-240, 330, 46, 0.38, -0.2, 2.5, '#e3cfa4');
  button(20, -380, 44, 0.45, -0.18, 0, '#4a7fa0');
  const buttons = instanced(buttonGeometry(), btn);

  // one merged mesh for the unique landmarks
  const bag = new Bag();
  const cy = cushion(bag, -224, 24, 62, '#94506f', '#4f7f62'); shadows.push([-224, 24, 60, 50]);
  cushion(bag, 268, -78, 34, '#d6a046', '#4c8f90'); shadows.push([268, -78, 33, 28]);
  cushion(bag, -104, 300, 40, '#5b8f8c', '#e3cfa4'); shadows.push([-104, 300, 39, 32]);
  scissors(bag, -36, -300, 165, 0.12); shadows.push([-36, -300, 16, 110]);
  yarnBall(bag, -158, 196, 34, '#e0b356', rng, 26); shadows.push([-158, 196, 33, 52]);
  yarnBall(bag, 168, -236, 20, '#4f8f94', rng, 11); shadows.push([168, -236, 19, 32]);
  const tx = 150, tz = 196, ty = heightAt(tx, tz) - 2;
  bag.add(lathe([[1.06, 0], [1.1, 0.05], [1.04, 0.1], [0.98, 0.14], [0.94, 0.5], [0.88, 1.0], [0.8, 1.35], [0.66, 1.56], [0.4, 1.68], [0, 1.72]], 36), '#dfae52', K.DIMPLE, 0, mat(tx, ty, tz, 0, 0, 0.05, 26));
  shadows.push([tx, tz, 26, 42]);
  tapeMeasure(bag);
  const landmarks = new THREE.Mesh(own(bag.build()), propMat); root.add(landmarks);

  // pins: a crown on each cushion, and scattered over the hills like lollipop trees
  const pinCols = ['#fff3df', '#2f8f94', '#e0ad45', '#d58aa0', '#4a6fa8', '#8aa06a'], pinsL = [];
  const pinAt = (x, y, z, l, rx, ry) => pinsL.push({ m: mat(x, y, z, rx, ry, 0, l), c: pinCols[Math.floor(rng() * pinCols.length)] });
  for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 12 + 34 * Math.sqrt(i / 17); pinAt(-224 + Math.sin(a) * r, cy + 62 * 0.68 * Math.sqrt(1 - (r / 64) ** 2) - 9, 24 + Math.cos(a) * r, 40 + rng() * 26, 0.12 + r * 0.011, a); }
  for (let i = 0; i < 6; i++) { const a = i * 2.4 + 1; pinAt(268 + Math.sin(a) * 14, heightAt(268, -78) + 24, -78 + Math.cos(a) * 14, 28 + rng() * 14, 0.3, a); }
  for (let i = 0, guard = 0; i < 62 && guard < 900; guard++) {
    const a = rng() * TAU, r = 100 + 330 * Math.pow(rng(), 0.8), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (shadows.some(s => Math.hypot(s[0] - x, s[1] - z) < s[2] + 7)) continue;
    const l = 14 + rng() * 20; pinAt(x, heightAt(x, z) - 2, z, l, (rng() - 0.5) * 0.35, rng() * 6); shadows.push([x, z, 1.1, l]); i++;
  }
  const pins = instanced(pinGeometry(), pinsL);

  // felt pines (snow only)
  const pineL = [];
  for (let i = 0, guard = 0; i < 74 && guard < 1500; guard++) {
    const a = rng() * TAU, r = 96 + 300 * Math.pow(rng(), 0.85), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (shadows.some(s => s[2] > 2 && Math.hypot(s[0] - x, s[1] - z) < s[2] + 12)) continue;
    const n = 1 + Math.floor(rng() * 3);
    for (let j = 0; j < n && i < 74; j++, i++) { const X = x + (rng() - 0.5) * 26, Z = z + (rng() - 0.5) * 26; if (Math.hypot(X, Z) > 92) pineL.push({ m: mat(X, heightAt(X, Z) - 1, Z, 0, rng() * 6, 0, 17 + rng() * 17) }); }
  }
  const pines = instanced(pineGeometry(), pineL, pineMat);

  // string lights: spirals round the near spools, swags between their tops
  const wire = new Bag(), bulbs = [];
  const strand = (pts, every) => {
    const c = new THREE.CatmullRomCurve3(pts), L = c.getLength(), n = Math.max(2, Math.round(L / every));
    wire.add(new THREE.TubeGeometry(c, Math.min(120, pts.length * 3), 0.28, 3), '#1f4d40');
    for (let i = 0; i <= n; i++) bulbs.push(c.getPointAt(i / n));
  };
  for (const i of [0, 1, 2, 3, 6, 7]) {
    const t = towers[i], pts = [], turns = 2.6;
    for (let k = 0; k <= 30; k++) { const f = k / 30, a = f * TAU * turns, r = t.r * 0.9; pts.push(new THREE.Vector3(t.x + Math.cos(a) * r, t.y + t.h * (0.16 + 0.68 * f), t.z + Math.sin(a) * r)); }
    strand(pts, 13);
  }
  const swag = (a, b, sag) => {
    const pts = [], f = (t, o) => new THREE.Vector3(t.x + (o.x - t.x) / Math.hypot(o.x - t.x, o.z - t.z) * t.r, t.y + t.h, t.z + (o.z - t.z) / Math.hypot(o.x - t.x, o.z - t.z) * t.r);
    const A = f(a, b), B = f(b, a);
    for (let k = 0; k <= 8; k++) { const t = k / 8, p = A.clone().lerp(B, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
    strand(pts, 6);
  };
  swag(towers[0], towers[1], 9); swag(towers[0], towers[2], 10); swag(towers[1], towers[2], 14); swag(towers[3], towers[5], 8);
  const wires = new THREE.Mesh(own(wire.build()), propMat); root.add(wires);
  const bulbCols = ['#ffd27a', '#fff0c8', '#8fd8c8', '#ffb3c4', '#ffdf9a'].map(c => new THREE.Color(c));
  const cArr = new Float32Array(bulbs.length * 3), pArr = new Float32Array(bulbs.length);
  bulbs.forEach((_, i) => { bulbCols[i % 5].toArray(cArr, i * 3); pArr[i] = rng(); });
  const aC = new THREE.InstancedBufferAttribute(cArr, 3), aPh = new THREE.InstancedBufferAttribute(pArr, 1);
  const bulbMesh = (geo, extra) => {
    geo.setAttribute('aC', aC); geo.setAttribute('aPh', aPh);
    return instanced(geo, bulbs.map(b => ({ m: mat(b.x, b.y - 0.9, b.z, 0, 0, 0, 1.15) })), own(new THREE.ShaderMaterial({ uniforms: U, vertexShader: BULB_VS, fragmentShader: BULB_FS, ...extra })));
  };
  const bulbM = bulbMesh(new THREE.IcosahedronGeometry(1, 0));
  const halos = bulbMesh(new THREE.PlaneGeometry(1, 1), { defines: { HALO: 1 }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

  // ---- clouds
  const cloudA = [], cloudB = [];
  const cloud = (az, r, y, s, B) => {
    const a = az * Math.PI / 180, x = Math.sin(a) * r, z = -Math.cos(a) * r; // azimuth 0 = -Z, clockwise
    (B ? cloudB : cloudA).push({ m: mat(x, y, z, Math.atan2(y, r) * 0.8, Math.PI - a + Math.PI + (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.08, s * (rng() < 0.5 ? -1 : 1), s, s), c: '#ffffff' });
  };
  [[-38, 330, 92, 50, 0], [8, 420, 128, 58, 1], [62, 300, 104, 44, 0], [100, 380, 70, 52, 1], [140, 320, 112, 50, 0], [178, 400, 86, 60, 1], [215, 310, 118, 46, 0], [252, 360, 74, 54, 1], [292, 300, 122, 46, 0],
    [-12, 250, 168, 34, 1], [80, 210, 190, 34, 0], [165, 220, 185, 36, 1], [250, 210, 180, 32, 0], [-70, 480, 60, 48, 1], [44, 500, 62, 36, 1], [120, 500, 40, 48, 0], [200, 520, 48, 52, 0], [322, 430, 44, 40, 0]].forEach(c => cloud(...c));
  const cA = instanced(cloudGeometry([[-0.62, -0.08, 0.36], [-0.2, 0.18, 0.46], [0.34, 0.08, 0.42], [0.74, -0.1, 0.3]]), cloudA);
  const cB = instanced(cloudGeometry([[-0.8, -0.12, 0.26], [-0.42, 0.06, 0.38], [0.06, 0.26, 0.44], [0.48, 0.02, 0.36], [0.86, -0.14, 0.24]]), cloudB);

  // ---- ground, with prop shadows baked once into a small texture
  const SZ = 512, sc = canvas(SZ, SZ), g2 = sc.getContext('2d');
  g2.fillStyle = '#000'; g2.fillRect(0, 0, SZ, SZ);
  const px = SZ / SHADOW_SPAN;
  for (const [x, z, r, h] of shadows) {
    const L = Math.min(h * 1.15, 120);
    g2.save(); g2.translate((x + SHADOW_SPAN / 2) * px, (z + SHADOW_SPAN / 2) * px); g2.scale(px, px);
    let gr = g2.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.35 + 2); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, r * 1.35 + 2, 0, TAU); g2.fill();
    g2.rotate(Math.atan2(-SUN_AZ.y, -SUN_AZ.x));
    gr = g2.createLinearGradient(0, 0, L + r, 0); gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(0.6, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = gr; g2.beginPath(); g2.moveTo(0, -r * 0.95); g2.lineTo(L, -r * 0.8); g2.quadraticCurveTo(L + r, 0, L, r * 0.8); g2.lineTo(0, r * 0.95); g2.fill();
    g2.restore();
  }
  const shadeTex = own(new THREE.CanvasTexture(sc)); shadeTex.flipY = false;
  const ground = new THREE.Mesh(own(groundGeometry()), own(new THREE.ShaderMaterial({ uniforms: { ...U, uShade: { value: shadeTex } }, vertexShader: GROUND_VS, fragmentShader: GROUND_FS, side: THREE.DoubleSide })));
  root.add(ground);

  // ---- lint and snowflakes, wrapped round the camera in the vertex shader
  const floaters = (count, box, defines, extra) => {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), a = new Float32Array(count * 4);
    g.setIndex(q.index); g.setAttribute('position', q.attributes.position);
    for (let i = 0; i < a.length; i++) a[i] = rng();
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
    const m = new THREE.Mesh(own(g), own(new THREE.ShaderMaterial({ uniforms: { ...U, uBox: { value: box }, ...extra }, vertexShader: FLOAT_VS, fragmentShader: FLOAT_FS, defines, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    m.frustumCulled = false; m.renderOrder = 5; root.add(m); return m;
  };
  const motes = floaters(560, 46, {}, {});
  const flakes = floaters(900, 96, { FLAKE: 1 }, { uFlake: { value: own(flakeTexture()) } });
  const snowOnly = [pines, wires, bulbM, halos, flakes];

  for (const o of root.children) if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); }
  applyMood(1);
  scene.add(root);

  // ---- API
  const lastCam = new THREE.Vector3(), v = new THREE.Vector3(); let hasCam = false;
  return {
    object: root,
    /** dt seconds, t seconds, camera with an up-to-date position */
    update(dt, t, camera) {
      started = true;
      U.uTime.value = t;
      if (!settled) applyMood(1 - Math.exp(-dt * 1.7));
      if (camera && dt > 0) {
        if (hasCam) {
          v.copy(camera.position).sub(lastCam).divideScalar(dt);
          if (v.lengthSq() > 6400) v.set(0, 0, 0); // a cut, not a flight
          U.uVel.value.lerp(v, 1 - Math.exp(-dt * 6));
        }
        lastCam.copy(camera.position); hasCam = true;
      }
    },
    /** 'day' | 'dusk' | 'night' | 'snow'. Cross-fades over about two seconds; instant before the first update or with instant=true. */
    setMood(mood, instant = false) {
      target = targets[mood] || targets.day; settled = false;
      if (!started || instant) applyMood(1);
    },
    dispose() {
      scene.remove(root); scene.fog = oldFog; scene.background = oldBg;
      for (const x of trash) x.dispose();
      trash.length = 0;
    },
  };
}
