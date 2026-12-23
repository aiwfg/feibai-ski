// 雪道：由种子生成，每次完全一样。追光是无限长的，边滑边往前生成。
// 坐标：x 向右，d 向下坡（three.js 里 z = -d），y 向上，单位米。
import { clamp, lerp, smooth, noise2, rng, hash2, TAU } from './mathx.js';

// 每米一行的参数表
const CH = 9;
export const C_H = 0, C_G = 1, C_CX = 2, C_HW = 3, C_SL = 4, C_SR = 5, C_BOWL = 6, C_MOG = 7, C_BANK = 8;
export const PRE = 1200; // 起点上方也有地形
const BUCKET = 10;
export const NET_OFF = 1.9, NET_H = 1.45; // 护网离道边的距离、网高（米）

// 关键帧：[距离, 坡度°, 半宽, 弯幅, 弯长, 左侧坡, 右侧坡, 碗形, 坑包, 树密度]
// 侧坡是斜率：正数向上抬，负数往下落
export const COURSES = {
  chenguang: {
    id: 'chenguang', name: '晨光', level: '入门', seed: 1107, length: 1040,
    keys: [
      [0, 11, 16, 3, 270, 0.14, -0.12, 1, 0, 0.25],
      [120, 11.5, 15, 13, 260, 0.2, -0.16, 1, 0, 0.35],
      [420, 13, 14, 17, 240, 0.26, -0.1, 1, 0, 0.5],
      [700, 11, 15, 16, 250, 0.1, 0.18, 1, 0, 0.6],
      [900, 12, 15, 10, 270, 0.18, -0.12, 1, 0, 0.5],
      [1040, 9, 17, 4, 270, 0.12, 0.1, 1, 0, 0.4],
    ],
    gate: { first: 60, gap: [56, 66], width: 9, offset: 0.35 },
    kicker: { every: [230, 280], first: 236, h: [0.6, 0.8], len: 9, w: 7 },
    inner: 0,
    lift: { side: 1, d0: 90, d1: 1000 }, spots: [['cabin', 330, -1, 15], ['cat', 560, 1, 7], ['sign', 24, 1, 1.6], ['sign', 610, -1, 1.6], ['cabin', 1085, 1, 13]],
  },
  lindao: {
    id: 'lindao', name: '林道', level: '进阶', seed: 2219, length: 1420,
    keys: [
      [0, 13, 12, 3, 190, 0.12, 0.1, 0.5, 0, 0.9],
      [90, 15, 9.5, 15, 180, 0.2, -0.12, 0.5, 0, 1.3],
      [420, 17, 9, 18, 165, 0.26, -0.2, 0.4, 0, 1.6],
      [700, 14, 9.5, 15, 175, -0.1, 0.24, 0.4, 0.5, 1.5],
      [980, 18, 9, 18, 165, 0.28, -0.2, 0.4, 0, 1.6],
      [1250, 16, 9.5, 14, 180, 0.2, 0.15, 0.4, 0.4, 1.4],
      [1420, 11, 13, 4, 200, 0.12, 0.1, 0.6, 0, 0.9],
    ],
    gate: { first: 55, gap: [48, 56], width: 7, offset: 0.4 },
    kicker: { every: [95, 135], first: 120, h: [0.8, 1.15], len: 8.5, w: 5.5 },
    inner: 0.3,
    lift: { side: -1, d0: 520, d1: 1240 }, spots: [['cabin', 250, 1, 13], ['sign', 22, -1, 1.6], ['sign', 700, 1, 1.6], ['cat', 1000, 1, 6.5], ['cabin', 1465, -1, 13]],
  },
  yechang: {
    id: 'yechang', name: '夜场', level: '困难', seed: 3331, length: 1720,
    keys: [
      [0, 15, 10, 3, 180, 0.12, -0.14, 0.2, 0, 0.7],
      [100, 19, 8.5, 13, 170, 0.25, -0.25, 0.3, 0, 1.0],
      [380, 24, 8, 15, 165, 0.2, -0.3, 0.2, 0.7, 1.0],
      [560, 18, 6.2, 11, 175, -0.4, -0.45, 0.1, 0, 0.5],
      [760, 26, 7.5, 14, 170, 0.15, -0.35, 0.2, 0, 0.9],
      [1000, 20, 8, 15, 160, 0.28, -0.2, 0.2, 0.8, 1.1],
      [1200, 17, 6, 11, 170, -0.45, -0.4, 0.1, 0, 0.5],
      [1420, 25, 8, 14, 170, 0.25, -0.2, 0.2, 0.3, 1.0],
      [1720, 12, 11, 4, 190, 0.12, 0.1, 0.5, 0, 0.6],
    ],
    gate: { first: 50, gap: [46, 54], width: 6, offset: 0.35 },
    kicker: { every: [170, 220], first: 180, h: [0.9, 1.25], len: 8, w: 5 },
    inner: 0.25,
    lamps: { first: 6, gap: 34 }, spots: [['cat', 300, 1, 6], ['cabin', 660, 1, 12], ['sign', 20, 1, 1.6], ['sign', 1180, -1, 1.6], ['cabin', 1770, -1, 13]],
  },
};

