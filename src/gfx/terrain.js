// 雪地：沿雪道一段段的网格，中间密、两边稀，一直铺到两公里外，没有接缝。
import * as THREE from 'three';
import { C_CX, C_HW, PRE } from '../core/course.js';
import { mat } from './env.js';

const CHUNK = 40;
// 横向列：雪道上 0.8 米一列，往外按比例变稀
const COLS = (() => { const a = []; for (let u = 0; u <= 17.61; u += 0.8) a.push(u); let s = 0.8; while (a[a.length - 1] < 2700) { s *= 1.17; a.push(a[a.length - 1] + s); } const n = a.slice(1).reverse().map((v) => -v); return n.concat(a); })();
const NC = COLS.length;

const VS = /* glsl */`
attribute vec3 aInfo; varying vec3 vP, vN; varying vec3 vI;
void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vN=normal; vI=aInfo; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

const FS = /* glsl */`
varying vec3 vP, vN; varying vec3 vI; // vI: 横向偏移 u、下坡距离 d、半宽
uniform sampler2D uGroom, uPowder, uDrift;
vec3 tn(vec3 t, float k){ vec2 a=(t.xy*2.-1.)*k; return vec3(a,sqrt(max(.05,1.-dot(a,a)))); }
void main(){
  vec3 to=cameraPosition-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float u=vI.x, d=vI.y, e=abs(u)-vI.z;
  vec4 n1=texture(uNoise,vP.xz/41.), n2=texture(uNoise,vP.xz/233.+.37), n3=texture(uNoise,vP.xz/5.3);
  float edge=e+(n1.g-.5)*1.5+(n3.g-.5)*.7;
  float piste=1.-smoothstep(-.35,.5,edge);
  vec3 Tx=normalize(vec3(1.,0.,0.)-N*N.x), Td=cross(N,Tx);
  vec3 nt=vec3(0.,0.,1.); float ao=1., alb=1.;
  float footprint=dist/900.; // 一个像素大概盖住多少米
  if(piste>.001){
    // 压雪机一趟趟压过：每趟 5.4 米宽，纹路、倾角都略有不同，接缝处有细脊
    float w=5.4, lu=u+(texture(uNoise,vec2(.31,d/900.)).r-.5)*2.4, lane=floor(lu/w), f=fract(lu/w); float h=hash12(vec2(lane,3.));
    vec3 g=texture(uGroom,vec2(u/1.6+h*7.3,d/3.2+h*3.1)).rgb; float fu=fwidth(u)/.04, keep=smoothstep(.40,.12,fu); vec3 a=tn(g,keep); // 纹路细过像素就淡掉，不起摩尔纹
    g.b=mix(.5,g.b,keep);
    // 第二组更宽的行进纹，在中距离接替细纹，免得远处变成一片平白
    float s1=texture(uNoise,vec2(lu/2.3,d/140.+h)).r-.5, s2=texture(uNoise,vec2(lu/.72,d/60.+h)).g-.5;
    a.x+=(h-.5)*.075+s1*.16+s2*.12; a.y+=(n1.b-.5)*.05+(n3.r-.5)*.07;
    float seam=smoothstep(.030,.0,abs(f-.5)*2.-.965+.0)*0.; float sd=(f-.5)*w; float se=abs(abs(sd)-w*.5);
    float ridge=exp(-se*se/.006); a.x+=sign(sd)*ridge*.26*smoothstep(150.,30.,dist)*sign(abs(sd)-w*.5+.0001)*-1.; ao*=1.-ridge*.12;
    float wear=smoothstep(.56,.74,n1.r)*.75; // 局部被风吹散或磨平
    vec3 p=tn(texture(uPowder,vP.xz/2.3).rgb,.7); a=normalize(mix(a,p,wear*.7));
    nt=mix(nt,a,piste); ao*=mix(1.,.62+.76*g.b*(1.-wear)+.38*wear*1.,piste*.55);
    alb*=1.-.05*piste*(.5+s1*1.6);
  }
  if(piste<.999){
    // 三种尺度的圆润雪包互相错开，近看蓬松、远看不重复
    vec2 w2=mat2(.8,.6,-.6,.8)*vP.xz, w3=mat2(.28,-.96,.96,.28)*vP.xz; vec3 p1=texture(uPowder,vP.xz/2.4).rgb, p2=texture(uPowder,w2/6.3+.31).rgb, p3=texture(uPowder,w3/19.+.7).rgb;
    vec3 dr=texture(uDrift,mat2(.94,.34,-.34,.94)*vP.xz/15.).rgb, dr2=texture(uDrift,mat2(.62,-.78,.78,.62)*vP.xz/47.+.2).rgb;
    float wind=smoothstep(.34,.66,n2.g);
    vec3 b=tn(p1,.62)*.75+tn(p2,.95)*.85+tn(p3,1.)*.7; b.xy+=tn(dr,1.4).xy*wind*.75*smoothstep(6.,22.,dist)+tn(dr2,1.2).xy*.40; b=normalize(b);
    ao*=mix(1.,.72+.56*(p1.b*.36+p2.b*.40+p3.b*.24),1.-piste);
    // 道边翻起的雪块
    float rim=exp(-pow((edge-.55)/.75,2.)); vec3 r=tn(texture(uPowder,vP.xz/1.15).rgb,1.7); b=normalize(mix(b,r,rim*.7));
    nt=normalize(mix(b,nt,piste));
  }
  vec3 Nd=normalize(Tx*nt.x+Td*nt.y+N*nt.z);
  Nd=normalize(mix(N,Nd,mix(1.,.55,smoothstep(20.,160.,dist))));
  float sh=sunShadow(vP,N)*skierShadow(vP);
  vec3 A=vec3(.905,.925,.95)*alb;
  // 远坡上的林子：和远处的树片用同一张噪声，树淡出后底色接得上
  vec3 c=shadeSnow(A,Nd,V,vP,sh,ao);
  vec3 ld=uSun; float gl=glint(vP.xz,vec3(dot(V,Tx),dot(V,N),dot(V,Td)),vec3(dot(ld,Tx),dot(ld,N),dot(ld,Td)),dist);
  c+=uSunC*gl*sh*2.6*step(0.,dot(Nd,uSun));
  #ifdef NIGHT
  if(dist<36.){ vec3 L=gLampD, lm=gLamp; float g2=glint(vP.xz+3.3,vec3(dot(V,Tx),dot(V,N),dot(V,Td)),vec3(dot(L,Tx),dot(L,N),dot(L,Td)),dist); c+=lm*g2*7.; }
  #endif
  gl_FragColor=vec4(haze(c,vP),1.);
}`;

export class Terrain {
  constructor(env, tex) {
    this.env = env;
    this.uniforms = { uGroom: { value: tex.groom }, uPowder: { value: tex.powder }, uDrift: { value: tex.drift } };
    this.group = new THREE.Group();
    this.casters = new THREE.Group();
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 6 });
    this.mats = {};
    this.chunks = [];
  }
  material(night) {
    const k = night ? 'n' : 'd';
    if (!this.mats[k]) this.mats[k] = mat(this.env, { vertexShader: VS, fragmentShader: FS, uniforms: this.uniforms, defines: night ? { NIGHT: 1, LAMPSH: 1 } : {} });
    return this.mats[k];
  }
  setCourse(course, night) {
    this.clear(); this.job = null; this.c = course; this.night = night; this.next = -PRE + 80; this.prevRow = null;
  }
  clear() { for (const k of this.chunks) this.drop(k); this.chunks = []; }
  drop(k) { this.group.remove(k.mesh); this.casters.remove(k.cast); k.geo.dispose(); }

  // 把 d 之前的地形都建好
  build(dMax) { while (this.next < dMax) for (const _ of this.make(this.next, null)); }
  // 无尽模式：前方先铺稀疏的长段，走近了再分帧换成细段。同一条边界上的点完全一样，换的时候看不出来
  stream(d, ms) {
    const t0 = performance.now(); while (performance.now() - t0 < ms) {
      if (!this.job) {
        const far = this.chunks.filter((k) => !k.fine && k.d0 >= -160).sort((a, b) => a.d0 - b.d0)[0];
        if (far && far.d0 < d + 620) this.job = this.refine(far); else if (this.next < d + 2900) this.job = this.make(this.next, false); else return;
      }
      if (this.job.next().done) this.job = null;
    }
  }
  *refine(far) {
    const nx = this.next, made = []; for (let q = far.d0; q < far.d1 - 1; q += CHUNK) { const n0 = this.chunks.length; yield* this.make(q, true, true); made.push(...this.chunks.slice(n0)); }
    this.next = nx; for (const k of made) { this.group.add(k.mesh); this.casters.add(k.cast); } this.drop(far); this.chunks.splice(this.chunks.indexOf(far), 1);
  }
  *make(d0, wantFine, hold = false) {
    const c = this.c, nearEnd = c.endless ? 640 : c.length + 200;
    const fine = wantFine ?? (d0 < nearEnd && d0 >= -160), len = fine ? CHUNK : 160, step = fine ? 1 : 10, d1 = d0 + len; // -1120 起，每段 160，正好接到 -160
    // 行：每米一行，雪坎唇口再补几行，边缘才利落
    const rows = []; for (let d = d0; d <= d1 + 1e-6; d += step) rows.push(d);
    if (fine) { for (const k of c.kickers) if (k.d > d0 && k.d < d1) for (const q of [0, 0.22, 0.45, 0.68, 0.9]) rows.push(k.d + q); rows.sort((a, b) => a - b); }
    const R = rows.filter((d, i) => i === 0 || (d - rows[i - 1] > 0.02 && d <= d1 + 1e-6)), n = R.length;
    const all = [d0 - step, ...R, d1 + step], P = new Float32Array((n + 2) * NC * 3), row = c.r;
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n + 2; i++) { const d = all[i]; c.row(d); const cx = row[C_CX];
      for (let j = 0; j < NC; j++) { const o = (i * NC + j) * 3, x = cx + COLS[j], y = c.height(x, d); P[o] = x; P[o + 1] = y; P[o + 2] = -d; } if (i % 3 === 2) yield; }
    const pos = P.slice(NC * 3, (n + 1) * NC * 3), nor = new Int16Array(n * NC * 4), info = new Float32Array(n * NC * 3);
    for (let i = 0; i < n; i++) { c.row(R[i]); const hw = row[C_HW];
      for (let j = 0; j < NC; j++) {
        const a = ((i + 1) * NC + j) * 3, l = a - (j > 0 ? 3 : 0), r = a + (j < NC - 1 ? 3 : 0), u = a - NC * 3, w = a + NC * 3;
        const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[w] - P[u], by = P[w + 1] - P[u + 1], bz = P[w + 2] - P[u + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const q = 32767 / Math.hypot(nx, ny, nz);
        const o = i * NC + j; nor[o * 4] = nx * q; nor[o * 4 + 1] = ny * q; nor[o * 4 + 2] = nz * q;
        info[o * 3] = COLS[j]; info[o * 3 + 1] = R[i]; info[o * 3 + 2] = hw;
        const y = pos[o * 3 + 1]; if (Math.abs(COLS[j]) < 220) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      } }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    // 细节层级只换行距，共用顶点；首尾行永远保留，所以段与段之间不裂缝
    const lod = [1, 2, 5].map((s) => { const pick = []; for (let i = 0; i < n; i += s) pick.push(i); if (pick[pick.length - 1] !== n - 1) pick.push(n - 1);
      const ix = new Uint16Array((pick.length - 1) * (NC - 1) * 6); let k = 0;
      for (let a = 0; a < pick.length - 1; a++) for (let j = 0; j < NC - 1; j++) { const p = pick[a] * NC + j, q = pick[a + 1] * NC + j; ix[k++] = p; ix[k++] = p + 1; ix[k++] = q; ix[k++] = p + 1; ix[k++] = q + 1; ix[k++] = q; }
      return new THREE.BufferAttribute(ix, 1); });
    geo.setIndex(lod[0]);
    const cx = c.cx((d0 + d1) / 2);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (y0 + y1) / 2, -(d0 + d1) / 2), 2900);
    const mesh = new THREE.Mesh(geo, this.material(this.night)); mesh.matrixAutoUpdate = false; mesh.renderOrder = 5;
    const cast = new THREE.Mesh(geo, this.depthMat); cast.matrixAutoUpdate = false; cast.frustumCulled = false;
    if (!hold) { this.group.add(mesh); this.casters.add(cast); }
    const near = new THREE.Box3(new THREE.Vector3(-1e4, y0 - 400, -d1), new THREE.Vector3(1e4, y1 + 400, -d0));
    this.chunks.push({ d0, d1, fine, geo, lod, cur: 0, mesh, cast, near });
    this.next = d1;
  }
  // 按距离换行距；太靠后的段收掉（无尽模式）
  update(d, frustum) {
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const k = this.chunks[i], gap = d < k.d0 ? k.d0 - d : d > k.d1 ? d - k.d1 : 0;
      const l = gap < 110 ? 0 : gap < 330 ? 1 : 2;
      if (l !== k.cur) { k.geo.setIndex(k.lod[l]); k.cur = l; }
      k.cast.visible = gap < 420;
      k.mesh.visible = !frustum || frustum.intersectsBox(k.near);
      if (this.c.endless && k.d1 < d - 1250) { this.drop(k); this.chunks.splice(i, 1); }
    }
  }
}
