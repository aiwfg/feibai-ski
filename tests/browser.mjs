// 浏览器测试共用：无界面、独立临时配置、断网、真 GPU
import { createRequire } from 'module'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const deps = process.env.FEIBAI_DEPS || '/tmp/feibai/deps', req = createRequire(path.join(deps, 'x.js')); export const pw = req('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); export const FILE = process.env.F || path.join(root, '飞白.html'); export const url = (h = '') => pathToFileURL(FILE).href + h;
export async function open({ engine = 'chrome', w = 1440, h = 900, dpr = 2, hash = '#test', touch = false, args = [] } = {}) {
  const b = engine === 'webkit' ? await pw.webkit.launch({ headless: true }) : await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...args] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch && engine === 'chrome', acceptDownloads: true, offline: true }); const p = await ctx.newPage(); p.setDefaultTimeout(60000); const errs = [], net = [];
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver Message|Automatic fallback/.test(m.text()))) errs.push(m.type() + ': ' + m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 300))); p.on('request', (r) => { if (/^https?:/.test(r.url())) net.push(r.url()); });
  await p.goto(url(hash)); return { b, ctx, p, errs, net };
}
// 用真实按键开车：页面里算出该按什么，测试进程按下去
export async function drive(p, until, pace = 'fast', max = 230) {
  await p.evaluate((pace) => { __fb.bot = new __fb.Autopilot(__fb.course, pace); }, pace); const down = new Set(), K = { l: 'ArrowLeft', r: 'ArrowRight', b: 'ArrowDown', t: 'ArrowUp' }, t0 = Date.now(); let last;
  while (Date.now() - t0 < max * 1000) { const s = await p.evaluate(() => { const g = __fb, i = g.bot.update(g.run.s); return { want: [i.steer < 0 && 'l', i.steer > 0 && 'r', i.brake && 'b', i.tuck && 't'].filter(Boolean), state: g.state, d: g.run.s.d }; }); last = s; if (until(s)) break; for (const k of Object.keys(K)) { const w = s.want.includes(k) && s.state === 'run'; if (w && !down.has(k)) { down.add(k); await p.keyboard.down(K[k]); } else if (!w && down.has(k)) { down.delete(k); await p.keyboard.up(K[k]); } } await p.waitForTimeout(12); }
  for (const k of down) await p.keyboard.up(K[k]); return last;
}
