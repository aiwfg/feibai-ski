// 声音全部实时合成：风、刮雪、落地、过门提示音，以及每条雪道自己的轻音乐。
import { clamp, lerp, smooth, rng } from './core/mathx.js';
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
// 每条雪道：速度、和弦（根音 + 音）、旋律（拍, 音, 长）
const TUNES = {
  chenguang: { bpm: 74, ch: [[50, 57, 62, 66], [49, 57, 61, 64], [47, 54, 62, 66], [43, 55, 59, 66]], mel: [[0, 78, 2], [2, 76, 1], [3, 74, 2], [6, 69, 2], [8, 73, 2], [10, 76, 1.5], [12, 69, 3], [16, 74, 2], [18, 78, 1], [19, 81, 2.5], [22, 78, 2], [24, 76, 2], [26, 74, 1], [27, 71, 1], [28, 74, 4]], arp: [0, 2, 3, 2] },
  lindao: { bpm: 92, ch: [[52, 59, 64, 67], [48, 60, 64, 67], [55, 59, 62, 67], [50, 57, 62, 66]], mel: [[0, 71, 1], [1.5, 74, 1], [3, 76, 2], [6, 74, 1], [7, 71, 1], [8, 72, 1.5], [10, 76, 1], [11.5, 79, 2.5], [16, 78, 1], [17.5, 74, 1], [19, 71, 2], [22, 69, 1.5], [24, 69, 1], [25.5, 74, 1.5], [28, 66, 3]], arp: [0, 1, 2, 3, 2, 1] },
  yechang: { bpm: 84, ch: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 64, 67], [43, 55, 59, 62]], mel: [[0, 76, 1.5], [2, 72, 1], [3.5, 69, 2.5], [8, 77, 1.5], [10, 76, 1], [11.5, 72, 2.5], [16, 79, 2], [18.5, 76, 1], [20, 72, 3], [24, 74, 1.5], [26, 71, 1], [27.5, 67, 3]], arp: [0, 2, 1, 3] },
  zhuiguang: { bpm: 68, ch: [[53, 60, 64, 69], [52, 59, 64, 67], [50, 57, 65, 69], [48, 55, 64, 71]], mel: [[0, 76, 3], [3.5, 79, 1.5], [6, 71, 2], [8, 74, 3], [12, 71, 3], [16, 72, 2], [18.5, 77, 1.5], [21, 76, 2.5], [24, 74, 2], [26.5, 71, 1.5], [28, 67, 4]], arp: [0, 2, 3, 1] },
};
const SCALE = [0, 2, 4, 7, 9]; // 五声

