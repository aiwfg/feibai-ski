// 雪道设施：旗门、标杆、护网、岩石、终点拱门。
import * as THREE from 'three';
import { mat } from './env.js';
import { hash2, rng } from '../core/mathx.js';
import { NET_H } from '../core/course.js';

// 小工具：拼一个带颜色编号的静态网格
class Mesher {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; }
  tube(x, y0, z, y1, r0, r1, col, k = 7, tx = 0, tz = 0) { const o = this.P.length / 3; for (const [y, r, q] of [[y0, r0, 0], [y1, r1, 1]]) for (let i = 0; i <= k; i++) { const a = (i / k) * 6.2832; this.P.push(x + Math.cos(a) * r + tx * q, y, z + Math.sin(a) * r + tz * q); this.N.push(Math.cos(a), 0, Math.sin(a)); this.C.push(col, q, i / k); } for (let i = 0; i < k; i++) this.I.push(o + i, o + i + k + 1, o + i + 1, o + i + 1, o + i + k + 1, o + i + k + 2); }
  quad(a, b, c, d, n, col, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { const o = this.P.length / 3; this.P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) this.N.push(...n); for (let i = 0; i < 4; i++) this.C.push(col, uv[i * 2], uv[i * 2 + 1]); this.I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  geo(g = new THREE.InstancedBufferGeometry()) { g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.N), 3)); g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(this.C), 3)); g.setIndex(this.I); return g; }
}
const LIT = /* glsl */`
vec3 lit(vec3 alb, vec3 N, vec3 P, float rough, float trans){ vec3 V=normalize(cameraPosition-P); float nl=dot(N,uSun), sh=sunShadow(P,N*.5); vec3 ld; vec3 lamp=lampLight(P,N,.25,ld); vec3 amb=mix(uGndC,uSkyC,N.y*.5+.5); float d=max(0.,nl)+trans*max(0.,-nl);
  vec3 H=normalize(V+uSun); float s=pow(max(dot(N,H),0.),mix(120.,10.,rough))*(1.-rough)*.5; return alb*(uSunC*d*sh+amb+lamp)+uSunC*s*sh*step(0.,nl); }`;

const GATE_VS = /* glsl */`
attribute vec3 aC; attribute vec4 iP; attribute vec4 iQ; uniform float uTime; varying vec3 vP,vN,vC; varying float vCol;
void main(){ vec3 p=position; vec3 n=normal; p.x*=iQ.x; n.x*=iQ.x; float h=p.y; // iQ: 左右、颜色、弯折、相位
  if(aC.x>1.5&&aC.x<3.5){ float w=sin(uTime*7.+aC.y*5.+iQ.w*9.)*.035*sin(aC.y*3.1416)+sin(uTime*12.+aC.z*4.+iQ.w)*.012; p.z+=w; n=normalize(n+vec3(-cos(uTime*7.+aC.y*5.+iQ.w*9.)*.22*iQ.x,0.,0.)); }
  float b=iQ.z; float c=cos(b*1.25), s=sin(b*1.25); p.yz=mat2(c,s,-s,c)*p.yz*1.; vP=iP.xyz+vec3(p.x*cos(iP.w)-p.z*sin(iP.w),p.y,p.x*sin(iP.w)+p.z*cos(iP.w)); vN=vec3(n.x*cos(iP.w)-n.z*sin(iP.w),n.y,n.x*sin(iP.w)+n.z*cos(iP.w)); vC=aC; vCol=iQ.y; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const GATE_FS = /* glsl */`
