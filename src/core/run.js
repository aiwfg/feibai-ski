// 一趟滑行的规则：过门、罚时、奖励、日照、奖牌。
import { clamp, lerp, smooth } from './mathx.js';
import { DT, step, makeSkier } from './physics.js';

export const MISS = 2, GRAZE = 0.3, SPIN = 1;

// 奖牌线（秒）。按模拟真人的成绩定：一直按 ↑ 的一般人多半拿银牌，记熟路线、滑得干净才有金牌。见 tests/human.mjs 和 tests/limit.mjs
export const MEDALS = {
  chenguang: { gold: 59, silver: 68 },
  lindao: { gold: 79, silver: 102 },
  yechang: { gold: 92, silver: 115 },
};

export function medalOf(id, r) {
  const m = MEDALS[id];
  if (!m) return null;
  const name = r.score <= m.gold ? 'gold' : r.score <= m.silver ? 'silver' : 'bronze';
  return { name, clean: name === 'gold' && r.missed === 0 && r.falls === 0 };
}

// 追光：日照 1 → 0。越往后落得越快
export const sunDrain = (d) => lerp(0.018, 0.0315, smooth(0, 4400, d)) + Math.max(0, d - 4400) * 6e-6; // 过门只能拖慢，拖不住：每 20 秒都要看得出太阳低了
export const SUN_GAIN = { gate: 0.04, graze: 0.04, spin: 0.1, crash: -0.16 };

export class Run {
  constructor(course) { this.course = course; this.reset(); }
  reset() {
    this.s = makeSkier(this.course);
    this.time = 0; this.penalty = 0; this.bonus = 0;
    this.passed = 0; this.missed = 0; this.falls = 0; this.grazes = 0; this.spins = 0; this.streak = 0;
    this.nextGate = 0; this.finished = false; this.grazed = new Set(); this.pending = [];
    this.sun = 1; this.topSpeed = 0; this.maxAir = 0;
    this.pole = new Map();
    this.prevD = this.s.d; this.prevX = this.s.x;
  }
  get score() { return this.time + this.penalty - this.bonus; }

  step(inp, ev) {
    const { s, course: c } = this;
    if (c.endless) c.ensure(s.d + 620);
    const n0 = ev.length;
    this.prevD = s.d; this.prevX = s.x;
    step(s, inp, c, ev);
    if (this.finished) return;
    this.time += DT;
    if (s.mode === 'ski') this.topSpeed = Math.max(this.topSpeed, s.speed); // 摔倒翻滚的速度不算

    for (let i = n0; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === 'crash') { this.falls++; this.light(SUN_GAIN.crash); }
      if (e.type === 'land') {
        this.maxAir = Math.max(this.maxAir, e.airT);
        if (e.turns > 0) {
          this.spins += e.turns; this.bonus += SPIN * e.turns; this.light(SUN_GAIN.spin * e.turns);
          ev.push({ type: 'spin', turns: e.turns });
        }
      }
    }
    // 过门：看越过门线的那一刻，人在不在两根杆之间
    while (this.nextGate < c.gates.length && s.d >= c.gates[this.nextGate].d) {
      const g = c.gates[this.nextGate++];
      const span = s.d - this.prevD, k = span > 1e-6 ? clamp((g.d - this.prevD) / span, 0, 1) : 1;
      const x = lerp(this.prevX, s.x, k), off = Math.abs(x - g.x) - g.w / 2;
      if (off < 0) {
        this.passed++; this.streak++; this.light(SUN_GAIN.gate);
        ev.push({ type: 'gate', gate: g, streak: this.streak });
      } else {
        this.missed++; this.streak = 0; if (!c.endless) this.penalty += MISS;
        ev.push({ type: 'miss', gate: g });
      }
      // 碰到旗门杆：杆子弹开，人稍慢一点，不算摔
      if (Math.abs(off) < 0.34 && s.mode === 'ski' && !s.air) {
        s.vx *= 0.93; s.vd *= 0.93;
        ev.push({ type: 'pole', gate: g, side: Math.sign(x - g.x) });
      }
    }
    this.checkGraze(ev);
    if (c.endless) {
      this.light(-sunDrain(s.d) * DT);
      if (this.sun <= 0) { this.finished = true; ev.push({ type: 'finish' }); }
    } else if (s.d >= c.length && s.mode !== 'lift') {
      this.finished = true; ev.push({ type: 'finish' });
    }
  }

  light(v) { if (this.course.endless) this.sun = clamp(this.sun + v, 0, 1); }

  // 贴着树或石头擦过：最近时离表面不到 0.95 米，而且没摔
  checkGraze(ev) {
    const { s, course: c } = this;
    if (s.mode !== 'ski' || s.safe > 0) { this.pending.length = 0; return; }
    if (s.speed > 8) for (const o of c.near(s.d)) {
      if (this.grazed.has(o.i) || (o.type !== 'tree' && o.type !== 'rock')) continue;
      const gap = Math.hypot(s.x - o.x, s.d - o.d) - o.r - 0.3;
      if (gap < 0.95 && s.y < o.y + o.h) { this.grazed.add(o.i); this.pending.push(o); }
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const o = this.pending[i];
      if (s.d > o.d + o.r + 0.6) {
        this.pending.splice(i, 1); this.grazes++; this.bonus += GRAZE; this.light(SUN_GAIN.graze);
        ev.push({ type: 'graze', o });
      }
    }
  }
}
