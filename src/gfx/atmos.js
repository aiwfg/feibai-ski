// 大气散射：天空、太阳颜色、环境光、远处的雾都从这里算，所以颜色一定对得上。
// 同一套公式写了两份：GLSL 画天空贴图，JS 算太阳色和天光。
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BO = [0.65e-3, 1.881e-3, 0.085e-3];
const RG = 6360, RT = 6460, ALT = 2.3, MIE = 2.6e-3;

export const ATMOS_GLSL = /* glsl */`
const vec3 BR=vec3(5.802e-3,13.558e-3,33.1e-3); const vec3 BO=vec3(.65e-3,1.881e-3,.085e-3);
uniform float uMie;
float exitR(vec3 p, vec3 d, float R){ float b=dot(p,d), c=dot(p,p)-R*R, h=b*b-c; return h<0.?-1.:-b+sqrt(h); }
vec3 dens(float h){ h=max(h,0.); return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.)); }
vec3 ext(vec3 q){ return BR*q.x+vec3(uMie*1.11)*q.y+BO*q.z; }
vec3 sunT(vec3 p, vec3 s){
  float b=dot(p,s), c=dot(p,p)-6360.*6360., h=b*b-c; float block=1.;
  if(b<0.&&h>0.) return vec3(0.);
  float t=exitR(p,s,6460.), dt=t/10.; vec3 o=vec3(0.);
  for(int i=0;i<10;i++){ vec3 q=p+s*(float(i)+.5)*dt; o+=dens(length(q)-6360.)*dt; }
  return exp(-ext(o));
}
vec3 scatter(vec3 dir, vec3 sun){
  vec3 p=vec3(0.,6360.+${ALT.toFixed(2)},0.); float t=exitR(p,dir,6460.);
  float g0=dot(p,dir), hh=g0*g0-(dot(p,p)-6360.*6360.); if(g0<0.&&hh>0.) t=min(t,-g0-sqrt(hh));
  float mu=dot(dir,sun), g=.78; vec3 L=vec3(0.), o=vec3(0.); float pt=0.;
  float pr=.0596831*(1.+mu*mu), pm=.1193662*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  for(int i=0;i<28;i++){
    float a=(float(i)+1.)/28.; a=a*a; float nt=t*a, dt=nt-pt, m=pt+dt*.5; pt=nt;
    vec3 q=p+dir*m; float h=length(q)-6360.; vec3 r=dens(h); vec3 e=ext(r)*dt; vec3 T=exp(-(o+e*.5)); o+=e;
    vec3 st=sunT(q,sun); vec3 sR=BR*r.x, sM=vec3(uMie)*r.y;
    float up=clamp((dot(normalize(q),sun)+.12)/.5,0.,1.);
    L+=T*dt*(st*(sR*pr+sM*pm)+(sR+sM)*vec3(.030,.036,.044)*up*1.25);
  }
  return L;
}`;

const dens = (h) => { h = Math.max(h, 0); return [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)]; };
const exitR = (p, d, R) => { const b = p[0] * d[0] + p[1] * d[1] + p[2] * d[2], c = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - R * R, h = b * b - c; return h < 0 ? -1 : -b + Math.sqrt(h); };
const len = (p) => Math.hypot(p[0], p[1], p[2]);

export function sunTrans(p, s, mie = MIE) {
  const b = p[0] * s[0] + p[1] * s[1] + p[2] * s[2], h = b * b - (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - RG * RG);
  if (b < 0 && h > 0) return [0, 0, 0];
  const t = exitR(p, s, RT), n = 12, dt = t / n; let o0 = 0, o1 = 0, o2 = 0;
  for (let i = 0; i < n; i++) { const m = (i + 0.5) * dt, q = dens(len([p[0] + s[0] * m, p[1] + s[1] * m, p[2] + s[2] * m]) - RG); o0 += q[0] * dt; o1 += q[1] * dt; o2 += q[2] * dt; }
  return [0, 1, 2].map((c) => Math.exp(-(BR[c] * o0 + mie * 1.11 * o1 + BO[c] * o2)));
}

function scatter(dir, sun, mie) {
  const p = [0, RG + ALT, 0], L = [0, 0, 0], o = [0, 0, 0], n = 14, t = exitR(p, dir, RT);
  const mu = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2], g = 0.78;
  const pr = 0.0596831 * (1 + mu * mu), pm = (0.1193662 * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  let pt = 0;
  for (let i = 0; i < n; i++) {
    const a = ((i + 1) / n) ** 2, nt = t * a, dt = nt - pt, m = pt + dt / 2; pt = nt;
    const q = [dir[0] * m, p[1] + dir[1] * m, dir[2] * m], R = len(q), r = dens(R - RG), st = sunTrans(q, sun, mie);
    const up = Math.min(1, Math.max(0, ((q[0] * sun[0] + q[1] * sun[1] + q[2] * sun[2]) / R + 0.12) / 0.5));
    for (let c = 0; c < 3; c++) {
      const e = (BR[c] * r[0] + mie * 1.11 * r[1] + BO[c] * r[2]) * dt, T = Math.exp(-(o[c] + e / 2)); o[c] += e;
      const sR = BR[c] * r[0], sM = mie * r[1];
      L[c] += T * dt * (st[c] * (sR * pr + sM * pm) + (sR + sM) * [0.030, 0.036, 0.044][c] * up * 1.25);
    }
  }
  return L;
}

// 给定太阳方向，返回：直射光颜色、天光（朝上面收到的总量/π）、地平线平均色
export function lightFrom(sun, mie = MIE) {
  const p = [0, RG + ALT, 0], direct = sunTrans(p, sun, mie), sky = [0, 0, 0], hor = [0, 0, 0];
  let hw = 0;
  const NE = 5, NA = 8;
  for (let i = 0; i < NE; i++) {
    const s0 = (i + 0.5) / NE, y = Math.sqrt(s0), r = Math.sqrt(1 - y * y); // 余弦加权
    for (let j = 0; j < NA; j++) {
      const a = ((j + 0.5) / NA) * Math.PI * 2, c = scatter([Math.cos(a) * r, y, Math.sin(a) * r], sun, mie);
      for (let k = 0; k < 3; k++) sky[k] += c[k] / (NE * NA);
    }
  }
  for (let j = 0; j < NA; j++) { const a = ((j + 0.5) / NA) * Math.PI * 2, c = scatter([Math.cos(a) * 0.995, 0.1, Math.sin(a) * 0.995], sun, mie); hw++; for (let k = 0; k < 3; k++) hor[k] += c[k]; }
  return { direct, sky, hor: hor.map((v) => v / hw) };
}
export const MIE0 = MIE;
