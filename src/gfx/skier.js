// 滑雪的人：蒙皮网格 + 按物理状态实时解算的姿势（重心、双腿、双臂都用两段反解）。
import * as THREE from 'three';
import { mat } from './env.js';
import { clamp, damp, lerp, smooth, wrapPi } from '../core/mathx.js';
import { FALL_TIME } from '../core/physics.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const t1 = V(), t2 = V(), t3 = V(), t4 = V();

function frame(m, o, dir, hint) { // Y 轴沿骨头，Z 轴尽量靠近 hint
  const y = t1.copy(dir).normalize(), x = t2.crossVectors(y, hint).normalize(), z = t3.crossVectors(x, y);
  return m.makeBasis(x, y, z).setPosition(o);
}
// 两段反解：返回中间关节
function mid(out, a, c, l1, l2, pole) {
  const d = t1.subVectors(c, a); let L = d.length(); const M = (l1 + l2) * 0.9985; if (L > M) { c.copy(a).addScaledVector(d, M / L); L = M; d.subVectors(c, a); }
  d.normalize(); const k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(1e-6, l1 * l1 - k * k));
  const p = t2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); return out.copy(a).addScaledVector(d, k).addScaledVector(p, h);
}

const SKIN = /* glsl */`
attribute vec4 aN; attribute vec4 aI, aW; uniform mat4 uBones[17]; varying vec3 vP, vN, vR; varying float vMat;
void main(){ ivec4 i=ivec4(aI+.5); vec4 w=aW/255.; mat4 m=uBones[i.x]*w.x+uBones[i.y]*w.y+uBones[i.z]*w.z+uBones[i.w]*w.w;
  vec4 p=m*vec4(position,1.); vP=p.xyz; vN=mat3(m)*(aN.xyz/127.); vR=position; vMat=aN.w; gl_Position=projectionMatrix*viewMatrix*p; }`;

