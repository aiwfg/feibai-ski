// 滑雪物理。固定步长 120 Hz，不碰浏览器，Node 里直接能跑。
import { clamp, lerp, smooth, wrapPi, damp, TAU } from './mathx.js';
import { NET_H } from './course.js';

export const DT = 1 / 120;
const G = 9.81;
const gr = [0, 0], gb = [0, 0];
export const FALL_TIME = 1.05;
export const LIFT_TIME = 0.4;
export const SAFE_TIME = 1.5;
const MAX_TILT = Math.PI / 4; // 落地允许的最大夹角

export const noInput = () => ({ steer: 0, brake: false, tuck: false, jump: false });

export function makeSkier(course, d = 0, x = null, speed = 6) {
  const px = x === null ? course.lineX(d) : x;
  const yaw = Math.atan(course.center(d));
  const s = {
    mode: 'ski',            // ski 滑行 / fall 摔倒 / lift 送回雪道
    t: 0, x: px, d, y: course.height(px, d),
    vx: Math.sin(yaw) * speed, vd: Math.cos(yaw) * speed, vy: 0,
    yaw, yawRate: 0, steer: 0, brake: 0, tuck: 0,
    slip: 0, skid: 0,       // 侧滑角、铲雪强度 0..1，给声音和雪雾用
    air: false, airT: 0, spin: 0, spinRate: 0, jumpBuf: 0, coyote: 0, popped: false,
    offp: 0,                // 离开雪道的程度 0..1
    load: 0, squash: 0,     // 腿部受力，给动作和镜头用
    stuckT: 0, ax: px, ad: d, lifts: 0, lastLift: -99,
    safe: 0, modeT: 0, from: null, to: null, stay: false, // stay：这次摔得远，爬不起来，躺着等雪雾盖住送回
    lock: 0,                // 没按空格被弹起时，起跳前就按着的方向
    netIn: 0, net: 0, netT: 0, netHold: 0, netSide: 0, // 在网的哪一侧（1 里 -1 外 0 附近没网）、网被压进去多深、碰网后的余势
    speed, dist: 0, hits: 0,
  };
  settle(s, course);
  return s;
}

// 让竖直速度贴着坡面，否则刚出发会先飘一下
function settle(s, c) { c.grad(s.x, s.d, gr); s.vy = gr[0] * s.vx + gr[1] * s.vd; }

export const speedOf = (s) => Math.hypot(s.vx, s.vd, s.vy);


// 雪道上一个没有障碍的落脚点
function clearSpot(c, d) {
  const lx = c.lineX(d);
  const free = (x) => c.near(d).every((o) => Math.hypot(o.x - x, o.d - d) > o.r + 1.6);
  if (free(lx)) return lx;
  const cx = c.cx(d), hw = c.halfW(d) - 1.5;
  for (let k = 1; k < 9; k++) for (const q of [-1, 1]) {
    const x = clamp(lx + q * k * 1.2, cx - hw, cx + hw);
    if (free(x)) return x;
  }
  return lx;
}

// 摔倒：顺着原来的方向翻滚减速。撞上东西先弹开一点，o 是撞到的障碍
function crash(s, c, ev, why, o = null) {
  const hv = Math.hypot(s.vx, s.vd), v = Math.min(hv, 32);
  s.mode = 'fall'; s.modeT = 0; s.hits++; s.fallYaw = hv > 0.5 ? Math.atan2(s.vx, s.vd) : s.yaw;
  if (o) {
    const nx = s.x - o.x, nd = s.d - o.d, l = Math.hypot(nx, nd) || 1, vn = (s.vx * nx + s.vd * nd) / l;
    if (vn < 0) { s.vx -= (nx / l) * vn * 1.16; s.vd -= (nd / l) * vn * 1.16; }
    s.vx *= 0.6; s.vd *= 0.6;
  } else { s.vx *= 0.84; s.vd *= 0.84; }
  s.from = { x: s.x, d: s.d, y: s.y, up: Math.max(0, s.y - c.height(s.x, s.d)) }; s.to = { x: s.x, d: s.d };
  s.air = false; s.lock = 0; s.stay = false;
  ev.push({ type: 'crash', x: s.x, d: s.d, y: s.y, why, v });
}

const outOf = (s, c) => { const r = c.row(s.d); return Math.abs(s.x - r[2]) - r[3]; };