// 追光：参数是距离的连续函数，越往后越陡、越窄、树越密
export function zhuiguangSpec(seed) {
  const W = (d, l, k) => noise2(d / l, k, seed + 900);
  return {
    id: 'zhuiguang', name: '追光', level: '无尽', seed, length: Infinity,
    keyFn(d) {
      const p = smooth(0, 3200, Math.max(0, d)); // 难度 0..1
      const calm = smooth(0, 120, d);
      return [d,
        lerp(11.5, 23, p) + 3 * W(d, 210, 1.5) * calm,
        lerp(14.5, 7.2, p) + 1.1 * W(d, 170, 2.5),
        calm * (lerp(12, 15, p) + 4 * W(d, 330, 3.5)),
        lerp(240, 165, p),
        0.05 + 0.3 * W(d, 260, 4.5), -0.02 + 0.3 * W(d, 290, 5.5),
        lerp(1, 0.2, p),
        0.8 * smooth(0.25, 0.6, W(d, 190, 6.5)) * smooth(500, 900, d),
        lerp(0.45, 1.5, p) + 0.25 * W(d, 230, 7.5)];
    },
    gateFn(d) {
      const p = smooth(0, 3200, d);
      return { gap: [lerp(54, 45, p), lerp(62, 52, p)], width: lerp(9, 5.6, p), offset: 0.38 };
    },
    gate: { first: 60 },
    kicker: { every: [120, 190], first: 190, h: [0.75, 1.15], len: 8.5, w: 5.6 },
    innerFn: (d) => 0.32 * smooth(250, 2400, d),
  };
}

function keyAt(spec, d) {
  if (spec.keyFn) return spec.keyFn(d);
  const keys = spec.keys, n = keys.length;
  if (d <= keys[0][0]) return keys[0];
  if (d >= keys[n - 1][0]) return keys[n - 1];
  let i = 1;
  while (keys[i][0] < d) i++;
  const a = keys[i - 1], b = keys[i], t = smooth(a[0], b[0], d);
  return a.map((v, k) => lerp(v, b[k], t));
}

export class Course {
  constructor(spec) {
    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name;
    this.seed = spec.seed;
    this.length = spec.length;
    this.endless = spec.length === Infinity;
    this.r = new Float64Array(CH); // row() 的临时结果
    this.T = new Float64Array(CH * 2048);
    this.n = 0;
    this.phase = 0;
    this.gates = []; this.kickers = []; this.obstacles = []; this.poles = [];
    this.buckets = new Map(); this.kickBuckets = new Map();
    this.gR = rng(spec.seed * 7 + 1); this.gNext = spec.gate.first;
    this.kR = rng(spec.seed * 13 + 5); this.kNext = spec.kicker ? spec.kicker.first : Infinity;
    this.netC = new Map(); this.spots = []; this.lamps = []; this.lift = null; this.sNext = 420;
    this.cell = -14;
    this.lineP = null;
    this.built = 0;
    this.end = this.endless ? Infinity : spec.length + 420; // 终点后仍有地形和树
    this.ensure(this.endless ? 900 : this.end);
  }