const FS = /* glsl */`
varying vec3 vP, vN, vR; varying float vMat; uniform float uSnowOn;
float line(float v, float w){ float f=fwidth(v)+1e-5; return 1.-smoothstep(w-f,w+f,abs(v)); }
void main(){
  int m=int(vMat+.5); vec3 N=normalize(vN), V=normalize(cameraPosition-vP), R=vR; float ax=abs(R.x);
  vec3 alb=vec3(.5); float rough=.8, spec=.04, sheen=0.;
  vec4 n1=texture(uNoise,R.xy*1.9+R.z*1.3), n2=texture(uNoise,R.zy*3.1+R.x);
  if(m==0){ // 夹克：正红，肩部深红，腋下和侧面炭灰，后背一道浅色反光条
    alb=vec3(.60,.036,.034); float y=R.y; float arm=smoothstep(.215,.235,ax);
    float yoke=smoothstep(-.004,.004,y-(1.300-.10*ax-.05*arm)); alb=mix(alb,vec3(.36,.018,.022),yoke);
    float side=smoothstep(.150,.156,ax)*(1.-smoothstep(1.235,1.245,y+ax*.4))*(1.-arm); alb=mix(alb,vec3(.050,.053,.060),side);
    float cuff=smoothstep(.93,.925,y)*arm; alb=mix(alb,vec3(.05,.053,.06),cuff); float hem=smoothstep(.832,.829,y)*(1.-arm); alb=mix(alb,vec3(.05,.053,.06),hem);
    float seam=line(y-(1.300-.10*ax-.05*arm),.0022)+line(ax-.153,.0016)*(1.-arm)*step(y,1.2)+line(R.x,.0016)*step(R.z,0.)+line(y-.985,.0014)*(1.-arm);
    alb*=1.-.55*clamp(seam,0.,1.); float refl=line(y-(1.286-.10*ax-.05*arm),.0055); alb=mix(alb,vec3(.72),refl); spec=mix(.04,.12,refl);
    N=normalize(N+(vec3(n1.r,n1.g,n1.b)-.5)*.16+(n2.rgb-.5)*.10); rough=.62; sheen=.30;
  } else if(m==1){ alb=vec3(.030,.034,.043); float k=line(ax-.137-.02,.004)*step(R.z,.2); alb=mix(alb,vec3(.42,.03,.03),smoothstep(.0,.004,.006-abs(ax-(.205-.03*(R.y-.5))))*step(.15,R.y)); N=normalize(N+(n1.rgb-.5)*.18+(n2.rgb-.5)*.1); rough=.7; sheen=.3; }
  else if(m==2){ alb=vec3(.022,.024,.028); N=normalize(N+(n2.rgb-.5)*.25); rough=.7; sheen=.2; }
  else if(m==3){ alb=mix(vec3(.62,.63,.65),vec3(.035),step(R.y,.03)+smoothstep(.10,.104,R.y)*step(R.z,.03)); rough=.28; spec=.05; }
  else if(m==4){ alb=vec3(.045,.049,.056); float st=smoothstep(.022,.0215,ax); alb=mix(alb,vec3(.60,.036,.034),st*step(R.y,1.75)); rough=.33; spec=.05; }
  else if(m==5){ alb=vec3(.02,.012,.01); rough=.05; spec=.35; }
  else if(m==6){ alb=vec3(.035,.037,.042); rough=.6; }
  else if(m==7){ alb=vec3(.028,.030,.036); rough=.9; sheen=.3; }
  else if(m==8){ float s=(R.z+.8)/1.7; float c=ax-.165; float z=R.z+.05, az=abs(z); alb=vec3(.018,.020,.026); alb=mix(alb,vec3(.70,.030,.026),step(.26,az)*step(az,.70)); float dg=z*1.0+c*2.6; alb=mix(alb,vec3(.86),step(.0,.012-abs(az+c*.9*sign(z)-.29))+step(.0,.010-abs(az+c*.9*sign(z)-.66))); alb=mix(alb,vec3(.95,.45,.02),step(.84,az)); if(vN.y<-.3) alb=vec3(.03); rough=.22; spec=.05; }
  else if(m==9){ alb=vec3(.52,.32,.24); }
  else if(m==10){ alb=vec3(.05,.052,.06); if(fract(R.y*0.+length(R-vec3(0.))*3.)>.86) alb=vec3(.6,.036,.034); rough=.3; spec=.06; }
  else { alb=vec3(.035); rough=.5; }
  float hug=smoothstep(.0,.55,vP.y); 
  float nl=dot(N,uSun), sh=sunShadow(vP+N*.02,N); { vec3 s=(uMS*vec4(vP+N*.022+uSun*.02,1.)).xyz; if(inside(s)) sh*=pcf(uShS,s,1.6,ign(gl_FragCoord.xy)*6.28); }
  vec3 ld; vec3 lamp=lampLight(vP,N,.1,ld); vec3 amb=mix(uGndC,uSkyC,N.y*.5+.5)*(.55+.45*smoothstep(-.6,.6,N.y+.4));
  float fr=pow(1.-max(dot(N,V),0.),5.); vec3 c=alb*(uSunC*max(0.,(nl+.08)/1.08)*sh+amb+lamp);
  c+=alb*sheen*pow(1.-max(dot(N,V),0.),2.5)*(amb*1.6+uSunC*sh*.35);
  vec3 H=normalize(V+uSun); float a=rough*rough, nh=max(dot(N,H),0.), D=a*a/(PI*pow(nh*nh*(a*a-1.)+1.,2.)); c+=uSunC*PI*min(D,40.)*(spec+(1.-spec)*fr*.5)*.25*max(nl,0.)*sh/max(.25,rough+.25);
  vec3 rf=reflect(-V,N); vec3 env=rf.y>0.?skyAt(rf):uGndC*.9; c+=env*(spec+(1.-rough)*fr*.8)*(1.-rough*.7);
  vec3 Hl=normalize(V+ld); c+=lamp*pow(max(dot(N,Hl),0.),mix(90.,8.,rough))*(1.-rough)*1.2*mix(1.,.07,smoothstep(.40,.58,rough));
  gl_FragColor=vec4(haze(c,vP),1.);
}`;