// 被障碍顶开：推到表面外，去掉往里的速度
function pushOut(s, c, pad) {
  let hit = false;
  for (const o of c.near(s.d)) {
    const dx = s.x - o.x, dd = s.d - o.d, l = Math.hypot(dx, dd), min = o.r + pad;
    if (l >= min || s.y > o.y + o.h) continue;
    const nx = l > 1e-3 ? dx / l : 1, nd = l > 1e-3 ? dd / l : 0, vn = s.vx * nx + s.vd * nd;
    s.x = o.x + nx * min; s.d = o.d + nd * min; if (vn < 0) { s.vx -= nx * vn; s.vd -= nd * vn; } hit = true;
  }
  return hit;
}

function tumble(s, c, ev, dt) {
  const k = clamp(s.modeT / FALL_TIME, 0, 1), r = c.row(s.d), cx = r[2], hw = r[3], u = s.x - cx, out = Math.abs(u) - hw, sg = Math.sign(u) || 1;
  const v = Math.hypot(s.vx, s.vd), dec = (1.25 + 0.7 * smooth(0, 3, out)) * v + 1.2, f = Math.max(0, 1 - (dec * dt) / Math.max(v, 0.01)); s.vx *= f; s.vd *= f;
  // 离雪道近，就一路滑回道里；远处不硬拖，等下用雪雾盖住再送回去
  if (out > -1.4 && out < 3.4) s.vx -= sg * 8.5 * smooth(-1.4, 0.4, out) * dt;
  if (k > 0.66 && out < 0.2) { const yaw = Math.atan(c.center(s.d)), q = 1 - Math.exp(-7 * dt); s.vx += (Math.sin(yaw) * 6.5 - s.vx) * q; s.vd += (Math.cos(yaw) * 6.5 - s.vd) * q; }
  s.x += s.vx * dt; s.d += s.vd * dt; pushOut(s, c, 0.42); catchNet(s, c, ev, dt);
  const py = s.y; s.y = c.height(s.x, s.d) + s.from.up * Math.max(0, 1 - k * 3.2) + Math.abs(Math.sin(k * Math.PI * 2.4)) * 0.42 * (1 - k); s.vy = (s.y - py) / dt;
  s.speed = Math.hypot(s.vx, s.vd); s.dist += s.speed * dt;
  const clear = c.near(s.d).every((o) => o.d < s.d - 0.3 || Math.hypot(o.x - s.x, o.d - s.d) > o.r + 1.4); s.stay = k > 0.4 && !(outOf(s, c) < 0.8 && clear);
  // 躺在道外已经不动了，就不多等，直接送回
  if (k < 1 && !(k > 0.62 && s.speed < 1.3 && outOf(s, c) > 0.8)) return;
  if (!s.stay) { restart(s, c, s.x, s.d, clamp(s.speed, 5.5, 7.5)); ev.push({ type: 'up' }); } else lift(s, c, ev, 'far');
}

// 护网：像弹簧一样兜住人，往里弹，不算摔。人已经在网外时，一碰到网就用雪雾盖住送回道里
function catchNet(s, c, ev, dt) {
  s.netT = Math.max(0, s.netT - dt); let side = c.netSide(s.d); if (s.netT > 0 && s.netHold && side !== s.netHold) side = s.netHold; // 已经兜住了就弹完，不会从网的末端滑出去
  if (!side) { s.netIn = 0; s.net = 0; return; }
  const nx = c.netX(s.d, side), gap = side * (s.x - nx), over = s.y > c.height(nx, s.d) + NET_H;
  if (!s.netIn) s.netIn = gap > -0.1 ? -1 : 1;
  if (s.netIn < 0) { s.net = 0; if (over) { if (gap < -0.6) s.netIn = 1; } else if (gap < 0.55) { s.x = nx + side * 0.55; if (s.mode === 'ski' || s.mode === 'fall') lift(s, c, ev, 'net'); } return; }
  const p = gap + 0.55; if (p <= 0) { s.net = 0; return; }
  if (over) { if (gap > 0.6) s.netIn = -1; s.net = 0; return; } // 从网顶上飞过去了
  const dx = (c.netX(s.d + 1, side) - c.netX(s.d - 1, side)) / 2, l = Math.hypot(dx, 1), tx = dx / l, td = 1 / l, ix = -side * td, id = side * tx; // t 沿网，i 朝里
  let vn = s.vx * ix + s.vd * id, vt = s.vx * tx + s.vd * td;
  if (s.netT <= 0 && vn < -0.4) { ev.push({ type: 'net', x: nx, d: s.d, y: c.height(nx, s.d), side, v: -vn }); vt *= 0.72; }
  s.netT = 0.4; s.netHold = side; vn += (150 * p - 7.6 * vn + 4) * dt; if (vt > 5) vt -= 13 * dt;
  if (p > 1.15) { s.x = nx + side * 0.6; vn = Math.max(vn, 0); }
  s.vx = tx * vt + ix * vn; s.vd = td * vt + id * vn; s.net = Math.min(p, 1.15);
  if (s.air) s.vy = Math.min(s.vy, 0.4); else if (s.mode === 'ski') { s.y = c.height(s.x, s.d); settle(s, c); } // 竖直速度跟着新方向走，不会被抛起来
  if (s.mode === 'ski') { const want = Math.atan2(tx + ix * 0.24, td + id * 0.24); s.yaw = wrapPi(s.yaw + wrapPi(want - s.yaw) * Math.min(1, 7 * dt)); s.spinRate *= 0.9; }
}