  // 保证 d 之前的内容都已生成
  ensure(d) {
    if (d <= this.built) return false;
    if (!this.endless) d = this.end;
    this.growTable(this.endless ? d + 3300 : this.end + 2600);
    if (!this.lineP) this.lineP = [[-60, this.cx(-60)], [0, this.cx(0)]];
    this.growSpots(d + 40);
    this.growGates(d + 260);
    this.growKickers(d + 120);
    this.growObstacles(d);
    this.built = d;
    return true;
  }

  growTable(dMax) {
    const { spec, seed } = this, length = this.length;
    const n = Math.ceil(dMax) + PRE + 4;
    if (n <= this.n) return;
    if (n * CH > this.T.length) {
      const t = new Float64Array(Math.max(n * CH, this.T.length * 2));
      t.set(this.T); this.T = t;
    }
    const T = this.T;
    if (this.n === 0) {
      // 让 d=0 处中线正好是 x=0、高度是 0
      const k0 = keyAt(spec, 0);
      this.phase = (-PRE / k0[4]) * TAU;
      this.x0 = k0[3] * 0.45 * noise2(0, 9.1, seed);
      this.hAcc = 0; this.gPrev = null;
    }
    const from = this.n;
    for (let i = from; i < n; i++) {
      const d = i - PRE, k = keyAt(spec, d);
      // 坡度加一点缓急变化；冲线后放平，让人自然停下
      let deg = k[1] * (1 + 0.16 * noise2(d / 46, 3.3, seed));
      if (d > length + 10) deg = lerp(deg, 3, smooth(length + 10, length + 110, d));
      if (d > length + 420) deg = lerp(3, 14, smooth(length + 420, length + 700, d)); // 山腰外继续下沉进山谷
      if (d < -20) deg = lerp(deg, 6, smooth(-20, -110, d)); // 出发台后面较平
      if (d < -240) deg = lerp(6, -13, smooth(-240, -520, d)); // 再往后翻过山头
      const g = Math.tan((deg * Math.PI) / 180);
      if (this.gPrev !== null) this.hAcc -= (g + this.gPrev) / 2;
      this.gPrev = g;
      const o = i * CH;
      T[o + C_H] = this.hAcc;
      T[o + C_G] = g;
      T[o + C_CX] = k[3] * Math.sin(this.phase) + k[3] * 0.45 * noise2(d / 150, 9.1, seed) - this.x0;
      T[o + C_HW] = k[2] * (1 + 0.06 * noise2(d / 40, 5.7, seed));
      T[o + C_SL] = k[5]; T[o + C_SR] = k[6];
      T[o + C_BOWL] = k[7]; T[o + C_MOG] = k[8];
      T[o + C_BANK] = 0;
      this.phase += TAU / k[4];
    }
    if (from === 0) {
      const h0 = T[PRE * CH + C_H];
      for (let i = 0; i < n; i++) T[i * CH + C_H] -= h0;
      this.hAcc -= h0;
    }
    this.n = n;
    // 弯道向内侧微微倾斜，曲率取 9 米窗口；末尾 9 行留到下次补
    for (let i = Math.max(9, from - 10); i < n - 9; i++) {
      const c2 = (T[(i - 9) * CH + C_CX] - 2 * T[i * CH + C_CX] + T[(i + 9) * CH + C_CX]) / 81;
      T[i * CH + C_BANK] = clamp(c2 * 3.2, -0.09, 0.09);
    }
  }