export class Sound {
  constructor(ctx, mute = false) {
    const c = (this.c = ctx), G = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }; this.G = G;
    // 总线：压缩限幅 + 软削波，怎么叠都不会突然很响
    const clip = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.0; cv[i] = Math.tanh(x * 1.15) * 0.86; } clip.curve = cv; clip.connect(c.destination);
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.2; lim.connect(clip);
    this.out = G(mute ? 0 : 1, lim); this.mute = mute; this.sfx = G(0.9, this.out); this.mus = G(0.0, this.out);
    const R = rng(5), len = c.sampleRate * 3; const nb = (this.noise = c.createBuffer(1, len, c.sampleRate)), d = nb.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = R() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } for (let i = 0; i < 2000; i++) d[i] = d[i] * (i / 2000) + d[len - 2000 + i] * (1 - i / 2000);
    // 山谷混响
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < q.length; i++) { const t = i / q.length; lp += ((R() * 2 - 1) - lp) * lerp(0.6, 0.12, t); q[i] = lp * Math.pow(1 - t, 2.6) * 0.5; } } this.rev = c.createConvolver(); this.rev.buffer = ir; this.rev.connect(G(0.55, this.out)); this.send = G(0.35, this.rev); this.mus.connect(G(0.5, this.rev));
    const loop = (type, f, q, rate = 1, off = 0) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = G(0, this.sfx); s.connect(fl); fl.connect(g); s.start(0, off); return { fl, g, s }; };
    this.wind = loop('bandpass', 420, 0.55); this.gust = loop('bandpass', 900, 1.6, 0.8, 0.7); this.air = loop('highpass', 3000, 0.4, 1.2, 1.1); this.edge = loop('bandpass', 3200, 0.8, 1.1, 1.7); this.plow = loop('lowpass', 900, 0.5, 0.7, 0.4); this.glide = loop('bandpass', 1500, 0.5, 0.9, 2.1);
    this.tune = null; this.beat = 0; this.nextT = 0; this.level = 0; this.calm = 0;
  }
  setMute(m) { this.mute = m; this.out.gain.setTargetAtTime(m ? 0 : 1, this.c.currentTime, 0.04); }
  // 每帧：风跟速度，刮雪跟立刃，腾空时雪声消失
  frame(s, on, sun = 1) {
    const t = this.c.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k); const v = on ? s.speed : 0, q = clamp(v / 30, 0, 1.1), gnd = on && s.mode === 'ski' && !s.air ? 1 : 0;
    set(this.wind.g.gain, 0.020 + 0.62 * q * q, 0.12); set(this.wind.fl.frequency, 300 + 900 * q); set(this.gust.g.gain, 0.012 + 0.16 * q * q * (0.7 + 0.3 * Math.sin(t * 1.3) * Math.sin(t * 0.37)), 0.2); set(this.gust.fl.frequency, 620 + 900 * q + 160 * Math.sin(t * 0.9)); set(this.air.g.gain, 0.10 * q * q * q);
    const ed = clamp(Math.abs(s.steer || 0) * 0.55 + Math.abs(Math.sin(s.slip || 0)) * 1.5, 0, 1); set(this.edge.g.gain, gnd * ed * smooth(3, 16, v) * 0.42, 0.045); set(this.edge.fl.frequency, 2300 + 2200 * q + 900 * ed);
    set(this.plow.g.gain, gnd * ((s.brake || 0) * smooth(2, 10, v) * 1.25 + (s.offp || 0) * smooth(2, 9, v) * 0.6) + (on && s.mode === 'fall' ? 0.8 * (1 - s.modeT) : 0), 0.05); set(this.glide.g.gain, gnd * 0.085 * smooth(1, 14, v), 0.05);
    this.level = on ? lerp(this.level, smooth(8, 25, v), 0.02) : this.level * 0.99; this.calm = 1 - sun; this.music();
  }
  hit(f, dur, vol, o = {}) { const c = this.c, t = c.currentTime + (o.at || 0), g = this.G(0, o.to || this.sfx), s = c.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + dur * 0.8); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g); if (o.rev) g.connect(this.send); s.start(t); s.stop(t + dur + 0.05); s.onended = () => g.disconnect(); }
  puff(f1, f2, dur, vol, o = {}) { const c = this.c, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = this.G(0, this.sfx); s.buffer = this.noise; s.loop = true; fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 0.9; fl.frequency.setValueAtTime(f1, t); fl.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.a || dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05); s.onended = () => g.disconnect(); }
  bell(m, vol, at = 0) { const f = N(m); this.hit(f, 0.9, vol, { at, rev: 1 }); this.hit(f * 2.01, 0.5, vol * 0.42, { at, rev: 1 }); this.hit(f * 4.1, 0.16, vol * 0.18, { at }); }
  event(e, run) {
    if (e.type === 'gate') { const k = Math.min(e.streak - 1, 14); this.bell(72 + SCALE[k % 5] + 12 * Math.floor(k / 5), 0.17); }
    else if (e.type === 'miss') { this.hit(196, 0.3, 0.13, { type: 'triangle', f2: 146 }); }
    else if (e.type === 'land') { const p = clamp(e.impact / 9, 0.05, 1); if (e.airT > 0.2) { this.hit(105, 0.3, 0.62 * p + 0.12, { f2: 42 }); this.puff(700, 220, 0.34, 0.55 * p + 0.1, { type: 'lowpass', a: 0.01 }); } }
    else if (e.type === 'takeoff' && e.jump) this.puff(1200, 2600, 0.18, 0.12); else if (e.type === 'crash') { this.hit(88, 0.5, 0.75, { f2: 34 }); this.puff(1400, 260, 0.9, 0.8, { type: 'lowpass', a: 0.01 }); [0.28, 0.55].forEach((a) => { this.hit(76, 0.26, 0.34, { f2: 38, at: a }); this.puff(800, 240, 0.4, 0.4, { type: 'lowpass', a: 0.01, at: a }); }); }
    else if (e.type === 'graze') { this.puff(500, 2600, 0.42, 0.55, { q: 1.4, a: 0.16 }); this.bell(86, 0.07, 0.1); } else if (e.type === 'spin') [0, 4, 7, 12].forEach((k, i) => this.bell(74 + k, 0.10, i * 0.07)); else if (e.type === 'net') { const p = clamp(e.v / 10, 0.25, 1); this.hit(132, 0.42, 0.42 * p, { type: 'triangle', f2: 74 }); this.hit(236, 0.26, 0.16 * p, { type: 'triangle', f2: 150, at: 0.03 }); this.puff(900, 320, 0.4, 0.5 * p, { type: 'lowpass', a: 0.012 }); [0.09, 0.17, 0.27].forEach((a, i) => this.puff(2600, 1500, 0.08, (0.16 - i * 0.04) * p, { q: 2, a: 0.01, at: a })); } else if (e.type === 'pole') this.hit(320, 0.09, 0.3, { type: 'triangle', f2: 180 });
    else if (e.type === 'finish') [0, 7, 12, 16].forEach((k, i) => this.bell(67 + k, 0.13, i * 0.11));
  }
  medal(n) { const k = { gold: [0, 4, 7, 12, 16], silver: [0, 4, 7, 12], bronze: [0, 4, 7] }[n] || [0, 7]; k.forEach((m, i) => this.bell(72 + m, 0.12, i * 0.13)); }
  click() { this.hit(880, 0.06, 0.08, { type: 'triangle' }); }
  play(id) { if (this.tune === TUNES[id]) return; this.tune = TUNES[id]; this.beat = 0; this.nextT = this.c.currentTime + 0.4; this.mus.gain.setTargetAtTime(this.tune ? 0.34 : 0, this.c.currentTime, 0.8); }
  key(m, t, dur, vol) { // 柔和的琴音
    const c = this.c, g = this.G(0, null), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(N(m) * (3.2 - 1.3 * this.calm), t); f.frequency.exponentialRampToValueAtTime(N(m) * 1.2, t + dur); f.connect(g); g.connect(this.mus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); let n = 2; for (const [r, k, ty] of [[1, 1, 'triangle'], [2.003, 0.22, 'sine']]) { const o = c.createOscillator(), q = this.G(k, f); o.type = ty; o.frequency.value = N(m) * r; o.connect(q); o.start(t); o.stop(t + dur + 0.05); o.onended = () => { q.disconnect(); if (!--n) g.disconnect(); }; } }
  pad(m, t, dur, vol) { const c = this.c, g = this.G(0, null), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lerp(620, 1500, this.level) * (1 - 0.45 * this.calm); f.connect(g); g.connect(this.mus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur * 1.12); let n = 2; for (const d of [-4, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = N(m); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur * 1.15); o.onended = () => { if (!--n) g.disconnect(); }; } }
  // 按拍往前排 0.25 秒的音符；速度越快织体越满，天越暗越稀
  music() {
    const T = this.tune; if (!T) return; const sp = 60 / T.bpm, now = this.c.currentTime; if (this.nextT < now - 1) this.nextT = now + 0.05;
    while (this.nextT < now + 0.25) { const b = this.beat, t = Math.max(this.nextT, now + 0.01), q = b % 32, bar = Math.floor(q / 8), ch = T.ch[bar]; // 每半拍走一格
      if (q % 8 === 0) { for (const m of ch.slice(1)) this.pad(m, t, sp * 4, 0.020); this.key(ch[0] - 12 + (ch[0] < 46 ? 12 : 0), t, sp * 4, 0.13); }
      const arp = T.arp[b % T.arp.length]; if (this.level > 0.45 || q % 2 === 0) this.key(ch[1 + (arp % 3)] + (arp === 3 ? 12 : 0), t, sp * 1.6, 0.045 + 0.055 * this.level * (1 - 0.6 * this.calm));
      const pass = Math.floor(b / 32) % 3; if (pass !== 2 || this.level > 0.6) for (const [at, m, l] of T.mel) if (at * 2 >= q * 2 && at * 2 < q * 2 + 2 && Math.floor(at) === q) this.key(m, t + (at - q) * sp * 0.5, sp * (l * 0.5 + 1.2), 0.115 * (1 - 0.35 * this.calm));
      this.beat++; this.nextT += sp * 0.5; }
  }
}
