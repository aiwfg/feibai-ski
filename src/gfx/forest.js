// 树：近处是一根根有弯度的枝片，远处是 8 个方向烘焙好的整树片，两者按距离抖动交叉过渡。
import * as THREE from 'three';
import { mat } from './env.js';
import { noise2, rng, hash2, smooth } from '../core/mathx.js';

const TILE = 160, VH = 15.6, VW = 5.85, Y0 = -0.3; // 烘焙画幅（米）
export const LOD = { value: 30 };

const SHADE = /* glsl */`
varying vec3 vP; varying vec4 vM; varying float vFade; uniform float uLod;
#ifdef NIGHT
varying vec3 vLampC, vLampD;
#endif
uniform vec2 uSnowy; // 挂雪多少
// 贴图里存的是反照率乘遮蔽；雪的遮蔽放轻，枝上的雪才像雪
vec3 leaf(vec3 c, float snow){ float k=max(c.r,max(c.g,c.b)); vec3 s=vec3(.89,.92,.955)*pow(min(k/.92,1.),.75); float fr=smoothstep(.02,.40,snow); vec3 g=mix(c*vec3(.92,1.12,1.02)*(1.05+.5*vM.x)+vec3(.006,.009,.009),vec3(.20,.24,.27),fr*.22); return mix(g,s,smoothstep(uSnowy.x,uSnowy.y,snow+(vM.x-.5)*.22)); }
vec3 shadeTree(vec3 alb, float snow, vec3 n, vec3 bulk, vec3 V, vec3 P, float ao){
  vec3 N=normalize(mix(n,bulk,.42)); float nl=dot(N,uSun);
  float sh=sunShadow(P+uSun*1.7,bulk*.0)*mix(.10,1.,smoothstep(-.45,.60,dot(bulk,uSun))); // 树身自己挡住背阴面
  float wrap=mix(.32,.20,snow); float d=max(0.,(nl+wrap)/(1.+wrap));
  float back=pow(max(dot(-V,uSun),0.),5.)*(1.-snow)*.30; // 逆光时针叶边缘透亮
  
  #ifdef NIGHT
  vec3 lamp=vLampC*sat((dot(N,vLampD)+.3)/1.3);
  #else
  vec3 lamp=vec3(0.);
  #endif

  vec3 amb=mix(uGndC*.72,uSkyC,N.y*.5+.5)*ao*(.86+.30*dot(N,normalize(vec3(uSun.x,.25,uSun.z))));
  return alb*(uSunC*(d+back)*sh*mix(.40,.66,ao)+amb+lamp);
}`;