  // 取 d 处的整行参数（Catmull-Rom，一阶连续）
  row(d, out = this.r) {
    const f = clamp(d + PRE, 1, this.n - 3);
    const i = Math.floor(f), t = f - i, t2 = t * t, t3 = t2 * t;
    const w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1;
    const w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2;
    const T = this.T, o = i * CH;
    for (let c = 0; c < CH; c++) {
      out[c] = T[o - CH + c] * w0 + T[o + c] * w1 + T[o + CH + c] * w2 + T[o + 2 * CH + c] * w3;
    }
    return out;
  }
  cx(d) { return this.row(d)[C_CX]; }
  halfW(d) { return this.row(d)[C_HW]; }
  grade(d) { return this.row(d)[C_G]; }
  center(d) { return (this.cx(d + 1) - this.cx(d - 1)) / 2; } // 中线方向 dx/dd

  // 大地形：不含雪坎和坑包。自动回正和镜头用它，免得被小起伏带偏
  base(x, d) {
    const r = this.row(d);
    const u = x - r[C_CX], a = Math.abs(u), hw = r[C_HW];
    let y = r[C_H];
    const e = a < hw ? a / hw : 1;
    y += r[C_BOWL] * 0.028 * hw * e * e;                 // 浅碗，把人往中间带
    y -= r[C_BANK] * clamp(u, -hw - 4, hw + 4);           // 弯道内倾
    const out = a - hw, seed = this.seed;
    if (out > 0) {
      const s = u < 0 ? r[C_SL] : r[C_SR];
      // 侧坡：先缓后陡，150 米外逐渐收平，交给大尺度山形
      const k = out < 190 ? out - 9 * (1 - Math.exp(-out / 9)) : 181;
      const far = out > 110 ? 110 + 60 * (1 - Math.exp(-(out - 110) / 60)) : out;
      y += s * Math.min(k, far) * 1.25;
      if (out < 15) { const m = out / 2.4; y += 0.24 * m * m * Math.exp(2 - 2 * m); } // 道边软雪埂
      if (out > 25) {
        const w = smooth(25, 420, out);
        y += w * (70 * noise2(x / 520, d / 520, seed + 21) + 26 * noise2(x / 190, d / 190, seed + 22));
        y += smooth(25, 120, out) * 4.5 * noise2(x / 62, d / 62, seed + 23);
        if (out > 700) y -= (out - 700) * 0.42 * smooth(700, 2000, out); // 远处落进谷底
      }
    }
    const off = smooth(-3, 12, out);
    y += noise2(x / 24, d / 24, seed + 11) * (0.22 + 1.3 * off);
    if (off > 0) y += noise2(x / 8.5, d / 8.5, seed + 12) * 0.34 * off;
    return y;
  }

  // 真正踩到的雪面
  height(x, d) {
    let y = this.base(x, d);
    const r = this.r, mog = r[C_MOG]; // base 刚填好这一行
    if (mog > 0.01) {
      const m = mog * smooth(r[C_HW], r[C_HW] - 2.5, Math.abs(x - r[C_CX]));
      if (m > 0) y += m * 0.2 * Math.sin((x * TAU) / 6.4 + Math.sin(d / 5) * 0.6) * Math.sin((d * TAU) / 8.2);
    }
    return y + this.kickerLift(x, d);
  }

  kickerLift(x, d) {
    const list = this.kickBuckets.get(Math.floor(d / BUCKET));
    if (!list) return 0;
    let y = 0;
    for (const k of list) {
      const side = smooth(k.w / 2 + 0.9, k.w / 2 - 0.3, Math.abs(x - k.x));
      if (side <= 0) continue;
      const s = (d - (k.d - k.len)) / k.len;
      if (s <= 0) continue;
      if (s <= 1) y = Math.max(y, k.h * side * Math.pow(s, 1.7));
      else y = Math.max(y, k.h * side * (1 - smooth(0, 0.9, d - k.d)));
    }
    return y;
  }

  // 梯度 (dy/dx, dy/dd)
  grad(x, d, out, big = false) {
    const e = big ? 1.2 : 0.22, f = big ? this.base : this.height;
    out[0] = (f.call(this, x + e, d) - f.call(this, x - e, d)) / (2 * e);
    out[1] = (f.call(this, x, d + e) - f.call(this, x, d - e)) / (2 * e);
    return out;
  }

