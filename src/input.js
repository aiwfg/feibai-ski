// 输入：键盘看 event.code（中文输入法开着也行）；触屏按住左右半边转弯、两指刹车、上划起跳。
const GAME = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);
export class Input {
  constructor(el, on) {
    this.keys = new Set(); this.touches = new Map(); this.hop = false; this.on = on; this.touchMode = !!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches; this.straight = 0; this.enabled = true;
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (GAME.has(e.code)) e.preventDefault();
      if (!e.repeat) { this.touchMode = false; if (e.code === 'Space') this.hop = true; this.on(e.code, e); }
      this.keys.add(e.code);
    }, { passive: false });
    // 手指点按钮也算触屏，第一条提示就用触屏的说法
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.touchMode = true; else if (e.pointerType === 'mouse') this.touchMode = false; }, { capture: true, passive: true });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    const xy = (t) => ({ x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: performance.now(), used: false });
    el.addEventListener('touchstart', (e) => { e.preventDefault(); this.touchMode = true; for (const t of e.changedTouches) this.touches.set(t.identifier, xy(t)); this.on('touch', e); }, { passive: false });
    el.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { const q = this.touches.get(t.identifier); if (!q) continue; q.x = t.clientX; q.y = t.clientY;
      // 往上轻扫：0.3 秒内上移 36 像素以上，而且主要是竖着动
      if (!q.used && performance.now() - q.t0 < 320 && q.y0 - q.y > 36 && q.y0 - q.y > Math.abs(q.x - q.x0) * 1.2) { q.used = true; this.hop = true; } if (q.used && performance.now() - q.t0 > 420) { q.used = false; q.t0 = -1e9; } } }, { passive: false });
    const end = (e) => { e.preventDefault(); for (const t of e.changedTouches) this.touches.delete(t.identifier); }; el.addEventListener('touchend', end, { passive: false }); el.addEventListener('touchcancel', end, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault()); for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
  }
  clear() { this.keys.clear(); this.touches.clear(); this.hop = false; this.straight = 0; }
  // 读一帧的操作
  read(dt, air) {
    const k = this.keys, h = (a, b) => k.has(a) || k.has(b); let steer = (h('ArrowRight', 'KeyD') ? 1 : 0) - (h('ArrowLeft', 'KeyA') ? 1 : 0), brake = h('ArrowDown', 'KeyS'), tuck = h('ArrowUp', 'KeyW');
    if (this.touchMode) {
      const now = performance.now(), T = [...this.touches.values()].filter((t) => !t.used); steer = 0;
      if (T.length >= 2 && T.every((t) => now - t.t0 > 90)) brake = !air; if (T.length && !brake) { const t = T[0]; steer = t.x < innerWidth / 2 ? -1 : 1; }
      this.straight = steer || brake || air ? 0 : this.straight + dt; tuck = this.straight > 0.9; // 直行片刻后自动俯身
    }
    const jump = this.hop; this.hop = false; return { steer, brake, tuck, jump };
  }
}
