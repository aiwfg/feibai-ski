// 扬雪：板刃铲起的雪雾和雪粒。粒子在 CPU 上走，受风阻和重力，逆光时发亮。
import * as THREE from 'three';
import { mat } from './env.js';
import { clamp } from '../core/mathx.js';
const N = 1100, F = 8;
const VS = /* glsl */`
attribute vec4 iA, iB; varying vec2 vUv; varying vec4 vC; varying vec3 vP; varying float vL; 
void main(){ float age=iB.x, sz=iA.w, kind=iB.y, sd=iB.z; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  float a=sd*6.283+age*(sd-.5)*2.; vec2 q=vec2(cos(a)*position.x-sin(a)*position.y,sin(a)*position.x+cos(a)*position.y); vP=iA.xyz+(r*q.x+u*q.y)*sz; vUv=position.xy; vC=vec4(age,kind,sd,iB.w);
  vec3 s=(uMA*vec4(iA.xyz+uSun*.1,1.)).xyz; vL=(s.x>.01&&s.x<.99&&s.y>.01&&s.y<.99)?texture(uShA,vec3(s.xy,s.z)):1.; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if(age>=1.||sz<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
const FS = /* glsl */`
varying vec2 vUv; varying vec4 vC; varying vec3 vP; varying float vL; uniform vec4 uGr, uBody; uniform highp sampler2D uDepth; uniform vec4 uPj; // uPj：1/缓冲宽高、近、远
void main(){ float r=length(vUv)*2.; float a; if(r>1.) discard;
  float dz=texture(uDepth,gl_FragCoord.xy*uPj.xy).r, zs=uPj.z*uPj.w/(uPj.w-dz*(uPj.w-uPj.z)), zp=-(viewMatrix*vec4(vP,1.)).z, gap=zs-zp; if(gap<=0.) discard; // 和场景深度比，被挡住的不画，贴近物体的地方变淡
  vec3 V=normalize(vP-cameraPosition); float mu=dot(V,uSun);
  if(vC.y<.5){ float n=texture(uNoise,vUv*.10+vC.z*7.).g*.6+texture(uNoise,vUv*.23+vC.z*3.+vC.x*.05).g*.5; a=smoothstep(1.,.0,r+(n-.55)*.8)*smoothstep(.25,.85,n+.2); a*=vC.w*smoothstep(0.,.06,vC.x)*pow(1.-vC.x,1.6); }
  else a=smoothstep(1.,.55,r)*vC.w*(1.-vC.x*vC.x);
  float ph=.74+.6*pow(max(mu,0.),2.)+3.4*pow(max(mu,0.),14.); vec3 l; vec3 lamp=lampLight(vP,vec3(0.,1.,0.),.9,l); vec3 sv=(viewMatrix*vec4(uSun,0.)).xyz; float a0=vC.z*6.283+vC.x*(vC.z-.5)*2.; vec2 q=vec2(cos(a0)*vUv.x-sin(a0)*vUv.y,sin(a0)*vUv.x+cos(a0)*vUv.y)*2.; float nd=dot(vec3(q,sqrt(max(0.,1.-r*r))),sv); float vol=mix(1.,.56+.70*nd,step(vC.y,.5)); // 雪团有受光面和背光面
  vec3 c=vec3(.94,.96,.985)*(uSunC*ph*vL*.92*max(.50,vol)+uSkyC*mix(1.,.98+.16*vol,step(vC.y,.5))+lamp*(.95+.9*pow(max(dot(V,l),0.),4.)));
  a*=smoothstep(1.6,4.6,distance(vP,cameraPosition)); if(vC.y<.5) a*=smoothstep(-.03,.17,dot(vP,uGr.xyz)-uGr.w); /* 贴地处渐隐，不会被雪面切出硬边 */
  if(vC.y<.5&&uBody.w>0.){ // 挡在镜头和人之间的雪雾淡掉，只留脚边的
    vec3 A=uBody.xyz-cameraPosition, w=vP-cameraPosition; float La=length(A), t=dot(w,A)/La, rr=length(w-A/La*t), h=dot(vP,uGr.xyz)-uGr.w; float keep=max(smoothstep(.35,1.15,rr),smoothstep(.60,.20,h)*.55); a*=mix(1.,keep,uBody.w*step(t,La+.5)); }
  a*=vC.y<.5?smoothstep(0.,.16,gap):1.; if(a<.004) discard; gl_FragColor=vec4(haze(c,vP)*a,a); }`;
export class Spray {
  constructor(env) {
    this.a = new Float32Array(N * F); this.v = new Float32Array(N * 5); this.i = 0; this.acc = 0; this.depth = { value: null }; this.pj = { value: new THREE.Vector4(1, 1, 0.12, 60000) }; this.gr = { value: new THREE.Vector4(0, 1, 0, -1e9) }; this.body = env.u.uBody; this.shed = 2;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ib = new THREE.InstancedInterleavedBuffer(this.a, F).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.ib, 4, 4)); g.instanceCount = N;
    this.mats = [false, true].map((n) => { const m = mat(env, { vertexShader: `precision highp sampler2DShadow; uniform vec3 uSun; uniform mat4 uMA; uniform sampler2DShadow uShA;\n${VS}`, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uDepth: this.depth, uPj: this.pj, uGr: this.gr, uBody: this.body }, defines: n ? { NIGHT: 1 } : {} }); return m; });
    this.mesh = new THREE.Mesh(g, this.mats[0]); this.mesh.frustumCulled = false; this.mesh.renderOrder = 60; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.reset();
  }
  setNight(n) { this.mesh.material = this.mats[n ? 1 : 0]; }
  reset() { for (let i = 0; i < N; i++) this.a[i * F + 4] = 1; this.ib.needsUpdate = true; }
  emit(x, y, z, vx, vy, vz, size, life, kind, alpha, grow) { const i = this.i; this.i = (i + 1) % N; this.a.set([x, y, z, size, 0, kind, Math.random(), alpha], i * F); this.v.set([vx, vy, vz, 1 / life, grow], i * 5); }
  // 树枝上的雪落下来
  tree(x, y, z, s, n = 16) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.random() * 1.3 * s, k = Math.random(); this.emit(x + Math.cos(a) * r, y + (1.2 + 4.2 * k) * s, z + Math.sin(a) * r, Math.cos(a) * 0.3, -0.6 - k, Math.sin(a) * 0.3, i % 3 ? 0.25 + 0.4 * k : 0.03, 1.1 + 0.8 * k, i % 3 ? 0 : 1, i % 3 ? 0.42 : 0.9, i % 3 ? 0.7 : 0); } }
  // 落地、摔倒时一次喷出一团
  burst(x, y, z, vx, vz, n, p) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.random(), k = Math.random(); this.emit(x + Math.cos(a) * r * 0.5, y + 0.05, z + Math.sin(a) * r * 0.5, vx * (0.2 + 0.4 * k) + Math.cos(a) * 2.6 * p * r, 0.6 + 2.8 * p * Math.random(), vz * (0.2 + 0.4 * k) + Math.sin(a) * 2.6 * p * r, i % 3 ? 0.28 + 0.4 * k : 0.018 + 0.02 * k, i % 3 ? 0.6 + 0.7 * k : 0.7, i % 3 ? 0 : 1, i % 3 ? 0.42 * p : 0.9, i % 3 ? 1.5 : 0); } }
  update(s, skis, dt, gx = 0, gd = 0, gy = s.y) {
    const nl = 1 / Math.hypot(gx, 1, gd); this.gr.value.set(-gx * nl, nl, gd * nl, (-gx * s.x + gy - gd * s.d) * nl);
    let n = 0; const a = this.a, v = this.v, g = Math.exp(-2.6 * dt), gk = Math.exp(-0.5 * dt);
    for (let i = 0; i < N; i++) { const o = i * F, q = i * 5; if (a[o + 4] >= 1) continue; n++; const c = a[o + 5] > 0.5, f = c ? gk : g; a[o + 4] = Math.min(1, a[o + 4] + v[q + 3] * dt); v[q] *= f; v[q + 2] *= f; v[q + 1] = v[q + 1] * f - (c ? 9 : 1.5) * dt; a[o] += v[q] * dt; a[o + 1] += v[q + 1] * dt; a[o + 2] += v[q + 2] * dt; a[o + 3] += v[q + 4] * dt * (c ? 0 : 1 - a[o + 4] * 0.6); }
    if (s.mode === 'fall') { // 翻滚时一路带起雪
      this.acc += (1 - s.modeT / 1.05) * 230 * dt; while (this.acc > 1) { this.acc--; const k = Math.random(), a = Math.random() * 6.283, big = Math.random() < 0.7; this.emit(s.x + Math.cos(a) * 0.4, s.y + 0.15, -s.d + Math.sin(a) * 0.4, s.vx * 0.5 + Math.cos(a) * 1.8, 0.8 + 2.2 * Math.random(), -s.vd * 0.5 + Math.sin(a) * 1.8, big ? 0.3 + 0.35 * k : 0.02 + 0.025 * k, 0.5 + 0.6 * k, big ? 0 : 1, big ? 0.5 : 0.95, big ? 1.3 : 0); }
    }
    if (s.mode === 'ski' && !s.air) {
      const hv = Math.hypot(s.vx, s.vd), kick = clamp(s.skid, 0, 1), carve = Math.abs(s.steer) * clamp(hv / 16, 0, 1), sp = clamp((hv - 5) / 14, 0, 1);
      let rate = (kick * kick * 360 + carve * 290 + s.offp * 160) * sp + clamp((hv - 14) / 12, 0, 1) * 60; this.acc += rate * dt; const out = s.yawRate > 0 ? -1 : 1, br = s.brake;
      const fx = s.vx / (hv || 1), fz = -s.vd / (hv || 1), rx = -fz, rz = fx; // 右手方向
      while (this.acc > 1) { this.acc--; const k = Math.random(), outer = Math.random() < 0.72, sk = skis[outer ? (out > 0 ? 1 : 0) : (Math.random() < 0.5 ? 0 : 1)], along = (Math.random() - 0.62) * 1.5, pw = Math.min(1.25, kick * 0.7 + carve * 0.85 + br * 0.5);
        const lat = out * (0.8 + 5.2 * pw * Math.random()) * (1 - br * 0.92) + br * (Math.random() - 0.5) * 7, fwd = hv * (0.30 + 0.22 * k) + br * hv * (0.30 + 0.62 * Math.random()), up = (0.7 + (1.5 + 3.8 * pw) * Math.random() * (0.35 + 0.65 * sp)) * (1 - 0.55 * br), chunk = Math.random() < 0.24;
        const px = sk.p.x + sk.f.x * along + (Math.random() - 0.5) * 0.12, pz = sk.p.z + sk.f.z * along + (Math.random() - 0.5) * 0.12, py = sk.p.y + sk.f.y * along + 0.03;
        if (chunk) this.emit(px, py, pz, fx * fwd * 1.15 + rx * lat * 1.25, up * 1.35, fz * fwd * 1.15 + rz * lat * 1.25, 0.012 + 0.022 * k, 0.45 + 0.4 * k, 1, 0.9, 0);
        else this.emit(px, py, pz, fx * fwd + rx * lat, up, fz * fwd + rz * lat, 0.20 + 0.30 * k + 0.26 * pw, (0.42 + 0.55 * k) * (1 - 0.12 * br), 0, clamp(0.28 + 0.50 * pw + s.offp * 0.25, 0, 0.8) * (1 - 0.05 * br), 0.9 + 1.5 * pw); }
    }
    this.alive = n > 0; this.ib.needsUpdate = true;
  }
}