export class Skier {
  constructor(env, A) {
    const J = A.skierJ, b = A.skierB, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), n = J.nv; let o = 0;
    const q = new Int16Array(buf, o, n * 3); o += n * 6; const P = new Float32Array(n * 3); for (let i = 0; i < P.length; i++) P[i] = (q[i] / 32767) * 2.2;
    const N = new Int8Array(buf.slice(o, o + n * 4)); o += n * 4; const I = new Uint8Array(buf.slice(o, o + n * 4)); o += n * 4; const W = new Uint8Array(buf.slice(o, o + n * 4)); o += n * 4; const T = new Uint16Array(buf.slice(o, o + J.nt * 6));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 4)); g.setAttribute('aI', new THREE.BufferAttribute(I, 4)); g.setAttribute('aW', new THREE.BufferAttribute(W, 4)); g.setIndex(new THREE.BufferAttribute(T, 1));
    this.J = J.bones; this.ix = Object.fromEntries(J.bones.map((k, i) => [k.n, i]));
    this.M = J.bones.map(() => new THREE.Matrix4()); this.inv = J.bones.map((k) => { const h = V(...k.h), t = V(...k.t); return frame(new THREE.Matrix4(), h, V().subVectors(t, h), this.hint(k.n)).invert(); });
    this.len = J.bones.map((k) => V(...k.h).distanceTo(V(...k.t)));
    this.uB = { value: this.M };
    const mk = (night) => mat(env, { vertexShader: SKIN, fragmentShader: FS, uniforms: { uBones: this.uB, uSnowOn: { value: 0 } }, defines: night ? { NIGHT: 1 } : {}, side: THREE.DoubleSide });
    this.mats = [mk(false), mk(true)]; this.mesh = new THREE.Mesh(g, this.mats[0]); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.cast = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uBones: this.uB }, vertexShader: 'precision highp float;\n' + SKIN, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 })); this.cast.frustumCulled = false;
    this.p = {}; this.tips = [V(), V()]; this.skis = [{ p: V(), f: V(), u: V() }, { p: V(), f: V(), u: V() }]; this.center = V(); this.reset();
  }
  setNight(n) { this.mesh.material = this.mats[n ? 1 : 0]; }
  hint(n) { if (n.startsWith('arm') || n.startsWith('fore')) return V(0, 0, 1); if (n.startsWith('foot')) return V(0, 1, 0); return V(0, 0, -1); }
  reset() { this.p = { lie: 0, bside: 1, lean: 0, h: 0.76, pitch: 0.5, tuck: 0, brake: 0, air: 0, twist: 0, squash: 0, ys: null, plant: [0, 0], side: 0, w: 0, wide: 0, up: V(0, 1, 0) }; }

  // s: 物理状态（已插值）；gx,gd: 雪面梯度；fall: 下坡方向
  pose(s, gx, gd, fall, dt, time) {
    const p = this.p, hv = Math.hypot(s.vx, s.vd), falling = s.mode === 'fall', k = falling ? clamp(s.modeT / FALL_TIME, 0, 1) : 0;
    const lat = clamp((hv * s.yawRate) / 9.8, -2.2, 2.2), air = s.air ? 1 : 0;
    p.lean = damp(p.lean, air || falling ? 0 : Math.atan(lat) * 0.66 + s.slip * s.brake * 0.35, 9, dt);
    p.tuck = damp(p.tuck, s.tuck, 6, dt); p.brake = damp(p.brake, air ? 0 : s.brake, 9, dt); p.air = damp(p.air, air && s.airT > 0.05 ? 1 : 0, air ? 10 : 14, dt); p.squash = damp(p.squash, s.squash, s.squash > p.squash ? 30 : 7, dt);
    p.twist = damp(p.twist, falling || air ? 0 : clamp(wrapPi(fall - s.yaw), -1.3, 1.3) * 0.55, 7, dt);
    // 过坑包：上身高度平滑，腿去适应雪面
    if (p.ys === null || Math.abs(p.ys - s.y) > 1.2) p.ys = s.y; p.ys = damp(p.ys + s.vy * dt * 0.55, s.y, 13, dt); const soak = clamp(p.ys - s.y, -0.16, 0.10) * (1 - p.air);
    // 换刃前点杖
    const dir = s.steer > 0.25 ? 1 : s.steer < -0.25 ? -1 : 0; if (dir && dir !== p.side) { if (hv > 5 && !air && p.tuck < 0.4) p.plant[dir > 0 ? 1 : 0] = 1; p.side = dir; } else if (!dir && Math.abs(s.steer) < 0.05) p.side = 0;
    p.plant[0] = Math.max(0, p.plant[0] - dt * 2.6); p.plant[1] = Math.max(0, p.plant[1] - dt * 2.6);
    p.w += dt * (2 + hv * 0.12); const breathe = Math.sin(p.w * 1.7) * 0.006, jitter = Math.sin(time * 23) * 0.004 * smooth(10, 25, hv) * (1 - p.air);

    // 根坐标系：前 = 雪板方向，上 = 雪面法线（腾空时慢慢回正）
    const nrm = V(-gx, 1, gd).normalize(); p.up.lerp(air ? V(0, 1, 0).lerp(nrm, 0.45) : nrm, 1 - Math.exp(-(air ? 3 : 18) * dt)).normalize();
    const f0 = V(Math.sin(s.yaw), 0, -Math.cos(s.yaw)); if (falling) f0.set(Math.sin(s.fallYaw ?? s.yaw), 0, -Math.cos(s.fallYaw ?? s.yaw));
    const up = p.up.clone(), F = f0.clone().addScaledVector(up, -f0.dot(up)).normalize(), R = V().crossVectors(F, up).normalize();
    // 急刹：两块板一起横过来，板刃卡进坡里；上身仍朝着坡下
    if (p.brake < 0.08) p.bside = Math.sign(s.steer) || Math.sign(s.yawRate * 10 | 0) || p.bside || 1; const cut = p.bside * 1.16 * smooth(0.05, 0.85, p.brake) * smooth(1.5, 6, hv) - s.slip * p.brake * 0.6;
    { const f1 = F.clone().multiplyScalar(Math.cos(cut)).addScaledVector(R, Math.sin(cut)); R.multiplyScalar(Math.cos(cut)).addScaledVector(F, -Math.sin(cut)); F.copy(f1); } const O = V(s.x, s.y, -s.d);
    let lean = p.lean * (1 - 0.6 * Math.min(1, Math.abs(cut))) + p.bside * 0.42 * Math.min(1, Math.abs(cut)); const cL = Math.cos(lean), sL = Math.sin(lean);
    let hh = 0.605 + breathe; hh = lerp(hh, 0.375, p.tuck); hh = lerp(hh, 0.55, p.brake); hh = lerp(hh, 0.40, p.air); hh -= Math.abs(sL) * 0.07 + p.squash * 0.26; hh = clamp(hh + soak, 0.34, 0.80);
    const liftFeet = p.air * 0.24; const W = (x, y, z) => O.clone().addScaledVector(R, x).addScaledVector(up, y).addScaledVector(F, z);
    // 摔倒：整个人绕身体翻滚，四肢散开，最后收回来站起
    let roll = null, flail = 0; p.lie = falling ? damp(p.lie, s.stay ? 1 : 0, 8, dt) : 0;
    if (falling) { const e = smooth(0, 0.92, k); roll = new THREE.Quaternion().setFromAxisAngle(R, -e * Math.PI * 2).multiply(new THREE.Quaternion().setFromAxisAngle(F, Math.sin(k * Math.PI) * 1.1)); flail = Math.sin(Math.min(1, k * 1.05) * Math.PI);
      // 爬不起来的：侧身倒在雪里，四肢摊着，不会站直
      if (p.lie > 0.001) { roll.slerp(new THREE.Quaternion().setFromAxisAngle(F, 1.42).multiply(new THREE.Quaternion().setFromAxisAngle(R, -0.25)), p.lie); flail = lerp(flail, 0.62, p.lie); }
      hh = lerp(0.72, 0.42, flail); }

    const upB = V().addScaledVector(up, cL).addScaledVector(R, sL).normalize();
    const back = 0.03 + p.brake * 0.05 + (hh < 0.72 ? (0.72 - hh) * 0.66 : 0); // 蹲得越低，臀部越靠后
    const pelvis = O.clone().addScaledVector(upB, hh + 0.165 + liftFeet).addScaledVector(F, -back - 0.02);
    // 躯干：前倾 + 反弓 + 上身朝坡下
    let pit = 0.66; pit = lerp(pit, 1.42, p.tuck); pit = lerp(pit, 0.42, p.brake); pit = lerp(pit, 0.80, p.air); pit += p.squash * 0.35 + flail * 0.4;
    const tl = lean * 0.42, tw = p.twist - cut * 0.80, upT = V().addScaledVector(up, Math.cos(tl)).addScaledVector(R, Math.sin(tl)).normalize();
    const Ft = F.clone().multiplyScalar(Math.cos(tw)).addScaledVector(R, Math.sin(tw)).normalize(), spineAt = (a) => V().addScaledVector(upT, Math.cos(a)).addScaledVector(Ft, Math.sin(a)).normalize();
    const L = this.len, X = this.ix, dP = V().addScaledVector(upB, 0.75).addScaledVector(upT, 0.25).applyAxisAngle(R, -pit * 0.42).normalize(), dS = spineAt(pit * 0.78), dC = spineAt(pit * 1.02);
    const j = {}; j.pelvis = pelvis; j.spine = pelvis.clone().addScaledVector(dP, L[X.pelvis]); j.chest = j.spine.clone().addScaledVector(dS, L[X.spine]); j.neck = j.chest.clone().addScaledVector(dC, L[X.chest]);
    const look = pit * lerp(0.42, 0.18, p.tuck) - 0.05, dN = spineAt(lerp(pit * 0.8, 0.95, p.tuck)), dH = spineAt(look); j.head = j.neck.clone().addScaledVector(dN, L[X.neck]);
    const Rt = V().crossVectors(Ft, upT).normalize(), fC = V().crossVectors(dC, Rt).normalize(); // 胸口朝向
    const B = {}; const set = (n, o, d, h) => { B[n] = [o, d, h]; };
    const fwdOf = (d, r) => V().crossVectors(r, d).normalize();
    const Fh = Ft.clone().lerp(F, 0.25).applyAxisAngle(upT, 0).normalize(), Rh = V().crossVectors(Fh, upT).normalize();
    set('pelvis', j.pelvis, dP, V().crossVectors(dP, R)); set('spine', j.spine, dS, V().crossVectors(dS, Rt)); set('chest', j.chest, dC, fC); set('neck', j.neck, dN, V().crossVectors(dN, Rh)); set('head', j.head, dH, V().crossVectors(dH, Rh)); void fwdOf;

    for (const sd of [-1, 1]) {
      const K = sd < 0 ? 'L' : 'R', inside = Math.sign(lean) === sd ? 1 : 0, al = Math.abs(sL);
      // —— 腿 ——
      const stance = 0.175 + 0.05 * p.brake + 0.03 * p.air + 0.03 * al - 0.02 * p.tuck; const edge = lean * 1.05, uS = V().addScaledVector(up, Math.cos(edge)).addScaledVector(R, Math.sin(edge)).normalize();
      let fw = F.clone(); const wedge = 0; fw.applyAxisAngle(up, wedge * sd); if (p.air > 0.02) { fw.addScaledVector(up, 0.10 * p.air).normalize(); uS.addScaledVector(F, -0.10 * p.air).normalize(); }
      const lead = (inside ? 0.09 : -0.04) * al * 1.4 + sd * 0.0; const sole = W(sd * stance, 0.056 * Math.cos(edge) + Math.abs(Math.sin(edge)) * 0.05 + liftFeet + jitter * sd, lead);
      if (flail) { sole.addScaledVector(R, sd * 0.16 * flail).addScaledVector(up, 0.10 * flail * (sd > 0 ? 1.4 : 0.4)); fw.applyAxisAngle(up, sd * 0.5 * flail).applyAxisAngle(R, 0.5 * flail * sd); uS.applyAxisAngle(R, 0.5 * flail * sd); }
      const Rs = V().crossVectors(fw, uS).normalize(), uf = V().crossVectors(Rs, fw).normalize(); const ankle = sole.clone().addScaledVector(uf, 0.10).addScaledVector(fw, -0.055);
      const hip = pelvis.clone().addScaledVector(dP, -0.02).addScaledVector(R, sd * 0.095 * cL).addScaledVector(up, -sd * 0.095 * sL);
      const knee = V(), pole = F.clone().addScaledVector(R, sd * -0.10 + sL * 0.30).addScaledVector(up, 0.15); mid(knee, hip, ankle, L[X['thigh' + K]], L[X['shin' + K]], pole);
      set('thigh' + K, hip, V().subVectors(knee, hip), pole.clone()); set('shin' + K, knee, V().subVectors(ankle, knee), pole.clone());
      const fd = V().addScaledVector(fw, 0.175).addScaledVector(uf, -0.07).normalize(); set('foot' + K, ankle, fd, uf.clone());
      const sk = this.skis[sd < 0 ? 0 : 1]; sk.p.copy(sole).addScaledVector(uf, -0.056); sk.f.copy(fw); sk.u.copy(uf);
      // —— 手臂和雪杖 ——
      const sho = j.chest.clone().addScaledVector(dC, 0.145).addScaledVector(Rt, sd * 0.180).addScaledVector(fC, -0.0);
      const pl = Math.sin(p.plant[sd < 0 ? 0 : 1] * Math.PI), H = V(); // 相对肩膀的手位：前、侧、上
      let hf = 0.33, hs = 0.15, hu = -0.32; const ins = inside * al; hf += 0.02 * ins; hu -= 0.05 * ins; hs += 0.05 * (1 - inside) * al; hu += 0.05 * (1 - inside) * al;
      hf = lerp(hf, 0.46, p.tuck); hs = lerp(hs, -0.10, p.tuck); hu = lerp(hu, -0.13, p.tuck);
      hf = lerp(hf, 0.34, p.brake); hs = lerp(hs, 0.27, p.brake); hu = lerp(hu, -0.20, p.brake); hf = lerp(hf, 0.30, p.air); hs = lerp(hs, 0.34, p.air); hu = lerp(hu, -0.10 + 0.04 * Math.sin(time * 5 + sd), p.air);
      hf += pl * 0.12; hu += pl * 0.06; hs = lerp(hs, 0.10, pl); hu -= p.squash * 0.12; hu += Math.sin(p.w * 1.3 + sd) * 0.008;
      const fA = Ft, uA = upT; H.copy(sho).addScaledVector(fA, hf).addScaledVector(Rt, sd * hs).addScaledVector(uA, hu);
      if (flail) H.addScaledVector(Rt, sd * 0.25 * flail).addScaledVector(uA, (0.35 + 0.3 * sd) * flail).addScaledVector(fA, -0.2 * flail);
      const el = V(), ep = V().addScaledVector(uA, -0.75).addScaledVector(Rt, sd * lerp(0.75, 0.55, p.tuck)).addScaledVector(fA, -0.35); mid(el, sho, H, L[X['arm' + K]], L[X['fore' + K]], ep);
      set('arm' + K, sho, V().subVectors(el, sho), ep.clone()); const fdv = V().subVectors(H, el).normalize(); set('fore' + K, el, fdv, ep.clone());
      // 杖尖指向：平时斜向后下，俯身时夹在腋下朝后，点杖时插到前面
      const pd = V().addScaledVector(up, -0.62).addScaledVector(F, -0.76).addScaledVector(R, sd * 0.16);
      pd.lerp(V().addScaledVector(up, 0.02).addScaledVector(F, -1).addScaledVector(R, sd * 0.10), p.tuck); pd.lerp(V().addScaledVector(up, -0.70).addScaledVector(F, -0.45).addScaledVector(R, sd * 0.45), Math.max(p.brake * 0.8, p.air * 0.7)); pd.lerp(V().addScaledVector(up, -1).addScaledVector(F, 0.22).addScaledVector(R, sd * 0.10), pl); if (flail) pd.addScaledVector(R, sd * flail).addScaledVector(up, 0.6 * flail);
      pd.normalize(); const top = pd.clone().negate(), hd = fdv.clone().addScaledVector(top, -fdv.dot(top)).normalize(); set('hand' + K, H, hd, top);
      this.tips[sd < 0 ? 0 : 1].copy(H).addScaledVector(hd, 0.078).addScaledVector(pd, 1.12);
    }
    const pivot = O.clone().addScaledVector(up, 0.55), T = new THREE.Matrix4(), rm = new THREE.Matrix4(); if (roll) rm.makeTranslation(pivot.x - up.x * 0.33 * p.lie, pivot.y - up.y * 0.33 * p.lie, pivot.z - up.z * 0.33 * p.lie).multiply(new THREE.Matrix4().makeRotationFromQuaternion(roll)).multiply(T.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    this.J.forEach((b, i) => { const q = B[b.n]; frame(this.M[i], q[0], q[1], q[2]).multiply(this.inv[i]); if (roll) this.M[i].premultiply(rm); });
    if (roll) for (const q of this.skis) { q.p.applyMatrix4(rm); q.f.applyQuaternion(roll); q.u.applyQuaternion(roll); }
    this.center.copy(pelvis);
  }
}
