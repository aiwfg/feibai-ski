// 雪场设施：木屋、压雪车、缆车、灯杆、拱门、指示牌、雪坎标线、上一次的线、空气里的冰晶。
import * as THREE from 'three';
import { mat } from './env.js';
import { hash2 } from '../core/mathx.js';

const VS = /* glsl */`attribute vec4 aN; attribute vec4 iP; attribute vec4 iQ; varying vec3 vP,vN,vL; varying float vM; void main(){ float c=cos(iP.w), s=sin(iP.w); vec3 p=position*iQ.xyz, n=normalize(aN.xyz/127./iQ.xyz); vP=iP.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vL=position; vM=aN.w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const FS = /* glsl */`
varying vec3 vP,vN,vL; varying float vM; uniform float uGlow;
void main(){ int m=int(vM+.5); vec3 N=normalize(vN), V=normalize(cameraPosition-vP); vec4 n=texture(uNoise,vL.xz*.23+vL.y*.31), n2=texture(uNoise,vec2(vL.x*.3+vL.z*.3,vL.y*2.3)); vec3 c=vec3(.5); float rough=.7; vec3 em=vec3(0.);
  if(m==2) c=mix(vec3(.17,.085,.038),vec3(.075,.036,.018),n2.r)*(.7+.6*n.b); else if(m==3) c=vec3(.050,.026,.014)*(.7+.7*n2.g); else if(m==4){ c=vec3(.02,.03,.04); rough=.08; } else if(m==5){ c=vec3(.52,.035,.025); rough=.35; } else if(m==6){ c=vec3(.03); rough=.6; } else if(m==7){ c=vec3(.33,.345,.36); rough=.45; } else if(m==8){ c=vec3(.80,.17,.015); rough=.5; }
  else if(m==9){ c=vec3(.8); em=vec3(.96,.98,1.)*mix(0.,16.,uGlow); } else if(m==10) c=vec3(.75); else if(m==11){ c=vec3(.02,.09,.33); float a=abs(vL.y-1.95), b=vL.x; if(a<.035&&b>-.32&&b<.18) c=vec3(.8); if(abs(a-(.30-b)*.8)<.035&&b>.08&&b<.30) c=vec3(.8); } else if(m==12){ c=vec3(.25,.15,.06); em=vec3(1.,.55,.20)*uGlow*1.1; rough=.2; } else if(m==13) c=vec3(.022);
  float sh=sunShadow(vP,N*.6), nl=dot(N,uSun); vec3 col; vec3 w=vec3(.90,.92,.95);
  float sn=m==1?1.:(m==9||m==12||m==4)?0.:smoothstep(.62,.84,N.y+(n.g-.5)*.5)*.92; 
  vec3 ld; vec3 lamp=lampLight(vP,N,.15,ld); vec3 amb=mix(uGndC,uSkyC,N.y*.5+.5)*(1.+dot(N,uDirA)); vec3 H=normalize(V+uSun); float sp=pow(max(dot(N,H),0.),mix(140.,10.,rough))*(1.-rough)*.6*step(0.,nl);
  vec3 a=c*(uSunC*max(0.,nl)*sh+amb+lamp)+uSunC*sp*sh; if(rough<.3) a+=skyAt(reflect(-V,N))*.25; vec3 Ns=normalize(N+vec3(n.r-.5,0.,n.b-.5)*.5); vec3 b=shadeSnow(w,Ns,V,vP,sh,mix(.6,1.,smoothstep(-.3,.6,N.y)));
  col=mix(a,b,sn)+em; gl_FragColor=vec4(haze(col,vP),1.); }`;
const WIRE_VS = /* glsl */`attribute vec3 aD; attribute float aS; uniform float uPx; varying vec3 vP; varying float vA; void main(){ vec3 v=normalize(cameraPosition-position); vec3 s=normalize(cross(aD,v)); float L=distance(cameraPosition,position), w=max(.028,L*uPx*.75); vA=clamp(.028/w*1.6,.22,1.); vP=position+s*aS*w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const WIRE_FS = `varying vec3 vP; varying float vA; void main(){ gl_FragColor=vec4(haze(vec3(.02)*(uSunC+uSkyC),vP),vA); }`;
// 雪面标线：压在雪里的染色，用相乘混合
const DYE_VS = /* glsl */`attribute vec4 aW; uniform float uPx; varying vec2 vU; varying vec3 vP; void main(){ float L=distance(cameraPosition,position); float w=max(aW.w,L*uPx*1.1); vP=position+aW.xyz*w*uv.x; vP.y+=.02+L*.0006; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); gl_Position.z-=.00005*gl_Position.w; }`;
const DYE_FS = /* glsl */`varying vec2 vU; varying vec3 vP; uniform vec3 uDye; uniform float uK; void main(){ float n=texture(uNoise,vP.xz*.8).g+texture(uNoise,vP.xz*3.7).b*.5; float a=smoothstep(1.,.35,abs(vU.x)+(n-.75)*.55)*(.62+.5*n); float L=distance(vP,cameraPosition); a*=uK*smoothstep(1.,3.,L)*smoothstep(420.,240.,L); gl_FragColor=vec4(mix(vec3(1.),uDye,clamp(a,0.,1.)),1.); }`;
const HALO_VS = /* glsl */`attribute vec4 iP; uniform float uPx; varying vec2 vU; varying float vA; varying float vL; void main(){ vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); float L=distance(cameraPosition,iP.xyz); float s=max(6.5,L*uPx*34.); vU=position.xy*2.; vA=min(1.,6.5/s+.45); vL=L; vec3 p=iP.xyz+(r*position.x+u*position.y)*s; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); gl_Position.z-=.0012*gl_Position.w/max(1.,L*.1); }`;
const HALO_FS = /* glsl */`varying vec2 vU; varying float vA; varying float vL; uniform vec3 uLampC; void main(){ float r=length(vU); if(r>1.) discard; float k=pow(1.-r,2.6); float core=smoothstep(.10,.0,r); float an=atan(vU.y,vU.x); float ray=pow(abs(cos(an*3.+.4)),60.)*pow(1.-r,3.)*.35; vec3 c=normalize(uLampC)*(k*.055*vA+core*3.2*vA+ray*.16*vA); gl_FragColor=vec4(c*exp(-vL*.00035),1.); }`;
const DUST_VS = /* glsl */`
attribute vec4 iS; uniform float uPx, uAmt; uniform vec3 uBox, uFall; varying float vB; varying vec2 vU;
#ifdef NIGHT
uniform sampler2D uLamps; uniform vec4 uLampI; uniform vec3 uLampC;
#endif
uniform sampler2DShadow uShA; uniform mat4 uMA; uniform vec3 uSun; uniform float uTime;
void main(){ vec3 o=iS.xyz*uBox+uFall*uTime*(.6+.8*iS.w)+vec3(sin(uTime*.7+iS.w*40.),0.,cos(uTime*.6+iS.w*31.))*.35; vec3 p=mod(o-cameraPosition+uBox*.5,uBox)-uBox*.5+cameraPosition; vec3 q=p-cameraPosition; float L=length(q);
  float e=smoothstep(.5,.36,max(max(abs(q.x)/uBox.x,abs(q.y)/uBox.y),abs(q.z)/uBox.z))*smoothstep(.6,1.6,L); float tw=.35+.65*pow(abs(sin(uTime*(2.+iS.w*4.)+iS.w*70.)),3.); float B=0.;
  #ifdef NIGHT
  float f=(-p.z-uLampI.x)/uLampI.y; int i0=int(floor(f+.5))-1; for(int k=0;k<3;k++){ int i=i0+k; if(i<0||float(i)>=uLampI.z) continue; vec4 l=texelFetch(uLamps,ivec2(i,0),0); vec3 v=l.xyz-p; float d2=dot(v,v); B+=l.w/(d2+10.)*smoothstep(.05,.5,v.y/sqrt(d2)); } B*=.55;
  #else
  vec3 s=(uMA*vec4(p,1.)).xyz; float lit=(s.x>.01&&s.x<.99&&s.y>.01&&s.y<.99)?texture(uShA,s):1.; float mu=max(0.,dot(normalize(q),uSun)); B=lit*(.10+1.6*pow(mu,5.))*3.;
  #endif
  vB=B*tw*e*uAmt; float sz=max(.007+.008*iS.w,L*uPx*1.2); vB*=min(1.,(.011/sz)*1.4); vU=position.xy*2.; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); gl_Position=projectionMatrix*viewMatrix*vec4(p+(r*position.x+u*position.y)*sz*2.,1.); if(vB<=.002) gl_Position=vec4(2.,2.,2.,1.); }`;
const DUST_FS = `varying float vB; varying vec2 vU; void main(){ float r=length(vU); vec3 c=
#ifdef NIGHT
vec3(1.,.95,.86)*.16;
#else
uSunC*.16;
#endif
gl_FragColor=vec4(c*vB*smoothstep(1.,.2,r),1.); }`;

export class Scenery {
  constructor(env, A) {
    this.env = env; this.group = new THREE.Group(); this.casters = new THREE.Group(); this.px = { value: 0.001 }; this.tmp = []; this.glow = { value: 0 };
    const two = (o) => [false, true].map((n) => mat(env, { ...o, defines: { ...(o.defines || {}), ...(n ? { NIGHT: 1 } : {}) } }));
    this.M = two({ vertexShader: VS, fragmentShader: FS, uniforms: { uGlow: this.glow } }); this.castM = new THREE.ShaderMaterial({ vertexShader: 'precision highp float;\n' + VS, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', colorWrite: false, side: THREE.DoubleSide });
    const b = A.propsB, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); let o = 0; this.K = {};
    for (const p of A.propsJ) { const q = new Int16Array(buf.slice(o, o + p.nv * 6)); o += p.nv * 6; const N = new Int8Array(buf.slice(o, o + p.nv * 4)); o += p.nv * 4; const T = new Uint16Array(buf.slice(o, o + p.nt * 6)); o += p.nt * 6; if (o % 4) o += 4 - (o % 4); const ps = new Float32Array(q.length); for (let i = 0; i < q.length; i++) ps[i] = (q[i] / 32767) * 14; this.K[p.n] = { ps, N, T }; }
    this.K.arch = this.arch(); const cap = { cabin: 8, cat: 8, chair: 120, tower: 24, lamp: 70, sign: 12, arch: 1 };
    this.inst = {}; for (const [n, k] of Object.entries(this.K)) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(k.ps, 3)); g.setAttribute('aN', new THREE.BufferAttribute(k.N, 4)); g.setIndex(new THREE.BufferAttribute(k.T, 1)); for (const a of ['iP', 'iQ']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(cap[n] * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; const m = new THREE.Mesh(g, this.M[0]), c = new THREE.Mesh(g, this.castM); m.frustumCulled = c.frustumCulled = false; m.renderOrder = 3; this.group.add(m); this.casters.add(c); this.inst[n] = { g, m, cap: cap[n] }; }
    this.wireM = mat(env, { vertexShader: WIRE_VS, fragmentShader: WIRE_FS, uniforms: { uPx: this.px }, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const dye = (c, k) => mat(env, { vertexShader: DYE_VS, fragmentShader: DYE_FS, uniforms: { uPx: this.px, uDye: { value: new THREE.Vector3(...c) }, uK: { value: k } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
    this.lipM = dye([0.10, 0.30, 0.78], 0.85); this.ghostM = dye([0.42, 0.70, 0.98], 0.80);
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostM); this.ghost.frustumCulled = false; this.ghost.renderOrder = 5.5; this.ghost.visible = false; this.group.add(this.ghost);
    const q = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]); const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
    const hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(q, 3)); hg.setIndex([0, 1, 2, 0, 2, 3]); hg.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(70 * 4), 4)); hg.instanceCount = 0; this.halo = new THREE.Mesh(hg, mat(env, { vertexShader: HALO_VS, fragmentShader: HALO_FS.replace('uniform vec3 uLampC;', ''), defines: { NIGHT: 1 }, uniforms: { uPx: this.px }, ...add })); this.halo.frustumCulled = false; this.halo.renderOrder = 70; this.group.add(this.halo);
    const dg = new THREE.InstancedBufferGeometry(), nD = 900, S = new Float32Array(nD * 4); for (let i = 0; i < S.length; i++) S[i] = hash2(i, 3, 17); dg.setAttribute('position', new THREE.BufferAttribute(q, 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); dg.instanceCount = nD; this.amt = { value: 1 }; this.fall = { value: new THREE.Vector3(0.15, -0.35, 0.1) };
    this.dustM = two({ vertexShader: 'precision highp sampler2DShadow;\n' + DUST_VS, fragmentShader: DUST_FS, uniforms: { uPx: this.px, uAmt: this.amt, uBox: { value: new THREE.Vector3(34, 15, 34) }, uFall: this.fall }, ...add }); this.dust = new THREE.Mesh(dg, this.dustM[0]); this.dust.frustumCulled = false; this.dust.renderOrder = 65; this.group.add(this.dust);
  }
  // 终点拱门：一根粗气柱沿弧线弯过来，红蓝相间
  arch() {
    const pts = []; for (const y of [-0.5, 0.6, 1.7, 2.7]) pts.push([-1, y]); for (let i = 1; i < 12; i++) { const a = Math.PI - (i / 12) * Math.PI; pts.push([Math.cos(a) * (1 - 0.0), 2.7 + Math.sin(a) * 1.9]); } for (const y of [2.7, 1.7, 0.6, -0.5]) pts.push([1, y]);
    const W = 9.5, r = 0.52, n = 12, ps = [], N = [], T = []; pts.forEach(([x, y], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = (b[0] - a[0]) * W, ty = b[1] - a[1]; const l = Math.hypot(tx, ty); tx /= l; ty /= l; const nx = -ty, ny = tx, k = Math.floor(i / 2) % 2; for (let j = 0; j <= n; j++) { const t = (j / n) * 6.28318, c = Math.cos(t), s = Math.sin(t); ps.push(x * W + nx * c * r, y + ny * c * r, s * r); N.push(nx * c * 127, ny * c * 127, s * 127, k ? 5 : 10); if (i && j < n) { const p = (i - 1) * (n + 1) + j; T.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1); } } });
    return { ps: new Float32Array(ps), N: new Int8Array(N), T: new Uint16Array(T) };
  }
  put(n, L) { const k = this.inst[n], P = k.g.attributes.iP, Q = k.g.attributes.iQ; let i = 0; for (const [x, y, z, r, sx = 1, sy = 1, sz = 1] of L) { if (i >= k.cap) break; P.array.set([x, y, z, r], i * 4); Q.array.set([sx, sy, sz, 0], i * 4); i++; } k.g.instanceCount = i; P.needsUpdate = Q.needsUpdate = true; }
  setCourse(c, night) {
    this.c = c; this.night = night; for (const m of this.tmp) { this.group.remove(m); m.geometry.dispose(); } this.tmp = []; for (const k of Object.values(this.inst)) k.m.material = this.M[night ? 1 : 0]; this.dust.material = this.dustM[night ? 1 : 0]; this.glow.value = night ? 1 : 0.12; this.amt.value = { chenguang: 0.8, lindao: 1.3, yechang: 1.6, zhuiguang: 0.9 }[c.id];
    const low = (x, d, r) => Math.min(c.height(x - r, d - r), c.height(x + r, d - r), c.height(x - r, d + r), c.height(x + r, d + r), c.height(x, d));
    this.put('lamp', c.lamps.map((l) => [l.x, l.y, -l.d, l.side > 0 ? -Math.PI / 2 : Math.PI / 2]));
    this.put('tower', c.lift ? c.lift.T.map((t) => [t.x, t.y, -t.d, 0]) : []); this.put('chair', []);
    this.put('arch', c.endless ? [] : [[c.cx(c.length), c.height(c.cx(c.length), c.length), -c.length, 0, (c.halfW(c.length) + 1.2) / 9.5]]); this.low = low; this.nSpots = -1; this.spots();
    // 灯：位置存进贴图，着色器按 d 直接找到最近几盏
    const T = new Float32Array(256 * 4); c.lamps.forEach((l, i) => { T.set([l.x - l.side * 0.35, l.y + 10.7, -l.d, 1], i * 4); }); this.lampT?.dispose(); const t = (this.lampT = new THREE.DataTexture(T, 256, 1, THREE.RGBAFormat, THREE.FloatType)); t.needsUpdate = true; const u = this.env.u; u.uLamps.value = t; u.uLampI.value.set(c.spec.lamps?.first ?? 0, c.spec.lamps?.gap ?? 1, c.lamps.length, 0); u.uLampC.value.set(46.5, 47.5, 48.5); // 接近中性的冷白，暗处不会发褐
    const H = this.halo.geometry; c.lamps.forEach((l, i) => H.attributes.iP.array.set([l.x - l.side * 0.35, l.y + 10.85, -l.d, 0], i * 4)); H.attributes.iP.needsUpdate = true; H.instanceCount = c.lamps.length; this.halo.visible = c.lamps.length > 0;
    if (c.lift) this.wires(c.lift); this.lips(c.kickers); this.lipN = c.kickers.length;
  }
  spots() { const c = this.c; if (c.spots.length === this.nSpots) return; this.nSpots = c.spots.length; const L = c.spots.slice(-8); const at = (t, f) => this.put(t, L.filter((q) => q.t === t).map(f));
    at('cabin', (q) => [q.x, this.low(q.x, q.d, 3), -q.d, (q.side > 0 ? 1 : -1) * 1.15 + 0]); at('cat', (q) => [q.x, this.low(q.x, q.d, 1) + 0.1, -q.d, q.side * 0.35 + Math.PI]); at('sign', (q) => [q.x, c.height(q.x, q.d), -q.d, Math.PI + q.side * -0.18]); }
  wires(l) { const P = [], D = [], S = [], I = []; for (const off of [-2.5, 2.5]) { let prev = null; for (let i = 0; i < l.T.length - 1; i++) { const a = l.T[i], b = l.T[i + 1], n = 10; for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, p = [l.x + off, a.y + 11.53 + (b.y - a.y) * t - Math.sin(t * Math.PI) * 1.5, -(a.d + (b.d - a.d) * t)]; if (prev) { const d = [p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]], o = P.length / 3; for (const q of [prev, p]) for (const s of [-1, 1]) { P.push(...q); D.push(...d); S.push(s); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } prev = p; } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(D), 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(S), 1)); g.setIndex(I); const m = new THREE.Mesh(g, this.wireM); m.frustumCulled = false; m.renderOrder = 41; this.group.add(m); this.tmp.push(m); }
  strip(list) { // list: [[点…[x,d]], 半宽]
    const c = this.c, P = [], W = [], U = [], I = []; for (const [pts, w] of list) { const o = P.length / 3; pts.forEach(([x, d], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[1] - a[1]) / l, td = -(b[0] - a[0]) / l, y = c.height(x, d), e = 0.25, s = (c.height(x + tx * e, d + td * e) - c.height(x - tx * e, d - td * e)) / (2 * e); for (const q of [-1, 1]) { P.push(x, y, -d); W.push(tx, s, -td, w); U.push(q, i); } if (i) { const k = o + (i - 1) * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(W), 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2)); g.setIndex(I); return g;
  }
  // 雪坎唇口喷一道蓝线，两侧各一道，远远就看得见起跳点
  lips(K) { if (!K.length) return; const L = []; for (const k of K) { const a = [], w = k.w / 2 - 0.15; for (let i = 0; i <= 10; i++) a.push([k.x - w + (2 * w * i) / 10, k.d - 0.22]); L.push([a, 0.10]); for (const s of [-1, 1]) { const b = []; for (let i = 0; i <= 8; i++) b.push([k.x + s * w, k.d - k.len * 0.85 + (k.len * 0.85 - 0.25) * (i / 8)]); L.push([b, 0.05]); } } const m = new THREE.Mesh(this.strip(L), this.lipM); m.frustumCulled = false; m.renderOrder = 5.5; this.group.add(m); this.tmp.push(m); }
  setGhost(pts) { this.ghost.visible = !!(pts && pts.length > 4); if (!this.ghost.visible) return; const S = []; let run = []; for (const p of pts) { if (p[2]) { if (run.length > 1) S.push([run, 0.075]); run = []; } else run.push([p[0], p[1]]); } if (run.length > 1) S.push([run, 0.075]); this.ghost.geometry.dispose(); this.ghost.geometry = this.strip(S); }
  update(time) {
    const c = this.c; if (c.lift) { const l = c.lift, L = [], sp = 24, tot = l.d1 - l.d0, v = (time * 2.4) % sp; for (const [off, dir] of [[-2.5, 1], [2.5, -1]]) for (let d = l.d0 + (dir > 0 ? v : sp - v); d < l.d1; d += sp) { const f = ((d - l.d0) / tot) * (l.T.length - 1), i = Math.min(l.T.length - 2, Math.floor(f)), t = f - i, a = l.T[i], b = l.T[i + 1]; L.push([l.x + off, a.y + 11.5 + (b.y - a.y) * t - Math.sin(t * Math.PI) * 1.5, -d, dir > 0 ? 0 : Math.PI]); } this.put('chair', L); }
    if (c.endless) { this.spots(); if (c.kickers.length > this.lipN) { this.lips(c.kickers.slice(this.lipN)); this.lipN = c.kickers.length; while (this.tmp.length > 14) { const m = this.tmp.shift(); this.group.remove(m); m.geometry.dispose(); } } }
  }
}
