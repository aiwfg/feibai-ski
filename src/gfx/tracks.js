// 雪痕：每块板一条，逐段记录真实宽度、深度、侧滑；整趟保留，终点航拍要用。
import * as THREE from 'three';
import { mat } from './env.js';
import { clamp } from '../core/mathx.js';
const F = 12, STEP = 0.28; // 每行 12 个数：位置3 半宽 | 横向3 深度 | 铲雪 堆雪侧 有效 里程
const VS = /* glsl */`
attribute vec4 a0,a1,a2,b0,b1,b2; varying vec3 vP,vT,vN; varying vec4 vI; varying vec3 vK; uniform float uPx, uFar, uCut;
void main(){ float t=position.y; vec4 p=mix(a0,b0,t), q=mix(a1,b1,t), r=mix(a2,b2,t); vec3 T=normalize(q.xyz); float hw=p.w;
  vec3 dirv=normalize(b0.xyz-a0.xyz+vec3(1e-5)); float dist=distance(cameraPosition,p.xyz); float minw=dist*uPx*uFar; minw*=1.+max(0.,hw-.05)*2.6; float wide=max(hw+.085,minw); float x=position.x*wide;
  vP=p.xyz+T*x; vN=normalize(cross(dirv,T)); if(vN.y<0.) vN=-vN; vP+=vN*(.012+dist*.0004); vT=T; vI=vec4(x*(hw+.085)/wide,hw,q.w,r.x); vK=vec3(r.w,r.y,min(1.,minw/(hw+.085)));
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); gl_Position.z-=.00006*gl_Position.w; if(a2.z*b2.z<.5||p.z>uCut) gl_Position=vec4(2.,2.,2.,1.); }`;
const FS = /* glsl */`
varying vec3 vP,vT,vN; varying vec4 vI; varying vec3 vK; uniform sampler2D uPowder; uniform float uGhost, uBoost;
void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN), T=normalize(vT); float x=vI.x, hw=vI.y, dp=vI.z, sk=vI.w, ax=abs(x);
  vec4 n=texture(uNoise,vP.xz*.9); float rag=(n.g-.5)*.030*(1.+sk); ax+=rag*.6;
  float wall=.022+.02*sk, fl=smoothstep(hw,hw-wall,ax); float side=x*vK.y>0.?1.25:.55; float b=(ax-hw-.026)/.034; float berm=exp(-b*b)*side*(.45+.9*n.b);
  float dist=distance(cameraPosition,vP); fl=mix(fl,smoothstep(hw+.085,hw+.02,abs(x)),uBoost*smoothstep(26.,90.,dist)); // 航拍：整条都算雪痕
  float cover=max(fl,min(1.,berm*1.4));
  // 刻痕的剖面坡度：壁面朝里，外侧堆着碎雪
  float sg=sign(x), dh=sg*(smoothstep(hw-wall*1.15,hw-wall*.5,ax)-smoothstep(hw-wall*.35,hw+.004,ax))*dp/wall*1.6; dh+=-sg*2.*b*exp(-b*b)*side*.62;
  vec3 pt=texture(uPowder,vP.xz/(.55+.5*sk)).rgb; vec2 q=(pt.xy*2.-1.); vec3 B=cross(N,T); float rough=.25+.9*sk*fl+.9*berm;
  // 板底压过的地方更光，侧滑时留下横向擦纹
  float scr=sin((vK.x*9.+x*3.+n.r*5.))*sk*.22*fl; vec3 nn=normalize(N-T*clamp(dh,-1.6,1.6)*(1.-vK.z*.65)+(T*q.x+B*(q.y+scr))*rough*.8);
  float ao=1.-fl*clamp(dp*7.,0.,.5)*(.55+.45*smoothstep(hw,hw-wall*2.5,ax)*-.6+.25); float sh=sunShadow(vP,N)*skierShadow(vP);
  // 低角度太阳照不进沟底：按沟深算壁面投影
  float sl=dot(uSun,T), el=max(.05,dot(uSun,N)); float csd=dp*abs(sl)/el; float into=sl>0.?hw-x:hw+x; float self=smoothstep(csd*.55,csd*1.05,into)+(1.-fl); sh*=mix(1.,clamp(self,0.,1.),fl*.92);
  vec3 c=shadeSnow(vec3(.885,.91,.945),nn,V,vP,sh,ao);
  float far=smoothstep(26.,90.,dist); c*=1.-far*fl*(.10+.10*uBoost)*(1.+sk*.4); c=mix(c,c*vec3(.26,.37,.62),far*fl*uBoost);
  gl_FragColor=vec4(haze(c,vP),clamp(cover*1.15,0.,1.)*mix(1.,.92,far)); }`;
