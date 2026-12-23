// 存档：最好成绩、设置、上一次的线。localStorage 读写失败时只留在内存里，不影响玩。
const KEY = 'feibai.v1';
const blank = () => ({ best: {}, line: {}, mute: false, seen: {}, shown: {}, last: 'chenguang' });
let data = blank();
try { const t = localStorage.getItem(KEY); if (t) { const v = JSON.parse(t); if (v && typeof v === 'object') data = { ...blank(), ...v, best: v.best || {}, line: v.line || {}, seen: v.seen || {}, shown: v.shown || {} }; } } catch { /* 读不到就从头开始 */ }
export const store = {
  get d() { return data; },
  save() { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; } },
};
// 路线压缩：每点 [x, d, 断开]，差分后存整数
export const packLine = (P) => { let px = 0, pd = 0; return P.map(([x, d, b]) => { const X = Math.round(x * 20), D = Math.round(d * 10), s = [X - px, D - pd]; px = X; pd = D; return s.join(',') + (b ? '!' : ''); }).join(';'); };
export const unpackLine = (t) => { try { if (!t) return null; let x = 0, d = 0; const r = t.split(';').map((q) => { const b = q.endsWith('!'), [a, c] = (b ? q.slice(0, -1) : q).split(',').map(Number); x += a; d += c; return [x / 20, d / 10, b]; }); return r.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? r : null; } catch { return null; } };