function lift(s, c, ev, why) {
  s.mode = 'lift'; s.modeT = 0; s.lifts++; s.lastLift = s.t;
  const d = clamp(Number.isFinite(s.d) ? s.d : s.ad, -20, (c.end || Infinity) - 40);
  s.to = { x: clearSpot(c, d), d };
  ev.push({ type: 'lift', why });
}

// 从雪道上重新出发
function restart(s, c, x, d, v) {
  const yaw = Math.atan((c.lineX(d + 4) - c.lineX(d - 1)) / 5);
  s.mode = 'ski'; s.modeT = 0;
  s.x = x; s.d = d; s.y = c.height(x, d);
  s.yaw = yaw; s.yawRate = 0; s.vx = Math.sin(yaw) * v; s.vd = Math.cos(yaw) * v; s.vy = 0;
  s.air = false; s.airT = 0; s.spin = 0; s.spinRate = 0; s.steer = 0; s.brake = 0; s.tuck = 0;
  s.stuckT = 0; s.ax = x; s.ad = d; s.safe = SAFE_TIME; s.jumpBuf = 0; s.coyote = 0; s.lock = 0; s.netIn = 0; s.net = 0; s.netT = 0; s.netHold = 0; s.stay = false;
  settle(s, c);
}

// 高速转得缓，低速转得急
export const turnRate = (v) => 2.5 / (1 + v / 13.5);

