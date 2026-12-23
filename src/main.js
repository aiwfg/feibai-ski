// 飞白：游戏主体。状态：title 标题 / pick 选雪道 / run 滑行 / end 冲线后 / res 成绩；pause 盖在 run 上。
import * as THREE from 'three';
import { loadAssets } from './assets.js';
import { World } from './gfx/world.js';
import { Chase } from './gfx/camera.js';
import { Aerial } from './aerial.js';
import { makeCourse, COURSES } from './core/course.js';
import { Run, medalOf, MEDALS } from './core/run.js';
import { Autopilot } from './core/autopilot.js';
import { DT } from './core/physics.js';
import { lerp, wrapPi, smooth, clamp } from './core/mathx.js';
import { store, packLine, unpackLine } from './store.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Quality } from './quality.js';
import card1 from '../assets/card_chenguang.webp';
import card2 from '../assets/card_lindao.webp';
import card3 from '../assets/card_yechang.webp';
import card4 from '../assets/card_zhuiguang.webp';

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.hash.slice(1)), TEST = q.has('test');
const INFO = [
  { id: 'chenguang', name: '晨光', level: '入门', card: card1, text: '清早刚压过的宽雪道，长长的蓝影子' },
  { id: 'lindao', name: '林道', level: '进阶', card: card2, text: '挂满雪的针叶林，连续的弯和雪坎' },
  { id: 'yechang', name: '夜场', level: '困难', card: card3, text: '陡坡夜滑，灯一盏接一盏照亮雪道' },
  { id: 'zhuiguang', name: '追光', level: '无尽', card: card4, text: '太阳落山以前，你能滑多远' },
];
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m ? `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}` : s.toFixed(2); };
const MEDAL = { gold: '金牌', silver: '银牌', bronze: '铜牌' };
const medalHtml = (b) => (b ? `<i class="${b.medal}" title="${MEDAL[b.medal]}"></i>${b.clean ? '<i class="clean" title="零失误"></i>' : ''}` : '');