const LAMP_V = /* glsl */`#ifdef NIGHT
uniform sampler2D uLamps; uniform vec4 uLampI; uniform vec3 uLampC; varying vec3 vLampC, vLampD;
void lampAt(vec3 p){ // 树的灯光在顶点上算好
  float f=(-p.z-uLampI.x)/uLampI.y; int i0=int(floor(f+.5))-1; vLampC=vec3(0.); vLampD=vec3(0.,1e-3,0.);
  for(int k=0;k<3;k++){ int i=i0+k; if(i<0||float(i)>=uLampI.z) continue; vec4 q=texelFetch(uLamps,ivec2(i,0),0); vec3 v=q.xyz-p; float d2=dot(v,v); vec3 l=v*inversesqrt(d2); float I=q.w*smoothstep(.30,.86,l.y+.25)/(d2+70.); vLampC+=uLampC*I; vLampD+=l*I; } vLampD=normalize(vLampD); }
#endif
`;
const FAR_VS = LAMP_V + /* glsl */`
attribute vec4 iPos, iMisc; varying vec2 vA, vB; varying float vW; varying vec3 vR, vC; uniform vec3 uEye; uniform float uTime;
varying vec3 vP; varying vec4 vM; varying float vFade; uniform float uLod;
#ifdef CAST
uniform vec3 uSun;
#endif
void main(){
  vec3 b=iPos.xyz; float s=iPos.w;
  #ifdef CAST
  vec2 t=normalize(vec2(uSun.x,uSun.z)+1e-5);
  #else
  vec2 t=normalize(uEye.xz-b.xz+1e-4);
  #endif
  vec3 R=vec3(t.y,0.,-t.x), U=vec3(0.,1.,0.);
  #ifndef CAST
  { float e=atan(uEye.y-b.y-6.,distance(uEye.xz,b.xz))*.62; e=clamp(e,0.,.75); U=vec3(-t.x*sin(e),cos(e),-t.y*sin(e)); } // 从高处看时片子跟着后仰，不会压扁
  #endif
  float a=atan(t.x,t.y)-iMisc.x; float k=fract(a/6.2831853+1.)*8.; float i0=floor(k); vW=k-i0; i0=mod(i0,8.); float i1=mod(i0+1.,8.);
  float h=position.y, y=h*${VH.toFixed(2)}+(${Y0.toFixed(2)}); float sway=sin(uTime*(1.1+iMisc.w*.6)+iMisc.w*40.)*.045*h*h*s;
  vP=b+R*(position.x*${VW.toFixed(2)}*s*(.84+.50*iMisc.w*iMisc.w)+sway)+U*(y*s);
  vec2 q=vec2(position.x+.5,1.-h); vA=(vec2(i0,iMisc.y)+q)/vec2(8.,4.); vB=(vec2(i1,iMisc.y)+q)/vec2(8.,4.);
  vR=R; vC=vec3(t.x,0.,t.y); vM=vec4(iMisc.z,h,position.x*2.,iMisc.w);
  float dist=distance(uEye.xz,b.xz); vFade=smoothstep(uLod-3.2,uLod-1.6,dist);
  #ifdef CAST
  vFade=1.;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if(vFade<=0.) gl_Position=vec4(2.,2.,2.,1.);
  #ifdef NIGHT
  lampAt(vP);
  #endif
}`;
const FAR_FS = /* glsl */`
varying vec2 vA, vB; varying float vW; varying vec3 vR, vC; uniform sampler2D uCol, uNrm; ${SHADE}
void main(){
  float w=smoothstep(.3,.7,vW); vec4 a=texture(uCol,vA), b=texture(uCol,vB); vec4 c=mix(a,b,w);
  float lod=log2(max(length(dFdx(vA)*vec2(1728.,2304.)),length(dFdy(vA)*vec2(1728.,2304.)))+1e-5); float al=c.a*(1.+max(0.,lod)*.22);
  al=clamp((al-.47)/max(fwidth(al),.0001)+.5,0.,1.);
  al*=vFade; if(al<.06) discard;
  vec3 t=mix(texture(uNrm,vA).rgb,texture(uNrm,vB).rgb,w); vec2 n2=(t.xy*2.-1.); float nz=sqrt(max(.03,1.-dot(n2,n2)));
  vec3 up=vec3(0.,1.,0.); vec3 n=normalize(vR*n2.x*1.15+up*(n2.y+.42)+vC*nz*.42); vec3 bulk=normalize(vR*vM.z*1.9+vC*.7+up*.35);
  vec3 V=normalize(cameraPosition-vP); float ao=mix(.80,1.05,smoothstep(0.,.35,vM.y))*mix(.86,1.05,abs(vM.z));
  vec3 alb=leaf(c.rgb,t.b);
  gl_FragColor=vec4(haze(shadeTree(alb,t.b,n,bulk,V,vP,ao),vP),al);
}`;
// 远处树影：贴在坡面上的一片软影，接替阴影图够不到的距离
const SH_VS = /* glsl */`
attribute vec4 iPos, iMisc; attribute vec2 iSl; uniform vec3 uEye; varying vec2 vQ; varying float vA, vL; varying vec3 vP;
void main(){ vec2 h=-normalize(uSun.xz+1e-5); float el=max(.05,uSun.y/max(.05,length(uSun.xz))), m=dot(iSl,h); float len=clamp(${VH.toFixed(1)}*.86*iPos.w/max(.10,el+m),2.,95.);
  float t=position.y, wd=2.1*iPos.w*(.84+.5*iMisc.w*iMisc.w); vec2 o=h*(t*len-.6)+vec2(-h.y,h.x)*position.x*2.*wd; vQ=vec2(position.x*2.,t); vP=iPos.xyz+vec3(o.x,dot(iSl,o)+.35,o.y); vP.y+=distance(uEye,vP)*.0016;
  vL=max(0.,dot(normalize(vec3(-iSl.x,1.,-iSl.y)),uSun)); float r=distance(uShCen.xz,iPos.xz); vA=smoothstep(.0,.06,vL)*smoothstep(uShR.z*.78,uShR.z*.98,r)*smoothstep(3200.,1200.,r)*smoothstep(.0,.05,uSun.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if(vA<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
const SH_FS = /* glsl */`varying vec2 vQ; varying float vA, vL; varying vec3 vP;
void main(){ float w=mix(.95,.12,vQ.y); float a=smoothstep(w,w*.45,abs(vQ.x))*smoothstep(1.,.75,vQ.y)*smoothstep(0.,.04,vQ.y)*vA; float L=distance(vP,cameraPosition); vec3 T=exp(-uHaze*L);
  vec3 sh=uSkyC*.92+uGndC*.06, lit=sh+uSunC*vL; gl_FragColor=vec4(mix(vec3(1.),sh/lit,a*.9*T),1.); }`; // vL：这片坡本来照到多少太阳；背阴坡上没有影子可言
const CAST_FS = /* glsl */`precision highp float; varying vec2 vA; uniform sampler2D uCol; varying float vFade; void main(){ if(texture(uCol,vA).a<.4) discard; gl_FragColor=vec4(1.); }`;

const NEAR_VS = LAMP_V + /* glsl */`
attribute vec3 aT, aB; attribute vec2 aH; attribute vec4 iPos, iMisc; uniform vec3 uEye; uniform float uTime; varying vec2 vUv; varying vec3 vT, vBt, vOut; varying float vTrunk;
varying vec3 vP; varying vec4 vM; varying float vFade; uniform float uLod;
void main(){
  float c=cos(iMisc.x), s=sin(iMisc.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); float w=.84+.50*iMisc.w*iMisc.w; vec3 p=position*vec3(w,1.,w);
  float h=clamp(p.y/${VH.toFixed(1)},0.,1.); float r=length(p.xz);
  p.y+=sin(uTime*(1.7+aH.y)+aH.y*30.+iMisc.w*20.)*.022*r*r*.4; p.x+=sin(uTime*(1.1+iMisc.w*.6)+iMisc.w*40.)*.045*h*h;
  vP=iPos.xyz+R*p*iPos.w; vT=R*aT; vBt=R*aB; vUv=uv; vTrunk=aH.x; vOut=R*normalize(vec3(position.x,.25*r,position.z)+1e-4); vM=vec4(iMisc.z,h,r,iMisc.w);
  vFade=1.-smoothstep(uLod-1.6,uLod,distance(uEye.xz,iPos.xz)); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if(vFade<=0.) gl_Position=vec4(2.,2.,2.,1.);
  #ifdef NIGHT
  lampAt(vP);
  #endif
}`;
const NEAR_FS = /* glsl */`
varying vec2 vUv; varying vec3 vT, vBt, vOut; varying float vTrunk; uniform sampler2D uCol, uNrm; uniform vec4 uBody; ${SHADE}
void main(){
  float near=smoothstep(1.2,3.2,distance(cameraPosition,vP)); if(ign(gl_FragCoord.xy+7.)>near) discard; // 擦着镜头的枝条化掉
  // 挡在镜头和人之间的枝条淡掉，钻进林子也看得见人
  float see=1.; { vec3 A=uBody.xyz-cameraPosition, w=vP-cameraPosition; float La=length(A), t=dot(w,A)/max(La,.01), rr=length(w-A/max(La,.01)*t); if(uBody.w>0.&&t<La+1.6) see=smoothstep(.55,1.55,rr); }
  vec3 V=normalize(cameraPosition-vP); vec3 T=normalize(vT), B=normalize(vBt), N=cross(T,B);
  if(vTrunk>.5){ vec3 n=normalize(vT); float k=texture(uNoise,vec2(vUv.x*.7,vUv.y*.09)).r, k2=texture(uNoise,vec2(vUv.x*2.,vUv.y*.6)).g; float sn=smoothstep(.55,.75,k2+n.x*.25);
    vec3 alb=mix(vec3(.075,.058,.046)*(.5+k),vec3(.8,.83,.88),sn*.55); gl_FragColor=vec4(haze(shadeTree(alb,sn,n,n,V,vP,.55),vP),vFade); return; }
  vec4 c=texture(uCol,vUv); float lod=log2(max(length(dFdx(vUv)),length(dFdy(vUv)))*1400.+1e-5); float al=c.a*(1.+max(0.,lod)*.22);
  al=clamp((al-.47)/max(fwidth(al),.0001)+.5,0.,1.)*vFade*see; if(al<.06) discard;
  vec3 t=texture(uNrm,vUv).rgb; vec2 a=t.xy*2.-1.; vec3 n=normalize(T*a.x+B*a.y+N*sqrt(max(.03,1.-dot(a,a)))); if(N.y<0.) n=-n;
  float snow=t.b; float below=smoothstep(.10,-.62,dot(V,N)*sign(N.y)+(c.r-.4)*.35); float inner=smoothstep(.15,1.5,vM.z);
  snow*=1.-below; c.rgb=mix(c.rgb,vec3(.016,.022,.016)*(.5+1.3*texture(uNoise,vUv*vec2(9.,3.)).b),below); n=normalize(n*vec3(1.,1.-1.2*below,1.));
  float ao=mix(.24,.86,inner)*(1.-.4*below)*mix(.7,1.,smoothstep(0.,.2,vM.y));
  vec3 alb=leaf(c.rgb,snow);
  gl_FragColor=vec4(haze(shadeTree(alb,snow,n,vOut,V,vP,ao),vP),al);
}`;

// 由枝条排布搭出近处的树
function nearGeo(t, bend) {
  const P = [], UV = [], T = [], B = [], H = [], I = [];
  const xs = [-0.1, 1.05, 2.3], ys = [-0.7, 0, 0.7];
  // 树干
  const n = 7, r = 0.17 * (t.H / 13), ring = [[-0.6, r * 1.3], [1, r], [t.H * 0.6, r * 0.5], [t.H * 0.985, 0.012]];
  ring.forEach(([y, q], k) => { for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; P.push(Math.cos(a) * q, y, Math.sin(a) * q); UV.push(i / n, y); T.push(Math.cos(a), 0, Math.sin(a)); B.push(0, 1, 0); H.push(1, 0); if (k && i < n) { const o = k * (n + 1) + i, b = o - n - 1; I.push(b, o, b + 1, b + 1, o, o + 1); } } });
  let e = 0;
  for (const [z, az, pi, ro, ln, v] of t.branches) {
    const s = ln / 2.2, w = Math.pow(s, 0.55) * 1.02, c = bend[v], o = P.length / 3; e = (e * 7.13 + 0.317) % 1;
    const ca = Math.cos(az), sa = Math.sin(az), cp = Math.cos(pi), sp = Math.sin(pi), cr = Math.cos(ro), sr = Math.sin(ro);
    // Blender 坐标 (x,y,z) → 这里 (x,z,-y)
    const rot = (x, y, q) => { let y1 = y * cr - q * sr, z1 = y * sr + q * cr; const x2 = x * cp - z1 * sp, z2 = x * sp + z1 * cp; const X = x2 * ca - y1 * sa, Y = x2 * sa + y1 * ca; return [X, z2, -Y]; };
    const tx = rot(1, 0, 0), ty = rot(0, 1, 0);
    for (const y of ys) for (const x of xs) {
      const q = c[0] + c[1] * x + c[2] * x * x + (c[3] * Math.abs(y) + c[4] * y * y + c[5] * x * Math.abs(y)) * 1.35;
      const p = rot(x * s, y * w, q * w); P.push(p[0], p[1] + z, p[2]);
      UV.push((x + 0.1) / 2.4, (v + (0.7 - y) / 1.4) / 3); T.push(...tx); B.push(...ty); H.push(0, e);
    }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = o + j * 3 + i; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  const g = new THREE.InstancedBufferGeometry(); const f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
  g.setAttribute('position', f(P, 3)); g.setAttribute('uv', f(UV, 2)); g.setAttribute('aT', f(T, 3)); g.setAttribute('aB', f(B, 3)); g.setAttribute('aH', f(H, 2)); g.setIndex(I); g.instanceCount = 0; return g;
}

export class Forest {
  constructor(env, tex, layout) {
    this.env = env; this.group = new THREE.Group(); this.casters = new THREE.Group(); this.tiles = [];
    this.eye = { value: new THREE.Vector3() }; this.snowy = { value: new THREE.Vector2(0.12, 0.7) };
    const uf = { uCol: { value: tex.farCol }, uNrm: { value: tex.farNrm }, uEye: this.eye, uLod: LOD, uSnowy: this.snowy }, un = { uCol: { value: tex.brCol }, uNrm: { value: tex.brNrm }, uEye: this.eye, uLod: LOD, uSnowy: this.snowy };
    const o = { alphaToCoverage: true, side: THREE.DoubleSide };
    const two = (vs, fs, u) => [false, true].map((n) => mat(env, { vertexShader: vs, fragmentShader: fs, uniforms: u, defines: n ? { NIGHT: 1 } : {}, ...o }));
    this.farM = two(FAR_VS, FAR_FS, uf); this.nearM = two(NEAR_VS, NEAR_FS, un);
    this.castM = new THREE.ShaderMaterial({ vertexShader: 'precision highp float;\n' + FAR_VS, fragmentShader: CAST_FS, uniforms: { ...env.u, ...uf }, defines: { CAST: 1 }, side: THREE.DoubleSide, colorWrite: false });
    this.shadeM = mat(env, { vertexShader: 'uniform vec3 uSun, uShCen; uniform vec4 uShR;\n' + SH_VS, fragmentShader: SH_FS, uniforms: { uEye: this.eye }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
    const q = (this.quad = new THREE.BufferGeometry()); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.49, 0.004, 0, 0.49, 0.004, 0, 0.49, 0.955, 0, -0.49, 0.955, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    // 近处：4 种树各一个实例网格
    this.near = layout.trees.map((t) => { const g = nearGeo(t, layout.bend); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, this.nearM[0]); m.frustumCulled = false; m.renderOrder = 8; this.group.add(m); return m; });
  }
  static misc(o) { const v = o.v; return [((v * 0.618) % 1) * 6.2832, o.ty ?? [0, 0, 1, 1, 2, 2, 3][v % 7], ((v * 0.377) % 1), ((v * 0.733) % 1)]; }
  setCourse(c, night) { this.clear(); this.job = null; this.c = c; this.night = night; this.next = -1; for (const m of this.near) m.material = this.nearM[night ? 1 : 0]; }
  clear() { for (const t of this.tiles) this.drop(t); this.tiles = []; }
  drop(t) { this.group.remove(t.mesh, t.shade); this.casters.remove(t.cast); t.geo.dispose(); }
  build(dMax) { while (this.next * TILE < dMax) for (const _ of this.make(this.next++)); }
  stream(d, ms) { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!this.job) { if (this.next * TILE >= Math.min(d, this.c.built - 170)) return; this.job = this.make(this.next++); } if (this.job.next().done) this.job = null; } }
  *make(k) {
    const c = this.c, d0 = k * TILE, d1 = d0 + TILE, L = [];
    for (let b = Math.floor(d0 / 10); b < d1 / 10; b++) for (const o of c.buckets.get(b) || []) if (o.type === 'tree') L.push([o.x, o.y, o.d, o.s, ...Forest.misc(o)]);
    // 雪道 80 米以外的山林，只用来看。成片生长：林子中间密而高，边上稀而矮，空地就是空地
    const R = rng((hash2(k, 5, c.seed) * 4294967296) >>> 0), tail = d0 > c.length + 380, n = tail ? 2600 : 2300;
    for (let i = 0; i < n; i++) {
      if (i % 160 === 159) yield;
      const d = d0 + R() * TILE, q = R(), off = 80 + Math.pow(R(), 1.6) * 1050, side = R() < 0.5 ? -1 : 1, v = Math.floor(R() * 4096), e = R();
      const cx = c.cx(Math.min(d, c.length + 2500)), x = tail ? cx + (R() * 2 - 1) * 1700 : cx + side * (c.halfW(d) + off);
      const g = noise2(x / 170, d / 170, c.seed + 41) * 0.62 + noise2(x / 58, d / 58, c.seed + 43) * 0.38 + (c.wood ?? 0), dens = smooth(-0.02, 0.30, g); if (e > dens * dens * 0.96 + 0.012) continue;
      const y = c.base(x, d); if (!c.endless && y < c.floorY - 4) continue; if (this.c.blocked(x, d)) continue;
      const s = (0.30 + 0.62 * dens) * (0.55 + 0.75 * q * q + 0.35 * q); L.push([x, y, d, s, ...Forest.misc({ v })]);
    }
    L.sort((a, b) => a[2] - b[2]); if (!L.length) return;
    const p = new Float32Array(L.length * 4), m = new Float32Array(L.length * 4); let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9;
    L.forEach((t, i) => { p.set([t[0], t[1] - 0.12, -t[2], t[3]], i * 4); m.set(t.slice(4), i * 4); y0 = Math.min(y0, t[1]); y1 = Math.max(y1, t[1] + 20); x0 = Math.min(x0, t[0]); x1 = Math.max(x1, t[0]); });
    const sl = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { if (i % 90 === 89) yield; const t = L[i], e = 5; sl[i * 2] = (c.base(t[0] + e, t[2]) - t[1]) / e; sl[i * 2 + 1] = -(c.base(t[0], t[2] + e) - t[1]) / e; }
    const g = new THREE.InstancedBufferGeometry(); g.index = this.quad.index; g.setAttribute('iSl', new THREE.InstancedBufferAttribute(sl, 2)); g.setAttribute('position', this.quad.attributes.position); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(p, 4)); g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(m, 4)); g.instanceCount = L.length;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, -(d0 + d1) / 2), Math.hypot(x1 - x0, y1 - y0, TILE) / 2 + 10);
    const shade = new THREE.Mesh(g, this.shadeM); shade.renderOrder = 7; const mesh = new THREE.Mesh(g, this.farM[this.night ? 1 : 0]), cast = new THREE.Mesh(g, this.castM); mesh.renderOrder = 9; cast.frustumCulled = false; this.group.add(mesh, shade); this.casters.add(cast); this.tiles.push({ k, d0, d1, geo: g, mesh, cast, shade });
  }
  update(d, eye) {
    this.eye.value.copy(eye);
    for (let i = this.tiles.length - 1; i >= 0; i--) { const t = this.tiles[i]; t.cast.visible = t.d1 > d - 300 && t.d0 < d + 430; if (this.c.endless && t.d1 < d - 1150) { this.drop(t); this.tiles.splice(i, 1); } }
    const n = [0, 0, 0, 0], ed = -eye.z, R = LOD.value;
    for (let b = Math.floor((ed - R) / 10); b <= Math.floor((ed + R) / 10); b++) for (const o of this.c.buckets.get(b) || []) {
      if (o.type !== 'tree' || Math.hypot(o.x - eye.x, o.d - ed) > R + 0.5) continue;
      const m = Forest.misc(o), k = m[1]; if (n[k] >= 64) continue; const g = this.near[k].geometry, i = n[k]++ * 4;
      g.attributes.iPos.array.set([o.x, o.y - 0.12, -o.d, o.s], i); g.attributes.iMisc.array.set(m, i);
    }
    this.near.forEach((m, k) => { m.geometry.instanceCount = n[k]; m.visible = n[k] > 0; m.geometry.attributes.iPos.needsUpdate = m.geometry.attributes.iMisc.needsUpdate = n[k] > 0; });
  }
}
export const forestFloor = smooth;