export function step(s, inp, c, ev) {
  const dt = DT;
  s.t += dt; s.modeT += dt;
  if (s.safe > 0) s.safe -= dt;

  if (s.mode === 'fall') { tumble(s, c, ev, dt); return; }
  if (s.mode === 'lift') {
    s.speed = 0; s.vx = s.vd = s.vy = 0;
    if (s.modeT >= LIFT_TIME) { restart(s, c, s.to.x, s.to.d, 6.5); ev.push({ type: 'up', lift: true }); }
    return;
  }

  // —— 输入平滑：0.1 秒左右压满立刃 ——
  let want = clamp(+inp.steer || 0, -1, 1);
  if (s.netT > 0 && want && want === s.netSide) want = 0; // 刚被网弹回来，先别又往网上转
  const rate = want === 0 ? 8 : Math.sign(want) !== Math.sign(s.steer) ? 15 : 11;
  s.steer += clamp(want - s.steer, -rate * dt, rate * dt);
  s.brake = damp(s.brake, inp.brake ? 1 : 0, 9, dt);
  s.tuck = damp(s.tuck, inp.tuck && !inp.brake ? 1 : 0, 5, dt);
  s.jumpBuf = inp.jump ? 0.14 : s.jumpBuf - dt;

  const hv = Math.hypot(s.vx, s.vd);
  const velYaw = hv > 0.3 ? Math.atan2(s.vx, s.vd) : s.yaw;
  c.grad(s.x, s.d, gr);
  const row = c.row(s.d), hw = row[3], u = s.x - row[2];
  s.offp = smooth(-0.6, 2.6, Math.abs(u) - hw);

  if (!s.air) {
    const N2 = 1 + gr[0] * gr[0] + gr[1] * gr[1];
    c.grad(s.x, s.d, gb, true);
    const fall = Math.atan2(-gb[0], -gb[1]); // 真正的下坡方向

    // 转向
    const wmax = turnRate(hv) * (1 - 0.32 * s.tuck) * (1 - 0.25 * s.offp) * (1 + 0.15 * s.brake);
    let w;
    if (Math.abs(s.steer) > 0.02 && want !== 0) {
      w = s.steer * wmax;
      // 雪板最多横到和下坡方向成 80 度左右，一直按着也还在往下走
      const off = wrapPi(s.yaw - fall);
      if (off * w > 0) w *= 1 - smooth(0.95, 1.42, Math.abs(off));
    } else {
      // 松手慢慢回到下坡方向
      const back = wrapPi(fall - s.yaw);
      w = clamp(back * 1.15, -0.62, 0.62) + s.steer * wmax * 0.6;
    }
    s.yawRate = damp(s.yawRate, w, 16, dt);
    s.yaw = wrapPi(s.yaw + s.yawRate * dt);

    // 重力沿坡面的分量
    s.vx -= (G * gr[0] / N2) * dt;
    s.vd -= (G * gr[1] / N2) * dt;

    // 抓地：速度方向向雪板方向靠拢，差出来的就是侧滑
    let v = Math.hypot(s.vx, s.vd);
    let dir = v > 0.05 ? Math.atan2(s.vx, s.vd) : s.yaw;
    let beta = wrapPi(s.yaw - dir);
    const grip = lerp(7.6, 2.6, s.brake) * (1 - 0.45 * s.offp);
    const aMax = lerp(27, 13, s.offp);
    const turn = clamp(beta * grip, -aMax / Math.max(v, 2), aMax / Math.max(v, 2)) * dt;
    dir += turn; beta = wrapPi(s.yaw - dir);
    s.slip = beta;

    // 阻力：空气 + 雪面 + 侧滑铲雪 + 刹车 + 深雪
    const sb = Math.min(1, Math.abs(Math.sin(beta)));
    const kAir = lerp(0.0068, 0.0037, s.tuck);
    // 只偏几度时几乎不掉速，偏过 6 度左右才开始铲雪
    let dec = kAir * v * v + 0.03 * G + 15 * Math.pow(Math.max(0, sb - 0.10), 1.3) + 0.18 * Math.abs(s.steer) * Math.min(1, v / 8);
    dec += s.brake * 7.6 * smooth(0, 4, v + 1);
    dec += s.offp * (0.6 + 0.030 * v * v);
    v = Math.max(0, v - dec * dt);
    s.vx = Math.sin(dir) * v; s.vd = Math.cos(dir) * v;
    s.skid = clamp((sb * 1.5 + s.brake * 0.9 + Math.abs(s.steer) * 0.25) * Math.min(1, v / 7), 0, 1);

    // 移动，再看雪面是不是比自由落体掉得更快
    const nx = s.x + s.vx * dt, nd = s.d + s.vd * dt, ny = c.height(nx, nd);
    const vyG = (ny - s.y) / dt, vyB = s.vy - G * dt;
    const drop = vyB - vyG;
    s.load = damp(s.load, clamp((vyG - s.vy) / dt / G + 1, -1, 4), 10, dt);

    let jump = 0;
    if (s.jumpBuf > 0) {
      jump = 3.15;
      // 靠近雪坎唇口起跳，借势更高
      for (const k of c.kickers) {
        if (k.d < nd - 6) continue;
        if (k.d > nd + 6) break;
        if (Math.abs(nx - k.x) < k.w / 2 + 0.4 && nd > k.d - 4.5 && nd < k.d + 0.6) { jump = 4.9; ev.push({ type: 'pop' }); }
      }
      s.jumpBuf = 0;
    }
    // 小坑包由膝盖吸收：0.22 秒后离雪面还不到 28 厘米，就当板子一直贴着雪
    let off = false;
    if (drop > 0.1 && jump === 0) {
      const q = 0.22, yb = s.y + s.vy * q - 0.5 * G * q * q;
      off = yb - c.height(s.x + s.vx * q, s.d + s.vd * q) > 0.28;
    }
    if (jump > 0 || off) {
      s.air = true; s.airT = 0; s.spin = 0; s.spinRate = 0; s.popped = jump > 0; s.lock = jump > 0 ? 0 : Math.sign(want);
      s.vy = Math.max(s.vy, vyG) + jump;
      s.x = nx; s.d = nd; s.y = Math.max(ny, s.y + s.vy * dt);
      s.coyote = 0.14; s.airV = hv;
      ev.push({ type: 'takeoff', x: s.x, d: s.d, jump });
    } else {
      s.vy = vyG; s.x = nx; s.d = nd; s.y = ny;
    }
  } else {
    // —— 腾空 ——
    s.airT += dt; s.coyote -= dt;
    if (s.jumpBuf > 0 && !s.popped && s.coyote > 0) { s.vy += 3.6; s.popped = true; s.lock = 0; s.jumpBuf = 0; ev.push({ type: 'pop' }); }
    s.vy -= G * dt;
    const drag = 1 - 0.0016 * hv * dt;
    s.vx *= drag; s.vd *= drag;
    // 离地头 0.18 秒转得很轻，小颠簸不会把人拧歪
    const soft = smooth(0.1, 0.3, s.airT);
    // 被坡顶弹起来时，本来就按着的方向键不算转体，松开再按才算
    if (s.lock && want !== s.lock) s.lock = 0; if (!s.popped && want && s.airT < 0.28) s.lock = want; // 刚弹起来那一下按的，人还没反应过来，也不算
    const twist = s.lock ? 0 : want;
    if (twist !== 0) {
      s.spinRate += clamp(twist * lerp(1.2, 6.9, soft) - s.spinRate, -17 * dt, 17 * dt);
    } else {
      const back = wrapPi(velYaw - s.yaw);
      s.spinRate = damp(s.spinRate, clamp(back * 7, -6, 6), 11, dt);
    }
    s.yaw = wrapPi(s.yaw + s.spinRate * dt); s.spin += s.spinRate * dt;
    s.yawRate = s.spinRate;
    s.x += s.vx * dt; s.d += s.vd * dt; s.y += s.vy * dt;
    s.skid = 0; s.load = damp(s.load, 0, 8, dt); s.slip = wrapPi(s.yaw - velYaw);
    const g = c.height(s.x, s.d);
    if (s.y <= g) {
      // 落地
      c.grad(s.x, s.d, gr);
      const vyG = gr[0] * s.vx + gr[1] * s.vd, impact = Math.max(0, vyG - s.vy);
      const tilt = Math.abs(wrapPi(s.yaw - velYaw));
      const real = s.airT > 0.26;
      s.y = g; s.air = false; s.vy = vyG;
      if (real && tilt > MAX_TILT && s.safe <= 0 && s.netT <= 0 && hv > 2) { crash(s, c, ev, 'land'); return; }
      if (!real || s.safe > 0 || s.netT > 0) { if (tilt > MAX_TILT) s.yaw = velYaw; }
      const turns = Math.floor((Math.abs(s.spin) + MAX_TILT) / TAU);
      const lose = 1 - clamp((impact - 5) * 0.018, 0, 0.18);
      s.vx *= lose; s.vd *= lose;
      s.squash = clamp(impact / 9, 0, 1);
      ev.push({ type: 'land', x: s.x, d: s.d, impact, airT: s.airT, turns: real ? turns : 0 });
      s.yawRate = 0; s.spinRate = 0;
    }
  }
  s.squash = damp(s.squash, 0, 4.5, dt);

  // —— 护网和障碍 ——
  catchNet(s, c, ev, dt); s.netSide = s.netT > 0 ? s.netHold : c.netSide(s.d); if (s.mode !== 'ski') return;
  const sp = Math.hypot(s.vx, s.vd);
  if (s.safe <= 0 && sp > 3) for (const o of c.near(s.d)) {
    const dx = s.x - o.x, dd = s.d - o.d, dist = Math.hypot(dx, dd); if (dist >= o.r + 0.3 || s.y > o.y + o.h) continue;
    if (-(s.vx * dx + s.vd * dd) / Math.max(dist, 1e-3) > 0.8) { crash(s, c, ev, o.type, o); return; }
  }
  // 很慢，或者刚爬起来还不会摔：只是被顶开，绝不会穿过去
  if (pushOut(s, c, 0.3) && !s.air) s.y = c.height(s.x, s.d);

  s.speed = speedOf(s);
  s.dist += sp * dt;

  // —— 任何时候都不会卡住 ——
  if (![s.x, s.d, s.y, s.vx, s.vd, s.vy, s.yaw].every(Number.isFinite)) {
    s.x = s.ax; s.d = s.ad; s.y = 0; s.vx = s.vd = s.vy = 0; s.yaw = 0; s.yawRate = 0; s.spinRate = 0; s.steer = 0;
    lift(s, c, ev, 'nan'); return;
  }
  if (c.endless || s.d < c.length + 5) {
    const moved = Math.hypot(s.x - s.ax, s.d - s.ad);
    if (moved > 2) { s.ax = s.x; s.ad = s.d; s.stuckT = 0; } else s.stuckT += dt * (s.speed < 1.2 ? 1.7 : 1);
    const out = Math.abs(s.x - c.cx(s.d)) - c.halfW(s.d);
    if (out > 42 || s.d < -45) { lift(s, c, ev, 'out'); return; }
    if (s.stuckT > 1.15) {
      const clear = out < 0 && c.near(s.d).every((o) => Math.hypot(o.x - s.x, o.d - s.d) > o.r + 3 || o.d < s.d);
      if (clear && s.t - s.lastLift > 4 && !s.air) {
        // 停在雪道上：撑一下杖，自己往下滑
        const x = s.x, d = s.d; restart(s, c, x, d, 4.5); s.safe = 0; s.lastLift = s.t; ev.push({ type: 'push' });
      } else lift(s, c, ev, 'stuck');
    }
  }
}