  // 弯道外侧的护网，每 2 米一格：-1 左边有网，1 右边有网，0 没有。物理和画面都问这里
  netRaw(i) { const d = i * 2 + 1; if (d < 12 || d > this.length - 8) return 0; const b = this.cx(d - 14) - 2 * this.cx(d) + this.cx(d + 14); return Math.abs(b) > 1.5 ? -Math.sign(b) : 0; }
  netSide(d) {
    const i = Math.floor(d / 2); let v = this.netC.get(i); if (v !== undefined) return v; v = this.netRaw(i);
    if (v) { let a = 0, b = 0; while (a < 6 && this.netRaw(i - a - 1) === v) a++; while (b < 6 && this.netRaw(i + b + 1) === v) b++; if (a + b < 5) v = 0; } // 不到 12 米的零碎网不要
    this.netC.set(i, v); return v;
  }
  netX(d, side) { const r = this.row(d); return r[C_CX] + side * (r[C_HW] + NET_OFF); }

  // 雪场设施。会撞上的（灯杆、塔架、木屋、压雪车）登记为障碍
  growSpots(dMax) {
    const { spec, length } = this, R = (i, k) => hash2(i, k, this.seed + 71);
    const solid = (type, x, d, r, h) => { const o = { type, x, d, r, h, s: 1, v: 0, y: this.base(x, d), i: this.obstacles.length }; this.obstacles.push(o); const b = Math.floor(d / BUCKET); if (!this.buckets.has(b)) this.buckets.set(b, []); this.buckets.get(b).push(o); return o; };
    const spot = (t, d, side, off) => { if (t === 'sign' && this.netSide(d) === side) off = 2.6; const x = this.cx(d) + side * (this.halfW(d) + off); this.spots.push({ t, x, d, side, y: this.base(x, d) }); if (t === 'cabin') solid('cabin', x, d, 4.6, 6); if (t === 'cat') solid('cat', x, d, 2.3, 3); };
    if (!this.endless) {
      if (this.spotsDone) return; this.spotsDone = true;
      for (const q of spec.spots || []) spot(...q);
      if (spec.lamps) for (let d = spec.lamps.first, i = 0; d < length + 90; d += spec.lamps.gap, i++) { const side = i % 2 ? 1 : -1, x = this.cx(d) + side * (this.halfW(d) + (this.netSide(d) === side ? 3.1 : 1.7)); const o = solid('post', x, d, 0.14, 11); this.lamps.push({ x, d, side, y: o.y }); }
      if (spec.lift) { const { side, d0, d1 } = spec.lift; let m = -1e9; for (let d = d0 - 20; d < d1 + 20; d += 4) m = Math.max(m, side * this.cx(d) + this.halfW(d)); const x = side * (m + 11), T = []; const n = Math.round((d1 - d0) / 62); for (let i = 0; i <= n; i++) { const d = d0 + ((d1 - d0) * i) / n; const o = solid('post', x, d, 0.4, 11); T.push({ x, d, y: o.y }); } this.lift = { x, d0, d1, side, T }; }
      return;
    }
    while (this.sNext < dMax) { const i = this.spots.length, k = R(i, 1), side = R(i, 2) < 0.5 ? -1 : 1; spot(k < 0.4 ? 'cabin' : k < 0.7 ? 'cat' : 'sign', this.sNext, side, k < 0.4 ? 14 : k < 0.7 ? 6.5 : 1.6); this.sNext += 330 + R(i, 3) * 260; }
  }
  // 设施周围不长树
  blocked(x, d) {
    if (this.lift && Math.abs(x - this.lift.x) < 5.5 && d > this.lift.d0 - 14 && d < this.lift.d1 + 14) return true;
    for (const q of this.spots) if (Math.abs(q.d - d) < 12 && Math.hypot(q.x - x, q.d - d) < (q.t === 'cabin' ? 10 : q.t === 'cat' ? 6 : 2.5)) return true;
    for (const q of this.lamps) if (Math.abs(q.d - d) < 3 && Math.hypot(q.x - x, q.d - d) < 2.6) return true;
    return false;
  }

