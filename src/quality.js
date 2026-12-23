// 自动画质：看真实帧间隔。滑行中只降不升，升档只在两趟之间试，所以画面不会忽清忽糊。
const STEPS = [2, 1.75, 1.5, 1.35, 1.25, 1.1, 1, 0.85, 0.7], BUDGET = 2.95e6; // 一帧最多画约 295 万像素，给没有风扇的机器留余量
export class Quality {
  constructor(dpr, apply, fixed) { this.dpr = Math.max(1, Math.min(2, dpr)); this.fixed = fixed; this.apply = apply; this.T = []; this.cool = 1.5; this.fail = new Map(); this.log = []; this.slow = 0; this.n = 0; this.cap = 2; this.heavy = 1; this.trial = null; this.stop = false; this.wall = 0; this.pick(); }
  // 夜场每个像素要多算几盏灯，一开始就用低一档，滑行中不用再换
  course(night) { const h = night ? 0.7 : 1; if (h === this.heavy) return; this.heavy = h; const p = this.pr; this.pick(); if (this.pr !== p) { this.rest(); this.apply(); } }
  // 窗口大小变了，上限跟着变
  pick() { const m = Math.min(this.dpr, Math.sqrt((BUDGET * this.heavy) / Math.max(1, innerWidth * innerHeight))); this.top = this.fixed || STEPS.find((s) => s <= m + 0.02) || 0.7; this.pr = this.fixed || Math.min(this.top, this.cap); return this.pr; }
  rest() { this.T.length = 0; this.cool = 1.2; this.trial = null; }
  set(v, why) { this.cap = v; this.pr = v; this.rest(); this.log.push(why + v); this.apply(); }
  frame(ms) {
    if (this.fixed || ms > 250) return; if (this.cool > 0) { this.cool -= ms / 1000; return; } this.T.push(ms); this.n++; if (ms > 21) this.slow++; if (this.T.length < 72 && this.T.reduce((a, b) => a + b, 0) < 1600) return;
    const n = this.T.length, avg = this.T.reduce((a, b) => a + b, 0) / n, late = this.T.filter((v) => v > 21).length / n, fine = avg <= 17.6 && late <= 0.05, t = this.trial; this.T.length = 0; this.trial = null;
    // 刚降过一档：要是帧间隔没有明显变短，说明慢的不是画面（比如浏览器省电限帧），退回原来的清晰度，这一趟不再降
    if (t && !fine && avg > t.avg * 0.93) { this.stop = true; this.wall = avg; this.set(t.pr, '退'); return; }
    if (this.wall && avg < this.wall * 0.8) this.wall = 0; // 限制解除了
    if (this.stop || fine || (this.wall && avg < this.wall * 1.12)) return;
    const i = STEPS.indexOf(STEPS.find((s) => s < this.pr - 0.01)); if (i < 0) return; const pr = this.pr; this.fail.set(pr, (this.fail.get(pr) || 0) + 1); this.set(STEPS[Math.min(STEPS.length - 1, i + (avg > 25 ? 1 : 0))], '降'); this.trial = { pr, avg };
  }
  // 新一趟开始前：上一趟很稳就试着升一档；同一档掉下来过两次就不再试
  between() { const calm = this.n > 900 && this.slow / this.n < 0.002; this.n = this.slow = 0; this.stop = false; this.T.length = 0; this.trial = null; this.cool = 1; if (this.fixed || !calm || this.pr >= this.top - 0.01) return; const up = [...STEPS].reverse().find((s) => s > this.pr + 0.01 && s <= this.top + 0.02); if (up && (this.fail.get(up) || 0) < 2) this.set(up, '升'); }
}
