// 模拟真人：反应慢 0.15 到 0.25 秒，每次按键有最短时间，会瞄偏，偏多了才按、差不多就松手。
import { wrapPi, rng } from '../src/core/mathx.js'; import { NET_H } from '../src/core/course.js';
export const STYLES = {
  '一般·不按↑': { rt: 0.25, noise: 0.15, on: 0.13, off: 0.03, tuck: 0, max: 22, min: 0.1 },
  '一般·一直按↑': { rt: 0.25, noise: 0.15, on: 0.13, off: 0.03, tuck: 1, max: 22, min: 0.1 },
  '熟手·一直按↑': { rt: 0.19, noise: 0.08, on: 0.09, off: 0.02, tuck: 1, max: 28, min: 0.07 },
  '高手·一直按↑': { rt: 0.15, noise: 0.05, on: 0.07, off: 0.015, tuck: 1, max: 31, min: 0.05, ahead: 1 },
};
export class Human {
  constructor(c, st, seed) { this.c = c; this.p = typeof st === 'string' ? STYLES[st] : st; this.R = rng(seed); this.q = []; this.inp = { steer: 0, brake: false, tuck: false, jump: false }; this.hold = 0; this.g = -1; this.bias = 0; this.dir = 0; }
  update(s, dt) {
    const p = this.p, R = this.R, c = this.c; this.q.push([s.t, s.x, s.d, s.yaw, s.yawRate, s.vx, s.vd, s.speed, s.air, s.mode]); while (this.q.length > 1 && this.q[1][0] <= s.t - p.rt) this.q.shift(); // 看到的是一小会儿之前的画面
    const [t0, x0, d0, yaw0, yr, vx, vd, v, air, mode] = this.q[0], lag = Math.min(p.rt, s.t - t0); if ((this.hold -= dt) > 0) return this.inp;
    if (mode !== 'ski') { this.inp.steer = this.dir = 0; this.inp.brake = this.inp.tuck = false; return this.inp; }
    const x = x0 + vx * lag * 0.85, d = d0 + vd * lag * 0.85, yaw = yaw0 + yr * lag * 0.7; let i = Math.max(0, this.g); while (i < c.gates.length && c.gates[i].d < d + 1.5) i++; if (i !== this.g) { this.g = i; this.bias = (R() + R() - 1) * 2 * p.noise; }
    const g = c.gates[i], h = c.gates[i + 1]; let tx = g ? g.x + (this.bias * g.w) / 2 : c.cx(d + 40); const dist = Math.max(4, (g ? g.d : d + 40) - d); if (g && h && p.ahead) tx += Math.max(-1, Math.min(1, (h.x - g.x) / 14)) * g.w * 0.22; // 高手会借下一道门的角度
    let want = Math.atan2(tx - x, dist), dodge = 0; const L = Math.max(10, v * 1.3); // 前面有东西就绕开
    for (let k = 0; k <= L; k += 10) for (const o of c.near(d + k)) { const dd = o.d - d; if (dd < 1 || dd > L) continue; const off = x + Math.tan(Math.max(-1.2, Math.min(1.2, want))) * dd - o.x, safe = o.r + 1.2; if (Math.abs(off) < safe) { const a = Math.atan2(o.x + (off >= 0 ? safe : -safe) - x, dd); if (!dodge || Math.abs(a - want) > Math.abs(dodge)) dodge = a - want; } } want += dodge;
    const err = wrapPi(want - yaw), of = Math.abs(wrapPi(want - Math.atan2(vx, vd))); let st = this.dir; if (st && err * st < p.off) st = 0; if (!st && Math.abs(err) > p.on) st = Math.sign(err); this.dir = st; this.inp.steer = air ? 0 : st;
    this.inp.brake = !air && (v > p.max || (of > 0.5 && v > 13 && dist < v * 1.5)); this.inp.tuck = !!p.tuck && !this.inp.brake; this.hold = p.min + R() * 0.03; return this.inp;
  }
}
// 每一步都查：没有穿进障碍，也没有从网里穿过去
export function guard(c) { let side = 0, last = 0; return (s) => { let e = ''; if (s.mode === 'lift') { side = 0; last = 0; return e; } for (const o of c.near(s.d)) if (s.y < o.y + o.h && Math.hypot(s.x - o.x, s.d - o.d) < o.r * 0.9) e = '穿' + o.type; const n = c.netSide(s.d); if (n) { const nx = c.netX(s.d, n), g = n * (s.x - nx), low = s.y < c.height(nx, s.d) + NET_H; if (side === n && low && last < 0 && g > 0.75) e = '穿网'; if (side !== n || !low || g < -0.3) last = g; side = n; } else side = 0; return e; }; }
