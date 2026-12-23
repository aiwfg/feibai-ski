// 终点航拍：镜头像无人机一样后退拉高，转过身来看整面山坡和刚留下的雪痕。
import * as THREE from 'three';
import { clamp, lerp, smooth } from './core/mathx.js';
export class Aerial {
  constructor(cam, course, s) {
    const c = course, end = c.endless ? s.d : c.length, span = c.endless ? Math.min(560, Math.max(160, s.d)) : c.length; this.cam = cam; this.t = 0; this.c = c;
    this.p0 = cam.position.clone(); this.q0 = cam.quaternion.clone(); this.f0 = cam.fov; const y = c.base(c.cx(end), end), mid = Math.max(end - span * 0.50, 30), my = c.base(c.cx(mid), mid); let mx = 0; for (let k = 0; k < 9; k++) mx += c.cx(end - (span * k) / 8) / 9;
    this.p1 = new THREE.Vector3(mx + span * 0.07, Math.max(y + span * 0.36, my + span * 0.24) + 24, -(end + span * 0.15 + 50)); this.look = new THREE.Vector3(mx, my - span * 0.012, -mid); this.span = span; this.drift = 0;
    const m = new THREE.Matrix4().lookAt(this.p1, this.look, new THREE.Vector3(0, 1, 0)); this.q1 = new THREE.Quaternion().setFromRotationMatrix(m); this.dur = 4.4;
  }
  get done() { return this.t >= this.dur; }
  // side：成绩面板占了一角，把山坡让到另一边；存图时不偏
  place(k, aspect, side = 1) {
    const e = k * k * k * (k * (k * 6 - 15) + 10), p = this.cam.position, up = smooth(0, 0.62, k); // 先拉高再后退，转身放在中段
    p.set(lerp(this.p0.x, this.p1.x, e), lerp(this.p0.y, this.p1.y, up * 0.55 + e * 0.45), lerp(this.p0.z, this.p1.z, e)); const g = this.c.base(p.x, -p.z) + 3; if (p.y < g) p.y = g;
    const a = Math.sin(this.drift * 0.05) * this.span * 0.05; p.x += a * e; const q = new THREE.Quaternion(), f0 = new THREE.Vector3(0, 0, -1).applyQuaternion(this.q0), d1 = this.look.clone().sub(p).normalize(), y0 = Math.atan2(f0.x, -f0.z), y1 = Math.atan2(d1.x, -d1.z); let dy = y1 - y0; while (dy > Math.PI) dy -= 6.28319; while (dy < -Math.PI) dy += 6.28319;
    const w = smooth(0.06, 0.80, k), yaw = y0 + dy * w, pi = lerp(Math.asin(clamp(f0.y, -1, 1)), Math.asin(clamp(d1.y, -1, 1)), smooth(0, 0.8, k)); this.cam.up.set(0, 1, 0); q.setFromEuler(new THREE.Euler(pi - (aspect < 0.9 ? 0.13 * w * side : 0), -yaw + (aspect > 1.2 ? 0.15 * w * side : 0), 0, 'YXZ')); this.cam.quaternion.copy(q);
    this.cam.aspect = aspect; const base = aspect > 1 ? 42 : 42 + 26 * smooth(1, 0.5, aspect); this.cam.fov = lerp(this.f0, base, e); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
  }
  update(dt, aspect) { this.t = Math.min(this.dur, this.t + dt); this.drift += dt; this.place(this.t / this.dur, aspect); }
  skip() { this.t = this.dur; }
}