class Game {
  constructor(A, renderer, canvas) {
    this.r = renderer; this.cv = canvas; this.world = new World(renderer, A); this.chase = new Chase(); this.state = 'load'; this.time = 0; this.acc = 0; this.paused = false; this.vs = {}; this.fps = [];
    this.calmQ = matchMedia('(prefers-reduced-motion: reduce)'); this.chase.calm = this.calmQ.matches; this.calmQ.addEventListener?.('change', (e) => (this.chase.calm = e.matches));
    this.quality = new Quality(devicePixelRatio || 1, () => this.resize(), +q.get('pr') || 0); this.input = new Input(canvas, (code, e) => this.key(code, e)); this.sound = null; this.course = null; this.hintQ = null;
    addEventListener('resize', () => { this.quality.pick(); this.resize(); }); addEventListener('orientationchange', () => setTimeout(() => { this.quality.pick(); this.resize(); }, 200));
    const away = () => { this.input.clear(); if (this.state === 'run' && !this.paused) this.pause(true); this.quiet(true); }; addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else this.quiet(false); }); addEventListener('focus', () => this.quiet(false));
    // 第一次点击或按键后才出声
    const wake = () => this.wake(); for (const n of ['pointerdown', 'keydown', 'touchend']) addEventListener(n, wake, { passive: true });
    const on = (id, f) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); this.sound?.click(); f(); });
    on('bGo', () => this.go(store.d.last)); on('bPick', () => this.pick()); on('bBack', () => this.title()); on('bOn', () => this.pause(false)); on('bAgain', () => this.again()); on('bPick2', () => this.pick()); on('rA', () => this.again()); on('rP', () => this.pick()); on('rS', () => this.savePng()); on('bR', () => this.again()); on('bP', () => this.pause(!this.paused)); for (const i of ['bM', 'bMute2', 'bMute3']) on(i, () => this.mute());
    this.icons(); this.resize();
  }
  wake() { if (!this.sound) { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.sound = new Sound(new C(), store.d.mute); this.music(); } catch { this.sound = null; } } else if (this.sound.c.state !== 'running' && !document.hidden) this.sound.c.resume?.().catch(() => {}); }
  quiet(on) { const c = this.sound?.c; if (!c) return; if (on) c.suspend?.().catch(() => {}); else c.resume?.().catch(() => {}); }
  mute() { store.d.mute = !store.d.mute; store.save(); this.wake(); this.sound?.setMute(store.d.mute); this.icons(); }
  icons() { const m = store.d.mute; for (const i of ['bMute2', 'bMute3']) $(i).textContent = m ? '声音：关' : '声音：开'; $('bM').querySelector('.on').style.display = m ? 'none' : ''; $('bM').querySelector('.off').style.display = m ? '' : 'none'; }
  music() { this.sound?.play(this.state === 'load' ? null : this.course?.id); }
  resize() {
    const w = innerWidth, h = innerHeight, p = this.quality.pr; this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.world.post.size(Math.max(2, Math.floor(w * p)), Math.max(2, Math.floor(h * p))); this.aspect = w / h; this.chase.resize(this.aspect); if (this.shot) this.shot.place(this.shot.t / this.shot.dur, this.aspect);
  }
  show(...ids) { for (const i of ['title', 'pick', 'pause', 'res', 'hud', 'load']) $(i).classList.toggle('hide', !ids.includes(i)); }
  load(id, seed) {
    if (this.course?.id === id && !this.course.endless) return; this.course = makeCourse(id, seed); this.quality.course(id === 'yechang'); this.world.setCourse(this.course); this.run = new Run(this.course); this.mirror(true);
  }

  // —— 页面 ——
  title() { this.state = 'title'; this.paused = false; this.shot = null; this.load('chenguang'); this.run.reset(); this.world.restart(); this.world.scenery.setGhost(null); this.world.skier.mesh.visible = false; this.world.skier.cast.visible = false; this.show('title'); this.tt = 0; this.music(); }
  pick() {
    this.state = 'pick'; this.paused = false; this.shot = null; this.show('pick'); const B = store.d.best;
    $('cards').innerHTML = INFO.map((c, i) => { const b = B[c.id]; const r = b ? `<b class="num">${c.id === 'zhuiguang' ? Math.round(b.score) + ' 米' : fmt(b.score)}</b><span class="md">${medalHtml(b.medal ? b : null)}</span>` : '<span>还没有成绩</span>'; return `<button class="card" data-id="${c.id}"><img alt="" src="${this.cardUrl(i)}"><span class="k">${i + 1}</span><div class="b"><h3>${c.name}<span class="lv">${c.level}</span></h3><p class="d">${c.text}</p><div class="r">${r}</div></div></button>`; }).join('');
    for (const e of $('cards').children) e.addEventListener('click', () => { this.sound?.click(); this.go(e.dataset.id); });
  }
  cardUrl(i) { this.urls ||= INFO.map((c) => URL.createObjectURL(new Blob([c.card], { type: 'image/webp' }))); return this.urls[i]; }
  go(id) {
    if (this.busy) return; if (!INFO.some((c) => c.id === id)) id = 'chenguang'; store.d.last = id; store.save(); const need = this.course?.id !== id || this.course.endless; $('fade').style.opacity = 1; this.busy = true; // 换雪道要重建地形，用一层雪雾盖住
    setTimeout(() => { if (need) this.load(id, (Math.random() * 1e6) | 0); this.begin(); $('fade').style.opacity = 0; this.busy = false; }, need ? 270 : 60);
  }
  begin() {
    this.state = 'run'; this.paused = false; this.shot = null; this.run.reset(); this.world.restart(); this.chase.reset(); this.input.clear(); this.acc = 0; this.mirror(true); this.world.skier.mesh.visible = this.world.skier.cast.visible = true; this.world.tracks.view(false); this.world.sunReset?.(); $('pops').innerHTML = ''; $('hint').classList.add('hide'); this.hint = null;
    this.quality.between(); this.gust = this.gv = 0; this.blow(0); this.rec = []; const c = this.course; this.world.scenery.setGhost(c.endless ? null : unpackLine(store.d.line[c.id])); $('cn').textContent = c.name; $('sunb').hidden = !c.endless; this.show('hud'); this.cv.focus?.(); this.music(); this.hud(true);
  }
  again() { if (this.state === 'pick' || this.state === 'title' || this.state === 'load' || this.busy) return; if (this.course.endless) this.go(this.course.id); else this.begin(); }
  pause(on) {
    if (this.state !== 'run' || on === this.paused) return; this.paused = on; this.input.clear(); this.show(...(on ? ['hud', 'pause'] : ['hud']));
    if (on) $('keys').innerHTML = (this.input.touchMode ? [['按住左右半边', '转弯'], ['两指按住', '刹车'], ['直行', '自动俯身'], ['往上轻扫', '起跳'], ['腾空时按住', '转体']] : [['← →', '转弯'], ['↑', '俯身加速'], ['↓', '刹车'], ['空格', '起跳'], ['腾空时 ← →', '转体'], ['R', '重来']]).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('');
  }
  key(code) {
    if (code === 'KeyM') return this.mute(); const S = this.state, enter = code === 'Enter' || code === 'NumpadEnter'; if (document.activeElement?.tagName === 'BUTTON' && enter) return;
    if (S === 'title') { if (enter || code === 'Space') this.go(store.d.last); return; }
    if (S === 'pick') { const m = /^(?:Digit|Numpad)([1-4])$/.exec(code); if (m) this.go(INFO[m[1] - 1].id); else if (code === 'Escape') this.title(); return; }
    if (S === 'run') { if (code === 'KeyR') this.again(); else if (code === 'Escape' || code === 'KeyP') this.pause(!this.paused); else if (this.paused && (enter || code === 'Space')) { this.pause(false); this.input.hop = false; } return; }
    if (S === 'end') { if (code === 'KeyR') this.again(); else if (this.shot && this.shot.t > 0.6) this.shot.skip(); return; }
    if (S === 'res') { if (code === 'KeyR' || enter) this.again(); else if (code === 'Escape') this.pick(); }
  }

  // —— 推进 ——
  mirror(hard) { // 画面用的状态：在两次物理步之间插值
    const s = this.run.s, v = this.vs, p = this.prev || (this.prev = {}); const k = hard ? 1 : clamp(this.acc / DT, 0, 1), X = p.x, D = p.d, Y = p.y, W = p.yaw; Object.assign(v, s); if (!hard && X !== undefined && Math.hypot(s.x - X, s.d - D) < 1.5 && p.mode === s.mode) { v.x = lerp(X, s.x, k); v.d = lerp(D, s.d, k); v.y = lerp(Y, s.y, k); v.yaw = W + wrapPi(s.yaw - W) * k; } return v;
  }
  step(inp) { const s = this.run.s, p = this.prev; p.x = s.x; p.d = s.d; p.y = s.y; p.yaw = s.yaw; p.mode = s.mode; const ev = []; this.run.step(inp, ev); this.time += DT; for (const e of ev) this.event(e); this.record(); }
  record() { const s = this.run.s, R = this.rec; if (!R || this.state !== 'run') return; const l = R[R.length - 1], air = s.air && s.airT > 0.2; if (!l || Math.hypot(s.x - l[0], s.d - l[1]) > 2.2 || air !== this.wasAir) { R.push([s.x, s.d, air || s.mode !== 'ski']); this.wasAir = air; } }
  event(e) {
    const run = this.run; this.world.event(e, run.s); this.sound?.event(e, run); if (e.type === 'land' && e.airT > 0.25) this.chase.bump(e.impact / 8); if (e.type === 'crash') this.chase.bump(1); if (e.type === 'net') this.chase.bump(e.v / 11);
    // 送回雪道：先盖一层吹雪，落地后镜头直接到位，再吹开
    if (e.type === 'lift') this.gust = 1; if (e.type === 'up' && e.lift) { this.gust = 0; this.chase.reset(); this.world.moved(); }
    const E = this.course.endless; this.evlog?.push({ type: e.type, d: run.s.d });
    if (e.type === 'miss') this.pop(E ? '漏门' : '+2', E ? '' : '漏门', 'bad'); else if (e.type === 'graze') this.pop(E ? '+日照' : '−0.3', '擦身', 'good'); else if (e.type === 'spin') this.pop(E ? '+日照' : `−${e.turns}`, e.turns > 1 ? `转体 ${e.turns} 圈` : '转体一圈', 'good'); else if (e.type === 'finish') this.finish();
  }
  pop(a, b, k) { const e = document.createElement('div'); e.className = 'pop ' + k; e.innerHTML = `${a}${b ? `<small>${b}</small>` : ''}`; $('pops').prepend(e); while ($('pops').children.length > 3) $('pops').lastChild.remove(); setTimeout(() => e.remove(), 1250); }
  // 吹雪幕：盖上快、散开慢，颜色跟着当时的天光
  blow(dt) {
    const o = this.world.post.out.uniforms, g = this.gust || 0, v = this.gv || 0; this.gv = g > v ? Math.min(g, v + dt / 0.18) : Math.max(g, v - dt / 0.36); o.uWhite.value = this.gv;
    if (this.gv > 0) { const u = this.world.env.u, k = this.world.env.exposure, f = (a, b) => Math.min(0.97, (a * 1.02 + b * 0.42) * k); o.uWC.value.set(f(u.uSkyC.value.x, u.uSunC.value.x), f(u.uSkyC.value.y, u.uSunC.value.y), f(u.uSkyC.value.z, u.uSunC.value.z)); }
  }
  hud(force) {
    const r = this.run, c = this.course, set = (id, v) => { if (force || $(id).textContent !== v) $(id).textContent = v; }; set('tm', c.endless ? `${Math.max(0, Math.round(r.s.d))} 米` : fmt(r.time)); set('kmh', String(Math.round(r.s.speed * 3.6))); set('gt', c.endless ? String(r.passed) : `${r.passed}/${c.gates.length}`); if (c.endless) { this.sunV = force ? r.sun : lerp(this.sunV, r.sun, 0.12); $('sunb').firstChild.style.transform = `scaleX(${this.sunV.toFixed(3)})`; }
  }
  // 第一次玩：需要的时候才提示，做对了就消失
  hints(inp, dt) {
    this.inp = inp; // 判断要看当前这一帧的输入，不能抓住提示刚出现时的那一份
    const S = store.d.seen, s = this.run.s, T = this.input.touchMode, k = (x) => `<kbd>${x}</kbd>`; const def = {
      turn: [() => this.run.time > 0.5, () => { this.hs ??= new Set(); if (this.inp.steer) this.hs.add(this.inp.steer); return this.hs.size > 1; }, T ? '按住屏幕左边或右边转弯' : `按 ${k('←')} ${k('→')} 转弯`],
      tuck: [() => S.turn && s.speed > 9 && Math.abs(s.steer) < 0.1, () => s.tuck > 0.8, T ? '松开手直行，会自动俯身加速' : `按住 ${k('↑')} 俯身加速`],
      jump: [() => S.turn && this.course.kickers.some((q) => q.d - s.d > 6 && q.d - s.d < 34), () => this.jumped, T ? '到蓝线前往上轻扫，起跳' : `到蓝线前按 ${k('空格')} 起跳`],
      spin: [() => S.jump && s.air && s.airT > 0.12 && s.popped, () => s.air && Math.abs(s.spin) > 2, T ? '腾空时按住一边转体，落地前松开' : `腾空时按住 ${k('←')} 或 ${k('→')} 转体`],
      brake: [() => S.tuck && s.speed > 19 && s.d > 260, () => s.brake > 0.6, T ? '两指同时按住刹车' : `按 ${k('↓')} 刹车`],
    }; if (inp.jump) this.jumped = true; const h = this.hint; if (h) { h.t += dt; if (h.ok()) { S[h.id] = 1; store.save(); $('hint').classList.add('hide'); this.hint = null; this.hintGap = 1.2; } else if (h.t > (h.id === 'spin' ? 1.6 : 7)) { $('hint').classList.add('hide'); this.hint = null; this.hintGap = 5; } return; }
    this.hintGap = (this.hintGap || 0) - dt; if (this.hintGap > 0) return; const N = (store.d.shown ||= {}); for (const [id, [when, ok, text]] of Object.entries(def)) if (!S[id] && (N[id] || 0) < 2 && when()) { N[id] = (N[id] || 0) + 1; store.save(); // 每条最多出现两次
      this.hint = { id, ok, t: 0 }; $('hint').innerHTML = text; $('hint').classList.remove('hide'); if (id === 'jump') this.jumped = false; return; }
  }
  finish() { this.state = 'end'; this.endT = 0; this.input.clear(); $('hint').classList.add('hide'); this.record(); }
  result() {
    const r = this.run, c = this.course, E = c.endless, score = E ? Math.max(0, r.s.d) : r.score, m = E ? null : medalOf(c.id, { score, missed: r.missed, falls: r.falls }), old = store.d.best[c.id], better = !old || (E ? score > old.score : score < old.score); this.state = 'res';
    const save = better ? { score, medal: m?.name, clean: m?.clean || (old?.clean ?? false) } : { ...old, clean: old.clean || !!m?.clean }; if (m && old?.medal) { const o = ['gold', 'silver', 'bronze']; if (o.indexOf(old.medal) < o.indexOf(save.medal)) save.medal = old.medal; } store.d.best[c.id] = save; if (better && !E && this.rec.length > 8) store.d.line[c.id] = packLine(this.rec); store.save();
    $('rm').innerHTML = m ? medalHtml({ medal: m.name, clean: m.clean }) : ''; $('rn').textContent = `${c.name}${m ? ' · ' + MEDAL[m.name] + (m.clean ? ' · 零失误' : '') : ''}`; $('rs').textContent = E ? `${Math.round(score)} 米` : fmt(score);
    const row = (a, b) => `<dt>${a}</dt><dd class="num">${b}</dd>`; $('rd').innerHTML = E ? row('滑行时间', fmt(r.time)) + row('过门', r.passed) + row('最高速度', Math.round(r.topSpeed * 3.6) + ' km/h') + row('摔倒', r.falls) : row('用时', fmt(r.time)) + (r.missed ? row(`漏门 ${r.missed} 个`, `+${r.penalty.toFixed(0)}`) : row('过门', `${r.passed}/${c.gates.length}`)) + (r.grazes ? row(`擦身 ${r.grazes} 次`, `−${(r.grazes * 0.3).toFixed(1)}`) : '') + (r.spins ? row(`转体 ${r.spins} 圈`, `−${r.spins}`) : '') + row('最高速度', Math.round(r.topSpeed * 3.6) + ' km/h');
    const M = MEDALS[c.id]; let n = ''; if (better && old) n = E ? `新纪录，多滑了 ${Math.round(score - old.score)} 米` : `新纪录，快了 ${(old.score - score).toFixed(2)} 秒`; else if (better) n = '第一次成绩已记下'; else n = E ? `最好 ${Math.round(old.score)} 米` : `最好 ${fmt(old.score)}`; if (M && m.name !== 'gold') { const t = m.name === 'silver' ? M.gold : M.silver; n += `，离${m.name === 'silver' ? '金' : '银'}牌还差 ${(score - t).toFixed(2)} 秒`; } $('rx').textContent = n; this.show('res'); this.sound?.medal(m?.name || (better ? 'silver' : 'bronze')); this.last = { E, score, m };
  }
  // 存图：按 2560×1600 重画一帧航拍，下方一行小字
  savePng() {
    const W = 2560, H = 1600, B = 96, r = this.r, P = this.world.post, c = this.course; r.setPixelRatio(1); r.setSize(W, H, false); P.size(W, H); this.shot.place(1, W / H, 0); this.world.frame(this.chase.cam, this.vs, this.time, this.shot.look); const k = document.createElement('canvas'); k.width = W; k.height = H + B; const x = k.getContext('2d'); x.drawImage(this.cv, 0, 0); this.resize(); this.draw(0);
    x.fillStyle = '#0c1826'; x.fillRect(0, H, W, B); x.fillStyle = '#f5f8fb'; x.textBaseline = 'middle'; const f = '-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif', L = this.last, t = new Date(), day = `${t.getFullYear()} 年 ${t.getMonth() + 1} 月 ${t.getDate()} 日`; x.font = `600 38px ${f}`; x.fillText(`飞白 · ${c.name}`, 48, H + B / 2); x.textAlign = 'center'; x.fillText(L.E ? `${Math.round(L.score)} 米` : `${fmt(L.score)}${L.m ? '　' + MEDAL[L.m.name] + (L.m.clean ? '　零失误' : '') : ''}`, W / 2, H + B / 2); x.textAlign = 'right'; x.font = `400 34px ${f}`; x.fillText(day, W - 48, H + B / 2);
    k.toBlob((b) => { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = `飞白-${c.name}-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); this.savedPng = [k.width, k.height, b.size]; }, 'image/png');
  }

  // 冲线后：自己慢慢停下；1.1 秒后镜头升空，停稳再出成绩
  after(dt) {
    this.endT += dt; this.acc += dt; const s = this.run.s; while (this.acc >= DT) { const slow = s.speed > 1.2; this.step({ steer: 0, brake: slow && this.endT > 0.35, tuck: false, jump: false }); if (!slow) { s.vx = s.vd = 0; s.stuckT = 0; } this.acc -= DT; } this.mirror();
    if (!this.shot) { this.chase.update(this.vs, this.course, dt, this.time); if (this.endT > 1.15) { this.shot = new Aerial(this.chase.cam, this.course, this.run.s); this.world.tracks.view(true, this.course.endless ? s.d - 900 : -1e9); $('hud').classList.add('hide'); } } else { this.shot.update(dt, this.aspect); if (this.state === 'end' && this.shot.done) this.result(); }
  }
  loop(now) {
    const ms = now - (this.t0 || now); this.t0 = now; const dt = Math.min(0.05, ms / 1000) || 0; if (this.hold) return; this.frameMs?.push(ms); if ((this.state === 'run' && !this.paused) || this.state === 'title') this.quality.frame(ms); this.tickOnce(dt);
  }
  tickOnce(dt) {
    const S = this.state, w = this.world; if (S === 'load') return;
    if (S === 'run' && !this.paused) {
      const inp = this.robot ? this.robot.update(this.run.s) : this.input.read(dt, this.run.s.air); this.hints(inp, dt); this.acc += dt; let first = true; while (this.acc >= DT && this.state === 'run') { this.step(first ? inp : { ...inp, jump: false }); first = false; this.acc -= DT; } if (first && inp.jump) this.input.hop = true; // 高刷屏上这一帧没走物理步，起跳留到下一帧
      this.mirror(); this.chase.update(this.vs, this.course, dt || 1e-3, this.time); this.hud();
    } else if (S === 'end' || S === 'res') this.after(dt);
    else if (S === 'title') { this.time += dt; this.tt += dt; const c = this.course, a = this.tt * 0.045, d = 150 + Math.sin(a) * 26, x = c.cx(d) - 9 + Math.sin(a * 0.7) * 5, C = this.chase.cam; C.position.set(x, c.base(x, d) + 5.4 + Math.sin(a * 0.9) * 0.8, -d); C.up.set(0, 1, 0); C.fov = this.aspect > 1 ? 46 : 62; C.updateProjectionMatrix(); C.lookAt(x + 46 + Math.sin(a * 1.1) * 16, c.base(x, d) - 16, -d - 180); C.updateMatrixWorld(true); }
    const on = (S === 'run' && !this.paused) || S === 'end'; if (S === 'run' || S === 'end' || S === 'res') { if (!this.paused) w.pose(this.vs, dt || 1e-3, this.time); if (this.course.endless && !this.paused) w.daylight(this.run.sun, dt); }
    if (!this.paused) this.blow(dt); this.sound?.frame(this.run?.s || {}, on, this.course?.endless ? this.run.sun : 1); if (!this.paused || this.dirty !== this.quality.pr + innerWidth) { this.draw(dt); this.dirty = this.quality.pr + innerWidth; }
  }
  draw() { this.world.frame(this.chase.cam, this.vs, this.time, this.shot ? this.shot.look : null); }
}

(async () => {
  const canvas = $('c'), fail = (t) => { $('load').remove(); const e = document.createElement('div'); e.id = 'err'; e.textContent = t; document.body.append(e); };
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch { fail('这个浏览器没有打开 WebGL 2，换用新版 Chrome 或 Safari 就能玩。'); return; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('显卡暂时断开了，刷新页面就能继续。'); });
  const t0 = performance.now(), bar = (v) => $('load').style.setProperty('--p', v.toFixed(3)), nap = () => new Promise((r) => setTimeout(r)); bar(0.05); await nap();
  const A = await loadAssets(renderer, (p) => bar(0.05 + p * 0.45)), g = new Game(A, renderer, canvas); bar(0.55); await nap(); g.title(); bar(0.85); await nap(); g.world.skier.mesh.visible = true; g.world.pose(g.vs, 0.016, 0); g.tickOnce(0.016); g.world.skier.mesh.visible = false; bar(1); await nap();
  g.bootMs = performance.now() - t0; const loop = (n) => { requestAnimationFrame(loop); g.loop(n); }; requestAnimationFrame(loop);
  if (TEST) { // 自动测试和截图用的入口，正常打开时不存在
    window.__fb = g; g.THREE = THREE; g.ready = true; g.advance = (sec, inp) => { for (let t = 0; t < sec; t += DT) { g.step(inp || g.ap.update(g.run.s)); g.k = (g.k || 0) + 1; if (g.k % 2 === 0) { g.mirror(true); g.chase.update(g.vs, g.course, DT * 2, g.time); g.world.pose(g.vs, DT * 2, g.time); if (g.course.endless) g.world.daylight(g.run.sun, DT * 2); g.hud(); } } };
    g.start = (id, pace = 'cruise', seed = 5501) => { g.course = null; g.load(id, seed); g.begin(); g.ap = new Autopilot(g.course, pace); }; g.near = (az, el, r) => { const c = g.world.skier.center, C = g.chase.cam; C.position.set(c.x + Math.sin(az) * Math.cos(el) * r, c.y + Math.sin(el) * r, c.z + Math.cos(az) * Math.cos(el) * r); C.up.set(0, 1, 0); C.fov = 34; C.updateProjectionMatrix(); C.lookAt(c); C.updateMatrixWorld(true); }; g.Autopilot = Autopilot; g.COURSES = COURSES;
  }
})().catch((e) => { console.error(e); const l = $('load'); if (l) l.querySelector('p').textContent = '加载出错了，刷新页面再试一次。'; if (TEST) window.__fb = { error: String(e.stack || e) }; });