varying vec3 vP,vN,vC; varying float vCol; ${LIT}
void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 red=vec3(.66,.030,.030), blue=vec3(.020,.115,.50); vec3 k=vCol<.5?red:blue; vec3 c; float tr=0.; 
  if(vC.x<.5) c=mix(k,vec3(.82),step(.86,vC.y)); // 旗门杆
  else if(vC.x<1.5) c=vec3(.03);
  else if(vC.x<2.5){ float b=smoothstep(.0,.012,abs(vC.z-.5)-.15); c=mix(vec3(.80,.81,.82),k,b); c*=1.-.35*smoothstep(.03,.0,min(min(vC.y,1.-vC.y),min(vC.z,1.-vC.z))); tr=.55; }
  else c=k; gl_FragColor=vec4(haze(lit(c,N,vP,.55,tr),vP),1.); }`;
const POLE_FS = /* glsl */`
varying vec3 vP,vN,vC; varying float vCol; ${LIT}
void main(){ vec3 c=mix(vec3(.035),vec3(.80,.145,.02),step(.62,vC.y)); c=mix(c,vec3(.75),step(.50,vC.y)*step(vC.y,.62)); gl_FragColor=vec4(haze(lit(c,normalize(vN),vP,.5,0.),vP),1.); }`;
const NET_VS = `attribute vec3 aC; attribute vec2 aO; varying vec3 vP,vN,vC; uniform float uTime; uniform vec4 uHit[3]; void main(){ vec3 p=position; float h=aC.x>.5?aC.y*1.1:aC.z; p.xz+=aO*sin(p.x*.7+p.z*.9+uTime*1.8)*.05*h*step(aC.x,.5);
  // uHit：碰撞点的水平位置、弯多深、弯多宽。往网外鼓，腰部最深，网脚不动
  float b=0.; for(int i=0;i<3;i++){ vec2 q=p.xz-uHit[i].xy; b+=uHit[i].z*exp(-dot(q,q)/(uHit[i].w*uHit[i].w)); } float w=smoothstep(0.,.42,h)*(1.-.38*smoothstep(.55,1.05,h)); if(aC.x>.5) w=h*.55; p.xz+=aO*b*w; p.y-=abs(b)*w*.10; vP=p; vN=normal; vC=aC; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const NET_FS = /* glsl */`
varying vec3 vP,vN,vC; ${LIT}
float grid(vec2 p, float w){ vec2 f=fwidth(p), g=abs(fract(p-.5)-.5); vec2 l=clamp((w-g)/max(f,vec2(1e-4))+.5,0.,1.); vec2 av=min(vec2(1.),vec2(2.*w)); l=mix(l,av,smoothstep(.35,.9,f)); return max(l.x,l.y); }
void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; float a; vec3 c=vec3(.86,.16,.018);
  if(vC.x<.5){ vec2 p=vec2(vC.y,vC.z*1.45)/.085; float e=smoothstep(.02,.0,min(vC.z,1.-vC.z)); a=max(grid(p,.09),e*.95); a*=.95; } else { a=1.; c=mix(vec3(.75,.12,.015),vec3(.05),step(.93,vC.z)); }
  a*=smoothstep(1.1,3.6,distance(cameraPosition,vP)); // 镜头贴近时淡掉，不挡视线
  if(a<.02) discard; gl_FragColor=vec4(haze(lit(c,N,vP,.7,.5),vP),a); }`;
const ROCK_VS = /* glsl */`attribute vec4 aN; attribute vec2 aUv; attribute vec4 iP, iQ; varying vec3 vP,vN,vL; varying vec2 vUv; varying float vS; void main(){ float c=cos(iQ.x), s=sin(iQ.x); vec3 p=position*vec3(1.,iQ.y,1.), n=normalize(aN.xyz/vec3(1.,iQ.y,1.)); vP=iP.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)*iP.w; vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vUv=aUv; vL=p*iP.w+iQ.w*3.; vS=p.y; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const ROCK_FS = /* glsl */`
varying vec3 vP,vN,vL; varying vec2 vUv; varying float vS; uniform sampler2D uCol; ${LIT}
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP); vec3 c=texture(uCol,vUv).rgb; c=mix(c,vec3(dot(c,vec3(.35,.5,.15))),.72)*vec3(.80,.83,.90); vec4 n=texture(uNoise,vL.xz*.33+vL.y*.21), n2=texture(uNoise,vL.xz*1.3+vL.y);
  float s=smoothstep(.42,.60,N.y+(n.g-.5)*.55+(n2.b-.5)*.22); s=max(s,smoothstep(.22,.06,vS+(n.r-.5)*.2)); vec3 Ns=normalize(N+vec3(n2.r-.5,.6,n2.g-.5)*.5); float ao=mix(.55,1.,smoothstep(0.,.35,vS));
  float sh=sunShadow(vP,N); vec3 r=lit(c,N,vP,.75,0.)*ao, w=shadeSnow(vec3(.90,.92,.95),Ns,V,vP,sh,mix(ao,1.,.5)); gl_FragColor=vec4(haze(mix(r,w,s),vP),1.); }`;

const inst = (g, n) => { for (const k of ['iP', 'iQ']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; return g; };

export class Props {
  constructor(env, A) {
    this.env = env; this.group = new THREE.Group(); this.casters = new THREE.Group(); this.tmp = [];
    const two = (o) => [false, true].map((n) => mat(env, { ...o, defines: n ? { NIGHT: 1 } : {} }));
    // 旗门一侧：两根杆夹一面旗
    const g = new Mesher(); g.tube(0, -0.5, 0, 1.85, 0.0165, 0.015, 0); g.tube(0.62, -0.5, 0, 1.62, 0.0165, 0.015, 0); g.quad([0.02, 0.98, 0], [0.60, 0.98, 0], [0.60, 1.52, 0], [0.02, 1.52, 0], [0, 0, 1], 2); { const n = 8, o = new Mesher(); o.P = g.P.slice(0, -12); o.N = g.N.slice(0, -12); o.C = g.C.slice(0, -12); o.I = g.I.slice(0, -6); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, X = (q) => 0.02 + 0.58 * q; o.quad([X(a), 0.98, 0], [X(b), 0.98, 0], [X(b), 1.52, 0], [X(a), 1.52, 0], [0, 0, 1], 2, [a, 0, b, 0, b, 1, a, 1]); } this.gate = inst(o.geo(), 160); }
    const p = new Mesher(); p.tube(0, -0.4, 0, 1.75, 0.019, 0.017, 0, 6); this.pole = inst(p.geo(), 900);
    const G = two({ vertexShader: GATE_VS, fragmentShader: GATE_FS, side: THREE.DoubleSide }), P = two({ vertexShader: GATE_VS, fragmentShader: POLE_FS });
    this.castM = new THREE.ShaderMaterial({ uniforms: { ...env.u }, vertexShader: 'precision highp float;\n' + GATE_VS, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', colorWrite: false, side: THREE.DoubleSide });
    this.mGate = new THREE.Mesh(this.gate, G[0]); this.mPole = new THREE.Mesh(this.pole, P[0]);
    this.hits = [0, 1, 2].map(() => new THREE.Vector4(1e6, 1e6, 0, 1.6)); this.wob = [0, 0, 0].map(() => ({ a: 0, t: 9 })); this.netM = two({ vertexShader: NET_VS, fragmentShader: NET_FS, uniforms: { uHit: { value: this.hits } }, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    // 岩石
    const J = A.rockJ, b = A.rockB, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); let o = 0; this.rocks = [];
    J.forEach((r, k) => { const q = new Int16Array(buf.slice(o, o + r.nv * 6)); o += r.nv * 6; const N = new Int8Array(buf.slice(o, o + r.nv * 4)); o += r.nv * 4; const U = new Uint16Array(buf.slice(o, o + r.nv * 4)); o += r.nv * 4; const T = new Uint16Array(buf.slice(o, o + r.nt * 6)); o += r.nt * 6 + (r.nt % 2 ? 2 : 0); const ps = new Float32Array(q.length), uv = new Float32Array(U.length); for (let i = 0; i < q.length; i++) ps[i] = (q[i] / 32767) * 2.5; for (let i = 0; i < U.length; i += 2) { uv[i] = (U[i] / 65535 + k) / 2; uv[i + 1] = 1 - U[i + 1] / 65535; }
      const h = new THREE.InstancedBufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(ps, 3)); h.setAttribute('aN', new THREE.BufferAttribute(N, 4)); h.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); h.setIndex(new THREE.BufferAttribute(T, 1)); this.rocks.push(inst(h, 400)); });
    const RM = two({ vertexShader: ROCK_VS, fragmentShader: ROCK_FS, uniforms: { uCol: { value: A.tex.rock } } }); this.rCast = new THREE.ShaderMaterial({ vertexShader: 'precision highp float;\n' + ROCK_VS, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', colorWrite: false, side: THREE.DoubleSide });
    this.mRock = this.rocks.map((h) => new THREE.Mesh(h, RM[0])); this.sets = [[this.mGate, G], [this.mPole, P], ...this.mRock.map((m) => [m, RM])];
    for (const m of [this.mGate, this.mPole, ...this.mRock]) { m.frustumCulled = false; m.renderOrder = 3; this.group.add(m); const c = new THREE.Mesh(m.geometry, this.mRock.includes(m) ? this.rCast : this.castM); c.frustumCulled = false; this.casters.add(c); }
  }
  setCourse(c, night) {
    this.c = c; this.bend = new Map(); for (const [m, q] of this.sets) m.material = q[night ? 1 : 0]; this.night = night; for (const m of this.tmp) { this.group.remove(m); m.geometry.dispose(); } this.tmp = []; this.netTo = -30; this.at = -1e9; this.nets(Math.min(c.length + 60, c.endless ? 700 : 1e9)); this.fill(0);
  }
  // 每次只放人附近几百米的实例
  fill(d) {
    const c = this.c, lo = d - 90, hi = d + 520; this.at = d; let n = 0; const P = this.gate.attributes.iP.array, Q = this.gate.attributes.iQ.array; this.slot = new Map();
    for (const g of c.gates) { if (g.d < lo || g.d > hi || n > 156) continue; for (const s of [-1, 1]) { const x = g.x + (s * g.w) / 2; this.slot.set(g.i * 2 + (s > 0 ? 1 : 0), n); P.set([x, c.height(x, g.d), -g.d, 0], n * 4); Q.set([s, g.i % 2, 0, hash2(g.i, s, 7)], n * 4); n++; } } this.gate.instanceCount = n;
    n = 0; const p = this.pole.attributes.iP.array, q = this.pole.attributes.iQ.array; for (let k = Math.ceil(Math.max(-30, lo) / 13); k * 13 < Math.min(hi, c.length + 40); k++) for (const s of [-1, 1]) { if (n >= 900) break; const dd = k * 13 + (s > 0 ? 6 : 0), x = c.cx(dd) + s * (c.halfW(dd) + 0.75); p.set([x, c.height(x, dd), -dd, (hash2(k, s, 3) - 0.5) * 0.3], n * 4); q.set([1, 0, (hash2(k, s, 5) - 0.5) * 0.10, 0], n * 4); n++; } this.pole.instanceCount = n;
    const m = [0, 0]; for (let b = Math.floor(lo / 10); b < hi / 10; b++) for (const o of c.buckets.get(b) || []) { if (o.type !== 'rock') continue; const k = o.v % 2; if (m[k] >= 400) continue; const g = this.rocks[k]; g.attributes.iP.array.set([o.x, o.y - o.s * 0.16, -o.d, o.s * 1.08], m[k] * 4); g.attributes.iQ.array.set([(o.v % 63) / 10, 0.95 + ((o.v * 0.37) % 0.35), 0, (o.v % 17) / 17], m[k] * 4); m[k]++; } this.rocks.forEach((g, k) => { g.instanceCount = m[k]; });
    for (const g of [this.gate, this.pole, ...this.rocks]) g.attributes.iP.needsUpdate = g.attributes.iQ.needsUpdate = true;
  }
  // 弯道外侧的橙色护网
  nets(dMax) {
    const c = this.c; for (; this.netTo < dMax; this.netTo += 120) {
      const M = new Mesher(), d0 = this.netTo, O = []; // O：每个顶点朝网外的水平方向
      for (let i = Math.floor(d0 / 2); i * 2 < d0 + 120; i++) {
        const d = i * 2, s = c.netSide(d + 1); if (!s) continue; const n0 = c.netSide(d - 1) !== s, l2 = Math.hypot(c.netX(d + 2, s) - c.netX(d, s), 2), n = [(-2 / l2) * s, 0, (-(c.netX(d + 2, s) - c.netX(d, s)) / l2) * s], G = 4, H = 5, o = M.P.length / 3;
        for (let a = 0; a <= G; a++) { const q = d + (a / G) * 2, x = c.netX(q, s), y = c.height(x, q) - 0.05; for (let h = 0; h <= H; h++) { M.P.push(x, y + (NET_H * h) / H, -q); M.N.push(...n); O.push(-n[0], -n[2]); M.C.push(0, q, h / H); if (a && h) { const k = o + a * (H + 1) + h; M.I.push(k - H - 2, k - 1, k, k - H - 2, k, k - H - 1); } } }
        for (const q of n0 ? [d, d + 2] : (i % 2 ? [] : [d + 2])) { const x = c.netX(q, s), y = c.height(x, q); M.tube(x, y - 0.4, -q, y + 1.75, 0.024, 0.022, 1, 6); while (O.length < (M.P.length / 3) * 2) O.push(-n[0], -n[2]); }
      }
      if (!M.P.length) continue; const m = new THREE.Mesh(M.geo(new THREE.BufferGeometry()), this.netM[this.night ? 1 : 0]); m.geometry.setAttribute('aO', new THREE.BufferAttribute(new Float32Array(O), 2)); m.geometry.computeBoundingSphere(); m.renderOrder = 40; m.d = d0; this.group.add(m); this.tmp.push(m);
      if (c.endless) for (let i = this.tmp.length - 1; i >= 0; i--) if (this.tmp[i].d < d0 - 1100) { this.group.remove(this.tmp[i]); this.tmp[i].geometry.dispose(); this.tmp.splice(i, 1); }
    }
  }
  // 每帧：人压着网时跟着人弯，离开后晃几下停住
  nets3(s, dt) {
    const H = this.hits, W = this.wob; if (s.net > 0.02) { if (!this.on) { this.on = true; H.unshift(H.pop()); W.unshift(W.pop()); } H[0].set(s.x, -s.d, s.net, 1.35); W[0].a = Math.max(s.net, 0.25); W[0].t = 0; } else this.on = false;
    for (let i = 0; i < 3; i++) if (i || !this.on) { const w = W[i]; w.t += dt; H[i].z = w.t > 1.6 ? 0 : w.a * Math.exp(-w.t * 3.4) * Math.cos(w.t * 17); }
  }
  hit(gate, side) { this.bend.set(gate.i * 2 + (side > 0 ? 1 : 0), 1); }
  update(d, dt) {
    if (Math.abs(d - this.at) > 60) this.fill(d); if (this.c.endless) this.nets(d + 620);
    if (this.bend.size) { const Q = this.gate.attributes.iQ; for (const [k, v] of this.bend) { const n = v - dt * 0.9, i = this.slot.get(k); if (i !== undefined) Q.array[i * 4 + 2] = n > 0 ? -Math.exp(-(1 - n) * 5) * Math.cos((1 - n) * 26) * 1.1 : 0; if (n <= 0) this.bend.delete(k); else this.bend.set(k, n); } Q.needsUpdate = true; }
  }
}
export { rng };