  growGates(dMax) {
    const { spec, length } = this, R = this.gR;
    const stop = Math.min(dMax, length - 35);
    while (this.gNext < stop) {
      const d = this.gNext, G = spec.gateFn ? spec.gateFn(d) : spec.gate;
      const cx = this.cx(d), hw = this.halfW(d);
      // 门放在弯道内侧一点，走弯心最顺
      const c2 = this.cx(d - 9) - 2 * cx + this.cx(d + 9);
      const room = Math.max(0, hw - G.width / 2 - 1.2);
      const off = clamp(c2 * 1.2 + (R() * 2 - 1) * 0.5, -1, 1) * room * G.offset;
      const g = { i: this.gates.length, d, x: cx + off, w: G.width };
      this.gates.push(g);
      this.lineP.push([g.d, g.x]);
      this.gNext += lerp(G.gap[0], G.gap[1], R());
    }
    if (!this.endless && !this.lineDone) {
      this.lineDone = true;
      for (const d of [length, length + 60, this.end]) this.lineP.push([d, this.cx(d)]);
    }
  }

  // 理想路线：穿过每道门的光滑曲线。障碍物都避开它，所以永远有路可走
  lineX(d) {
    const P = this.lineP;
    let lo = 0, hi = P.length - 1;
    if (d <= P[0][0]) return P[0][1];
    if (d >= P[hi][0]) return P[hi][1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] <= d) lo = m; else hi = m; }
    const tan = (i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    };
    const [d0, x0] = P[lo], [d1, x1] = P[hi], h = d1 - d0, t = (d - d0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * x0 + (t3 - 2 * t2 + t) * h * tan(lo) + (-2 * t3 + 3 * t2) * x1 + (t3 - t2) * h * tan(hi);
  }

  // 两门之间的直线，新手多半这么走
  chordX(d) { const P = this.lineP; let i = 1; while (i < P.length - 1 && P[i][0] < d) i++; const [d0, x0] = P[i - 1], [d1, x1] = P[i]; return x0 + ((x1 - x0) * clamp(d - d0, 0, d1 - d0)) / (d1 - d0); }

  growKickers(dMax) {
    const K = this.spec.kicker, R = this.kR;
    if (!K) return;
    while (this.kNext < Math.min(dMax, this.length - 80)) {
      // 雪坎离门远一点，免得腾空时看不清门；也尽量放在直的地方
      let best = this.kNext, score = -1e9;
      for (let t = this.kNext; t < this.kNext + 54; t += 2) {
        let g = 99; // 过门之后马上起跳，落地离下一道门还有余地
        for (let i = this.gates.length - 1; i >= 0 && this.gates[i].d > t - 80; i--) {
          const q = this.gates[i].d - t;
          g = Math.min(g, q > 0 ? q * 0.72 : (-q - K.len) * 2.4);
        }
        const curve = Math.abs(this.cx(t - 9) - 2 * this.cx(t) + this.cx(t + 9));
        const s = Math.min(g, 30) - curve * 4;
        if (s > score) { score = s; best = t; }
      }
      const hw = this.halfW(best), cx = this.cx(best), side = R() < 0.5 ? -1 : 1;
      const x = clamp(this.lineX(best) + side * R() * 2.2, cx - hw + K.w / 2, cx + hw - K.w / 2);
      const k = { d: best, x, w: K.w, len: K.len, h: lerp(K.h[0], K.h[1], R()) };
      this.kickers.push(k);
      for (let b = Math.floor((k.d - k.len) / BUCKET); b <= Math.floor((k.d + 1) / BUCKET); b++) {
        if (!this.kickBuckets.has(b)) this.kickBuckets.set(b, []);
        this.kickBuckets.get(b).push(k);
      }
      this.kNext = best + lerp(K.every[0], K.every[1], R());
    }
  }

  growObstacles(dMax) {
    const { spec, seed, length } = this;
    const put = (o) => {
      o.y = this.base(o.x, o.d);
      o.i = this.obstacles.length;
      this.obstacles.push(o);
      const b = Math.floor(o.d / BUCKET);
      if (!this.buckets.has(b)) this.buckets.set(b, []);
      this.buckets.get(b).push(o);
    };
    const crowded = (x, d, gap) => {
      const b = Math.floor(d / BUCKET);
      for (let k = b - 1; k <= b + 1; k++)
        for (const o of this.buckets.get(k) || []) if (Math.hypot(o.x - x, o.d - d) < gap) return true;
      return false;
    };
    for (; this.cell * BUCKET < dMax - 10; this.cell++) {
      const cell = this.cell, R = rng((hash2(cell, 77, seed) * 4294967296) >>> 0);
      const mid = cell * BUCKET, dens = keyAt(spec, mid)[9];
      // 雪道外的树：成片生长，留出林间空地
      const n = Math.floor(dens * 15 + R());
      for (let i = 0; i < n; i++) {
        const d = mid + R() * BUCKET, cx = this.cx(d), hw = this.halfW(d);
        const side = R() < 0.5 ? -1 : 1;
        const out = 2.2 + Math.pow(R(), dens > 0.8 ? 1.7 : 1.25) * 78; // 林子越密，越贴着雪道
        const x = cx + side * (hw + out), kind = R(), s = 0.62 + R() * R() * 0.95;
        if (noise2(x / 34, d / 34, seed + 31) < 0.35 - dens * 0.62) continue;
        if (out < 4.2 && this.netSide(d) === side) continue; // 网后留出弯的余地
        if (crowded(x, d, 2.1 + s) || this.blocked(x, d)) continue;
        if (kind < 0.93) put({ type: 'tree', x, d, r: 0.3 * s + 0.05, h: 13 * s, s, v: Math.floor(R() * 4096) });
        else { const q = 0.7 + R() * 1.1; put({ type: 'rock', x, d, r: q, h: q * 0.9, s: q, v: Math.floor(R() * 4096) }); }
      }
      // 雪道里的障碍：离理想路线、也离两门之间的直线 5 米以上，真人瞄不准也躲得开；不挡雪坎的起跳和落地
      const Q = rng((hash2(cell, 78, seed) * 4294967296) >>> 0);
      const inner = spec.innerFn ? spec.innerFn(mid) : spec.inner;
      if (mid > 70 && mid < length - 50 && Q() < inner) {
        const d = mid + Q() * BUCKET, cx = this.cx(d), hw = this.halfW(d);
        const x = cx + (Q() * 2 - 1) * (hw - 0.6), lx = this.lineX(d), sx = this.chordX(d);
        const nearGate = this.gates.some((g) => Math.abs(g.d - d) < 9);
        const nearKick = this.kickers.some((k) => d > k.d - k.len - 14 && d < k.d + 40 && Math.abs(x - k.x) < k.w / 2 + 2.4);
        if (Math.abs(x - lx) > 6 && Math.abs(x - sx) > 6 && !nearGate && !nearKick && !crowded(x, d, 5)) {
          if (Q() < 0.55) { const s = 0.5 + Q() * 0.3; put({ type: 'tree', x, d, r: 0.3 * s + 0.05, h: 13 * s, s, v: Math.floor(Q() * 4096) }); }
          else { const q = 0.6 + Q() * 0.5; put({ type: 'rock', x, d, r: q, h: q * 0.9, s: q, v: Math.floor(Q() * 4096) }); }
        }
      }
    }
  }

  // d 附近的障碍（前后各一格）
  near(d) {
    const b = Math.floor(d / BUCKET), out = [];
    for (let k = b - 1; k <= b + 1; k++) { const l = this.buckets.get(k); if (l) for (const o of l) out.push(o); }
    return out;
  }
}

export const makeCourse = (id, seed = 5501) => new Course(id === 'zhuiguang' ? zhuiguangSpec(seed) : COURSES[id]);
