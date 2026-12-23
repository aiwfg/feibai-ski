// 自动驾驶：只用玩家也有的按键（左、右、刹车、俯身），沿理想路线滑。
import { wrapPi } from './mathx.js';

export class Autopilot {
  // pace: 'fast' 会俯身抢时间；'cruise' 正常滑；'novice' 慢慢滑、反应慢
  constructor(course, pace = 'cruise') { this.c = course; this.pace = pace; this.inp = { steer: 0, brake: false, tuck: false, jump: false }; this.wait = 0; }
  update(s) {
    const c = this.c, inp = this.inp, v = Math.max(4, s.speed);
    if (this.pace === 'novice' && this.wait-- > 0) return inp;
    this.wait = 14;
    const dirNow = Math.atan2(s.vx, s.vd);
    const aim = (L) => Math.atan2(c.lineX(s.d + L) - s.x, L);
    const near = aim(5 + v * 0.5);
    // 预判雪板惯性：用转向角速度提前收
    const err = wrapPi(near - s.yaw) - s.yawRate * 0.10;
    const dead = this.pace === 'novice' ? 0.07 : 0.03;
    inp.steer = err > dead ? 1 : err < -dead ? -1 : 0;
    // 前方弯有多急
    let bend = 0;
    for (let k = 8; k < v * 2.2; k += 6) {
      const a = Math.atan2(c.lineX(s.d + k + 6) - c.lineX(s.d + k), 6), b = Math.atan2(c.lineX(s.d + k) - c.lineX(s.d + k - 6), 6);
      bend = Math.max(bend, Math.abs(a - b) / 6);
    }
    const vMax = Math.min(33, Math.sqrt(11.8 / Math.max(bend, 1e-3)));
    const off = Math.abs(wrapPi(near - dirNow));
    inp.brake = v > vMax * 1.12 || (off > 0.55 && v > 15);
    if (this.pace === 'novice') inp.brake = v > 12.5;
    inp.tuck = this.pace === 'fast' && !inp.brake && v < vMax * 0.95 && Math.abs(err) < 0.22;
    if (s.air) { inp.steer = 0; inp.brake = false; }
    return inp;
  }
}
