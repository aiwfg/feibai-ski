// 自动画质的判断对不对：给它各种帧间隔，看清晰度怎么变。node tests/quality.mjs
globalThis.innerWidth = 1440; globalThis.innerHeight = 900; const { Quality } = await import('../src/quality.js');
let bad = 0; const t = (n, v, x = '') => { if (!v) bad++; console.log(v ? '通过' : '没过', n, x); };
// ms(清晰度, 秒) → 这一帧花多久
const run = (ms, sec, q = new Quality(2, () => {})) => { let T = 0, low = 9, blur = 0; const top = q.top; while (T < sec) { const m = ms(q.pr, T); q.frame(m); T += m / 1000; low = Math.min(low, q.pr); if (q.pr < top) blur += m / 1000; } return { q, low, blur }; };
{ const r = run(() => 16.7, 40); t('一直 60 帧：不动', r.q.pr === 1.5 && !r.q.log.length, String(r.q.pr)); }
{ const r = run(() => 33.3, 40); t('浏览器限到 30 帧：退回原来的清晰度，不再降', r.q.pr === 1.5, `${r.q.log.join('→')}，最后 ${r.q.pr}，糊了 ${r.blur.toFixed(1)} 秒`); r.q.between(); const n = r.q.log.length, r2 = run(() => 33.3, 40, r.q); t('下一趟仍限 30 帧：一次都不降', r2.q.pr === 1.5 && r2.q.log.length === n, String(r2.q.pr)); const r3 = run((p) => Math.max(16.7, 11 * p * p), 30, r2.q); t('限制解除、真的慢了：照样会降', r3.q.pr < 1.5, r3.q.log.join('→')); }
{ const r = run((p) => Math.max(16.7, 12 * p * p), 40); t('显卡跟不上：降到跑得动为止', r.q.pr === 1.1 && 12 * r.q.pr ** 2 < 17.6, `${r.q.log.join('→')}，最后 ${r.q.pr}`); }
{ let k = 0; const r = run((p) => (p > 1.4 && ++k % 14 === 0 ? 33.3 : 16.7), 40); t('只是偶尔掉帧：降一档见效就留住', r.q.pr === 1.35 && r.q.log.length === 1, r.q.log.join('→')); }
{ const q = new Quality(2, () => {}); q.course(true); t('夜场从 1.25 开始', q.pr === 1.25, String(q.pr)); q.course(false); t('换回白天恢复 1.5', q.pr === 1.5, String(q.pr)); }
process.exit(bad ? 1 : 0);
