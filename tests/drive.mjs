// 自动驾驶走通测试：node tests/drive.mjs
import { makeCourse } from '../src/core/course.js';
import { Run } from '../src/core/run.js';
import { Autopilot } from '../src/core/autopilot.js';
import { DT } from '../src/core/physics.js';

const only = process.argv[2];
let bad = 0;
for (const id of ['chenguang', 'lindao', 'yechang']) for (const pace of ['novice', 'cruise', 'fast']) {
  if (only && only !== id) continue;
  const c = makeCourse(id), run = new Run(c), ap = new Autopilot(c, pace), ev = [];
  let airs = 0, sum = 0, n = 0, min = 99;
  while (!run.finished && run.time < 240) {
    run.step(ap.update(run.s), ev); n++; sum += run.s.speed;
    if (run.time > 3) min = Math.min(min, run.s.speed);
  }
  airs = ev.filter((e) => e.type === 'land' && e.airT > 0.26).length;
  const ok = run.finished && !run.missed && !run.falls && !run.s.lifts;
  if (!ok) bad++;
  console.log(`${c.name} ${pace.padEnd(6)} ${ok ? '通过' : '没过'} 用时 ${run.time.toFixed(2)} 成绩 ${run.score.toFixed(2)} 门 ${run.passed}/${c.gates.length} 摔 ${run.falls} 送回 ${run.s.lifts} 均速 ${(sum / n * 3.6).toFixed(0)} 最高 ${(run.topSpeed * 3.6).toFixed(0)} 最低 ${(min * 3.6).toFixed(0)} km/h 腾空 ${airs} 次 最长 ${run.maxAir.toFixed(2)}s 擦 ${run.grazes} 坎 ${c.kickers.length} 障碍 ${c.obstacles.length}`,
    ok ? '' : ev.filter((e) => ['miss', 'crash', 'lift'].includes(e.type)).slice(0, 5).map((e) => `${e.type}@${(e.d ?? e.gate?.d ?? 0).toFixed(0)}${e.why || ''}`).join(' '));
}
if (!only || only === 'zhuiguang') for (const seed of [5501, 7, 99, 1234]) {
  const c = makeCourse('zhuiguang', seed), run = new Run(c), ap = new Autopilot(c, 'cruise'), ev = [];
  run.light = () => {}; // 只看路走不走得通，所以关掉日照消耗；一趟能滑多久见 human.mjs
  while (run.s.d < 4000 && run.time < 400) run.step(ap.update(run.s), ev);
  const ok = run.s.d >= 4000 && !run.missed && !run.falls && !run.s.lifts; if (!ok) bad++;
  console.log(`追光 种子 ${seed} ${ok ? '通过' : '没过'} ${run.s.d.toFixed(0)} 米 用时 ${run.time.toFixed(0)}s 漏门 ${run.missed} 摔 ${run.falls} 送回 ${run.s.lifts}`,
   ev.filter((e) => ['miss', 'crash', 'lift'].includes(e.type)).slice(0, 5).map((e) => `${e.type}@${(e.d ?? e.gate?.d ?? 0).toFixed(0)}${e.why || ''}`).join(' '));
}
process.exit(bad ? 1 : 0);