export class Tracks {
  constructor(env, tex, max = 6200) {
    this.max = max; this.group = new THREE.Group(); this.u = { uPowder: { value: tex.powder }, uPx: { value: 0.001 }, uFar: { value: 0.8 }, uBoost: { value: 0 }, uGhost: { value: 0 }, uCut: { value: 1e9 } };
    this.mats = [false, true].map((n) => mat(env, { vertexShader: VS, fragmentShader: FS, uniforms: this.u, defines: n ? { NIGHT: 1, LAMPSH: 1 } : {}, transparent: true, depthWrite: false }));
    const base = new Float32Array([-1, 0, 0, -0.5, 0, 0, 0, 0, 0, 0.5, 0, 0, 1, 0, 0, -1, 1, 0, -0.5, 1, 0, 0, 1, 0, 0.5, 1, 0, 1, 1, 0]), ix = []; for (let i = 0; i < 4; i++) ix.push(i, i + 1, i + 5, i + 1, i + 6, i + 5);
    this.R = [0, 1, 2].map(() => { const d = new Float32Array((max + 1) * F), ib = new THREE.InstancedInterleavedBuffer(d, F).setUsage(THREE.DynamicDrawUsage), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setIndex(ix);
      ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); g.instanceCount = 0; const m = new THREE.Mesh(g, this.mats[0]); m.frustumCulled = false; m.renderOrder = 6; this.group.add(m); return { d, ib, g, m, n: 0, last: null, dist: 0, on: 0 }; });
  }
  view(aerial, from = -1e9) { this.u.uCut.value = -from; this.u.uFar.value = aerial ? 3.4 : 0.8; this.u.uBoost.value = aerial ? 1 : 0; } // 航拍时加粗加深，远看也认得出
  setNight(n) { for (const r of this.R) r.m.material = this.mats[n ? 1 : 0]; }
  reset() { for (const r of this.R) { r.n = 0; r.g.instanceCount = 0; r.last = null; r.dist = 0; r.lost = false; } this.pits = []; }
  row(r, a) {
    if (r.n >= this.max) { // 满了就丢掉最早的四分之一（只有无尽模式会遇到）
      const k = this.max >> 2; r.d.copyWithin(0, k * F, r.n * F); r.n -= k; r.ib.clearUpdateRanges(); r.ib.needsUpdate = true; r.full = true;
    }
    r.d.set(a, r.n * F); if (!r.full) r.ib.addUpdateRange(r.n * F, F); r.ib.needsUpdate = true; r.n++; r.g.instanceCount = Math.max(0, r.n - 1);
  }
  flush() { for (const r of this.R) { r.full = false; } }
  cut() { for (const r of this.R) { if (r.last && r.n) { const o = (r.n - 1) * F; r.d[o + 10] = 0; r.ib.addUpdateRange(o, F); r.ib.needsUpdate = true; } r.last = null; r.lost = true; } }
  // 摔倒时身体犁出的雪坑，宽窄不匀
  furrow(r, s, c, on) {
    if (!on) { if (r.last) { const o = (r.n - 1) * F; r.d[o + 10] = 0; r.ib.addUpdateRange(o, F); r.ib.needsUpdate = true; r.last = null; } return; }
    const x = s.x, d = s.d; if (r.last) { const m = Math.hypot(x - r.last[0], d - r.last[1]); if (m < 0.16) return; r.dist += m; }
    const hv = Math.hypot(s.vx, s.vd) || 1, mx = s.vx / hv, md = s.vd / hv, e = 0.35, tx = md, td = -mx, sy = (c.height(x + tx * e, d + td * e) - c.height(x - tx * e, d - td * e)) / (2 * e), q = 1 / Math.hypot(1, sy), k = Math.min(1, s.modeT / 1.05);
    const hw = (0.30 + 0.34 * Math.abs(Math.sin(k * 9)) + 0.18 * Math.random()) * Math.min(1, s.modeT * 9 + 0.35) * (1 - 0.7 * k * k); this.row(r, [x, c.height(x, d), -d, hw, tx * q, sy * q, -td * q, 0.10 + 0.10 * (1 - k), 1, Math.random() < 0.5 ? 1 : -1, 1, r.dist]); r.last = [x, d];
  }
  // skis: 两块板的位置和朝向；ground=false 表示腾空，雪痕断开
  add(s, skis, c, ground) {
    const hv = Math.hypot(s.vx, s.vd), sb = Math.min(1, Math.abs(Math.sin(s.slip))), off = s.offp;
    const fall = s.mode === 'fall'; if (fall) ground = false;
    this.R.forEach((r, i) => {
      if (i === 2) { this.furrow(r, s, c, fall); return; }
      const k = skis[i], x = k.p.x, d = -k.p.z; if (!ground) { if (r.last && !r.lost) { const o = (r.n - 1) * F; r.d[o + 10] = 0; r.ib.addUpdateRange(o, F); r.ib.needsUpdate = true; r.lost = true; } r.last = null; return; }
      if (r.last) { const m = Math.hypot(x - r.last[0], d - r.last[1]); if (m < STEP) return; r.dist += m; }
      const mx = hv > 0.5 ? s.vx / hv : Math.sin(s.yaw), md = hv > 0.5 ? s.vd / hv : Math.cos(s.yaw); // 横向 = 垂直于运动方向
      const y = c.height(x, d), tx = md, td = -mx, e = 0.3, yl = c.height(x + tx * e, d + td * e), yr = c.height(x - tx * e, d - td * e); let sy = (yl - yr) / (2 * e); const q = 1 / Math.hypot(1, sy);
      const hw = 0.040 + 0.5 * Math.min(1.0, sb * 1.05 + s.brake * 0.55) + off * 0.05, skid = clamp(sb * 2.2 + s.brake, 0, 1), depth = 0.020 + 0.022 * Math.abs(s.steer) + 0.02 * skid + off * 0.10 + s.squash * 0.05;
      this.row(r, [x, y, -d, hw, tx * q, sy * q, -td * q, depth, skid, s.yawRate >= 0 ? -1 : 1, 1, r.dist]); r.last = [x, d]; r.lost = false;
    });
  }
}
