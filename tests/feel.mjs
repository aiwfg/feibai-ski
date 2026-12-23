// 手感指标：在一块平整的均匀坡上量。node tests/feel.mjs
import { makeSkier, step, DT, noInput, speedOf } from '../src/core/physics.js';
const plane = (deg, kick) => { const g = Math.tan(deg * Math.PI / 180); const c = {
  endless: true, length: Infinity, end: Infinity, kickers: kick ? [{ d: 40, x: 0, w: 60, len: 8.5, h: 1 }] : [], gates: [],
  kl(d) { if (!kick) return 0; const s = (d - 31.5) / 8.5; return s <= 0 ? 0 : s <= 1 ? Math.pow(s, 1.7) : Math.max(0, 1 - (d - 40) / 0.9); },
  height(x, d) { return -g * d + c.kl(d); }, base(x, d) { return -g * d; },
  grad(x, d, o, big) { const f = big ? c.base : c.height; o[0] = 0; o[1] = (f(x, d + .2) - f(x, d - .2)) / .4; return o; },
  row: () => [0, g, 0, 1e6], cx: () => 0, halfW: () => 1e6, center: () => 0, lineX: () => 0, near: () => [], netSide: () => 0 }; return c; };
const sim = (c, v, sec, f) => { const s = makeSkier(c, 0, 0, v / 3.6), ev = []; for (let t = 0; t < sec; t += DT) { const i = noInput(); f(i, t, s); step(s, i, c, ev); } return [s, ev]; };
let bad = 0; const check = (n, v, lo, hi, u = '') => { const ok = v >= lo && v <= hi; if (!ok) bad++; console.log(`${ok ? '通过' : '没过'} ${n}: ${v.toFixed(2)}${u}（要求 ${lo}~${hi}）`); };
{ // 按下 0.15 秒内有反应
  const s = makeSkier(plane(14), 0, 0, 60 / 3.6), ev = []; let t = 0; while (Math.abs(s.yaw) < 0.035 && t < 1) { step(s, { steer: 1 }, plane(14), ev); t += DT; }
  check('60km/h 按右，雪板转过 2 度用时', t, 0, 0.15, 's'); }
for (const v of [25, 60, 95]) { const s = makeSkier(plane(14), 0, 0, v / 3.6), ev = []; let t = 0, w = 0, sl = 0; while (t < 0.55) { step(s, { steer: 1 }, plane(14), ev); t += DT; w = Math.max(w, s.yawRate); sl = Math.max(sl, Math.abs(s.slip)); }
  check(`${v}km/h 转弯半径`, v / 3.6 / w, v < 40 ? 3 : v < 80 ? 9 : 22, v < 40 ? 8 : v < 80 ? 20 : 45, 'm'); check(`${v}km/h 侧滑角`, sl * 57.3, 2, 20, '°'); }
for (const [deg, tuck, lo, hi] of [[12, 0, 45, 62], [17, 0, 58, 75], [22, 1, 95, 118], [25, 1, 100, 125]]) { const [s] = sim(plane(deg), 40, 40, (i) => { i.tuck = !!tuck; }); check(`${deg} 度坡${tuck ? '俯身' : '直立'}直滑末速`, speedOf(s) * 3.6, lo, hi, 'km/h'); }
{ const [s] = sim(plane(14), 65, 1.3, (i) => { i.brake = true; }); check('65km/h 刹车 1.3 秒后', speedOf(s) * 3.6, 0, 38, 'km/h'); }
{ const s = makeSkier(plane(14), 0, 0, 14), ev = []; s.yaw = 1.2; let t = 0; while (Math.abs(s.yaw) > 0.2 && t < 9) { step(s, noInput(), plane(14), ev); t += DT; } check('松手从横 69 度回到下坡方向', t, 1, 4, 's'); }
{ const [, ev] = sim(plane(14), 60, 3, (i, t) => { i.jump = t < DT; }); const l = ev.find((e) => e.type === 'land'); check('平地小跳滞空', l.airT, 0.5, 0.9, 's'); }
{ const [, ev] = sim(plane(14, 1), 62, 5, (i, t, s) => { i.jump = s.d > 38.6 && s.d < 39.4; }); const l = ev.find((e) => e.type === 'land'); check('雪坎边起跳滞空', l.airT, 1.1, 2.2, 's'); }
{ const [, ev] = sim(plane(14, 1), 62, 5, (i, t, s) => { i.jump = s.d > 38.6 && s.d < 39.4; if (s.air && Math.abs(s.spin) < 5.6) i.steer = 1; }); const l = ev.find((e) => e.type === 'land'); check('雪坎转体一圈站稳', l ? l.turns : -1, 1, 1, '圈'); }
{ const [, ev] = sim(plane(14, 1), 62, 5, (i, t, s) => { if (s.air && Math.abs(s.spin) < 2.2) i.steer = 1; i.jump = s.d > 38.6 && s.d < 39.4; if (s.air && s.airT > .4 && Math.abs(s.spin) > 2.2) i.steer = s.spinRate > 0 ? -0.001 : 0.001; }); check('横着落地会摔', ev.filter((e) => e.type === 'crash').length, 1, 1, '次'); }
process.exit(bad ? 1 : 0);
