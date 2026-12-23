// 真人极限：node tests/limit.mjs 雪道 [搜多少种滑法]
// 真人按键条件下（有延迟、每次按住和松开都有最短时间）能滑多快：记熟路线的熟练玩家，随机搜滑法参数，取最好的。
import { makeCourse } from '../src/core/course.js'; import { Run, MEDALS } from '../src/core/run.js'; import { DT } from '../src/core/physics.js'; import { wrapPi, rng } from '../src/core/mathx.js';
const id = process.argv[2] || 'chenguang', N = +process.argv[3] || 110; let bad = 0; const C = makeCourse(id);
function play(P, seed) {
  const R = rng(seed), r = new Run(C), q = []; let hold = 0, dir = 0, brake = false, t = 0, spinAt = null, sw = 0; const inp = { steer: 0, brake: false, tuck: false, jump: false }; let wob = 0, wt = 0;
  while (!r.finished && t < 260) {
    const s = r.s; q.push([s.t, s.x, s.d, s.yaw, s.yawRate, s.vx, s.vd, s.speed]); while (q.length > 1 && q[1][0] <= s.t - P.rt) q.shift(); inp.jump = false;
    if ((wt -= DT) < 0) { wt = 0.6; wob = (R() + R() - 1) * P.noise; } // 瞄准不会每次都一样准
    if (s.mode !== 'ski') { inp.steer = 0; inp.brake = false; dir = 0; }
    else if (s.air) { inp.steer = 0; dir = 0; if (P.spin && s.popped && s.airT > 0.06 && spinAt === null) spinAt = 1; if (P.spin && spinAt) { const left = 6.283 - Math.abs(s.spin); inp.steer = left > 0.9 ? 1 : 0; } }
    else { spinAt = null; if ((hold -= DT) <= 0) {
        const [t0, x0, d0, yaw0, yr, vx, vd, v] = q[0], lag = Math.min(P.rt, s.t - t0), x = x0 + vx * lag, d = d0 + vd * lag, yaw = yaw0 + yr * lag * P.pred; const L = P.l0 + v * P.l1, want = Math.atan2(C.lineX(d + L) + wob - x, L), err = wrapPi(want - yaw) - yr * P.damp; const old = dir;
        if (dir && err * dir < P.off) dir = 0; if (!dir && Math.abs(err) > P.on) dir = Math.sign(err); let bend = 0; for (let k = 8; k < v * 2.2; k += 6) { const a = Math.atan2(C.lineX(d + k + 6) - C.lineX(d + k), 6), b = Math.atan2(C.lineX(d + k) - C.lineX(d + k - 6), 6); bend = Math.max(bend, Math.abs(a - b) / 6); }
        const vMax = Math.min(33, Math.sqrt(P.g / Math.max(bend, 1e-3))); brake = v > vMax * 1.12; if (dir !== old) { hold = P.min + R() * 0.02; sw++; } inp.steer = dir; inp.brake = brake; }
      if (P.spin) for (const k of C.kickers) if (s.d > k.d - 3 && s.d < k.d - 1.2 && Math.abs(s.x - k.x) < k.w / 2) inp.jump = true; }
    inp.tuck = !inp.brake; r.step(inp, []); t += DT;
  }
  return { sc: r.score, t: r.time, miss: r.missed, falls: r.falls, spins: r.spins, gr: r.grazes, kps: sw / t };
}
const R = rng(7), U = (a, b) => a + (b - a) * R();
for (const [nm, rt, min, noise] of [['很快的手 延迟0.15 最短0.05', 0.15, 0.05, 0.5], ['一般熟练 延迟0.20 最短0.07', 0.2, 0.07, 0.8]]) for (const spin of [false, true]) {
  let best = null; for (let n = 0; n < N; n++) { const P = { rt, min, noise, spin, on: U(0.02, 0.2), off: U(-0.05, 0.08), l0: U(3, 14), l1: U(0.25, 1.4), damp: U(0, 0.25), pred: U(0.5, 1), g: U(9, 20) }; const a = [1, 2, 3].map((k) => play(P, k)), m = a.reduce((s, o) => s + o.sc, 0) / 3; if (!best || m < best.m) best = { m, P, a }; }
  const A = []; for (let k = 10; k < 50; k++) A.push(play(best.P, k)); A.sort((a, b) => a.sc - b.sc); const M = MEDALS[id], f = (o) => o.sc.toFixed(1); console.log(id, nm, spin ? '每个雪坎转一圈' : '不转体', `40 趟成绩 最好 ${f(A[0])} 中位 ${f(A[20])} 差的一成 ${f(A[36])}`, `金牌线 ${M.gold} 拿到 ${A.filter((o) => o.sc <= M.gold).length}/40`, `银牌线 ${M.silver} 拿到 ${A.filter((o) => o.sc <= M.silver).length}/40`, `漏门 ${(A.reduce((s, o) => s + o.miss, 0) / 40).toFixed(1)} 摔 ${(A.reduce((s, o) => s + o.falls, 0) / 40).toFixed(1)} 转体 ${(A.reduce((s, o) => s + o.spins, 0) / 40).toFixed(1)} 每秒按键变化 ${A[20].kps.toFixed(1)}`);
  const got = A.filter((o) => o.sc <= M.gold).length; if (!spin && rt < 0.18) { const ok = got >= 12 && A[0].sc > M.gold - 12; if (!ok) bad++; console.log(ok ? '通过' : '没过', id, '记熟路线、手快的人拿得到金牌'); }
}
process.exit(bad ? 1 : 0);
