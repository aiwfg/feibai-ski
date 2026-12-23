// 乱玩测试：每种玩法在每条雪道跑 3 分钟（模拟时间）。node tests/fuzz.mjs
import { makeCourse } from '../src/core/course.js';
import { Run } from '../src/core/run.js';
import { rng } from '../src/core/mathx.js';
import { DT } from '../src/core/physics.js';

const styles = {
  不按键: () => (i, o) => o,
  一直按左: () => (i, o) => ((o.steer = -1), o),
  一直按右: () => (i, o) => ((o.steer = 1), o),
  一直刹车: () => (i, o) => ((o.brake = true), o),
  一直俯身加跳: () => (i, o) => ((o.tuck = true), (o.jump = i % 100 === 0), o),
  随机乱按: (seed) => { const R = rng(seed); let c = {}; return (i, o) => {
    if (i % 24 === 0) c = { steer: Math.floor(R() * 3) - 1, brake: R() < 0.15, tuck: R() < 0.4, jump: R() < 0.2 };
    o.steer = c.steer; o.brake = c.brake; o.tuck = c.tuck; o.jump = c.jump && i % 24 === 0; return o; }; },
};
let bad = 0;
for (const id of ['chenguang', 'lindao', 'yechang', 'zhuiguang']) for (const [name, mk] of Object.entries(styles)) {
  const c = makeCourse(id); let run = new Run(c), act = mk(42), ev = [], runs = 0;
  let still = 0, worst = 0, nan = 0, sink = 0, far = 0, hits = 0, lifts = 0, dmax = 0;
  for (let i = 0; i < 180 / DT; i++) {
    const s = run.s; ev.length = 0;
    run.step(act(i, { steer: 0, brake: false, tuck: false, jump: false }), ev);
    if (![s.x, s.y, s.d, s.vx, s.vd, s.vy, s.yaw].every(Number.isFinite)) nan++;
    if (!run.finished) {
      const mv = Math.hypot(s.x - (run.qx ?? 1e9), s.d - (run.qd ?? 1e9));
      if (mv > 1.5) { run.qx = s.x; run.qd = s.d; still = 0; } else still += DT;
      worst = Math.max(worst, still);
    }
    if (s.mode === 'ski' && s.y < c.height(s.x, s.d) - 0.05) sink++;
    far = Math.max(far, Math.abs(s.x - c.cx(s.d)) - c.halfW(s.d)); dmax = Math.max(dmax, s.d);
    for (const e of ev) { if (e.type === 'crash') hits++; if (e.type === 'lift') lifts++; }
    // 冲线后再滑 4 秒，然后重来
    if (run.finished && (run.after = (run.after || 0) + DT) > 4) { run.reset(); run.after = 0; run.qx = undefined; runs++; still = 0; }
  }
  const ok = !nan && !sink && worst < 2.0 && far < 44; if (!ok) bad++;
  console.log(`${ok ? '通过' : '没过'} ${c.name} ${name.padEnd(6, '　')} 最长不动 ${worst.toFixed(2)}s NaN ${nan} 陷地 ${sink} 最远离道 ${far.toFixed(0)}m 摔 ${hits} 送回 ${lifts} 到过 ${dmax.toFixed(0)}m 完成 ${runs} 趟`);
}
process.exit(bad ? 1 : 0);
