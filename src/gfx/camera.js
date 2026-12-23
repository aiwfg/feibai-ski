// 跟随镜头：在人后上方，速度快时视角略宽，转弯轻轻侧倾，落地轻震。
import * as THREE from 'three';
import { clamp, damp, lerp, wrapPi, smooth } from '../core/mathx.js';
export class Chase {
  constructor() { this.cam = new THREE.PerspectiveCamera(60, 1, 0.12, 60000); this.reset(); this.calm = false; }
  reset() { this.dir = null; this.rate = 16; this.shake = 0; this.roll = 0; this.fov = 0; this.back = 0; this.look = new THREE.Vector3(); }
  resize(a) { this.cam.aspect = a; this.a = a; this.cam.updateProjectionMatrix(); }
  bump(v) { this.shake = Math.min(1, this.shake + v); }
  update(s, c, dt, t) {
    // 摔倒时人会被弹来弹去，镜头只从原来的方向慢慢转回雪道方向
    const hv = Math.hypot(s.vx, s.vd), yaw = s.mode === 'fall' ? s.fallYaw + wrapPi(Math.atan(c.center(s.d)) - s.fallYaw) * smooth(0.15, 1, s.modeT) : hv > 2 ? Math.atan2(s.vx, s.vd) : (s.mode === 'ski' ? s.yaw : this.dir ?? 0);
    if (this.dir === null) { this.dir = yaw; this.y = s.y; this.pitchG = c.grade(s.d); }
    this.dir += wrapPi(yaw * 0.8 - this.dir) * (1 - Math.exp(-3.2 * dt));
    const k = this.calm ? 0.35 : 1, sp = smooth(8, 29, s.speed), tall = this.a < 0.8 ? 1 : 0;
    this.rate = damp(this.rate ?? 16, s.air || s.mode === 'fall' ? 7 : 16, 7, dt); this.y = damp(this.y, s.y, this.rate, dt); // 跟随快慢也渐变，落地那一帧不会顿一下
    this.pitchG = damp(this.pitchG, c.grade(s.d + 6), 2.2, dt);
    const sn = Math.sin(this.dir), cs = Math.cos(this.dir), back = 5.5 + sp * 0.9 * k + tall * 1.6, up = 2.2 + tall * 0.9 + this.pitchG * back * 0.72;
    let x = s.x - sn * back, d = s.d - cs * back, y = this.y + up;
    // 人在网里，镜头也留在网里
    const ns = c.netSide(d); if (ns && s.netIn >= 0) { const nx = c.netX(d, ns), lim = -0.5; if (ns * (s.x - c.netX(s.d, ns)) < 0.7 && ns * (x - nx) > lim) x = nx + ns * lim; }
    y = Math.max(y, c.height(x, d) + 1.25);
    this.shake = damp(this.shake, 0, 6, dt); this.sh = damp(this.sh || 0, this.shake, 40, dt); const q = this.sh * k * 0.10;
    this.cam.position.set(x + Math.sin(t * 61) * q, y + Math.sin(t * 53 + 1) * q, -d);
    const L = 13; this.look.set(s.x + sn * L, this.y + 1.05 - this.pitchG * L * 0.93, -(s.d + cs * L));
    this.roll = damp(this.roll, clamp(s.yawRate, -1.2, 1.2) * 0.045 * k * (s.air ? 0.3 : 1), 4, dt);
    this.cam.up.set(Math.sin(this.roll) * cs, Math.cos(this.roll), Math.sin(this.roll) * sn); this.cam.lookAt(this.look);
    const base = this.a > 1 ? 52 : lerp(66, 54, clamp((this.a - 0.45) / 0.55, 0, 1));
    this.cam.fov = base + sp * 9 * k; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
}
