// 把天空、远山、雪地、树、影子组装成一个场景。
import * as THREE from 'three';
import { Env } from './env.js';
import { Terrain } from './terrain.js';
import { Forest, LOD } from './forest.js';
import { Mountains } from './mountains.js';
import { Shadows } from './shadow.js';
import { makeSky } from './sky.js';
import { Post } from './post.js';
import { Skier } from './skier.js';
import { Tracks } from './tracks.js';
import { Spray } from './spray.js';
import { Props } from './props.js';
import { Scenery } from './scenery.js';
import { damp } from '../core/mathx.js';

const D = Math.PI / 180;
// 每条雪道的天光与远山摆位
export const LOOK = {
  chenguang: { az: -74 * D, el: 17 * D, haze: 1.5, mie: 1.4, cloud: 0.8, mount: { s: 0.62, sy: 1.18, x: -1500, y: -430, z: 2600 }, wb: [1.035, 1, 0.945], snowy: [0.46, 1.02] },
  lindao: { az: 66 * D, el: 24 * D, haze: 0.8, mie: 0.8, cloud: 0.5, bright: 0.80, wood: 0.22, mount: { s: 0.62, sy: 1.18, x: 3800, y: -560, z: 3300 }, wb: [1.01, 1, 0.985], snowy: [0.26, 0.86] },
  yechang: { az: 38 * D, el: 34 * D, haze: 0.8, mie: 1, cloud: 0, night: 1, wood: 0.10, snowy: [0.40, 1.0], mount: { s: 0.62, sy: 1.25, x: -4600, y: -720, z: 3400, wood: 0.58 }, wb: [1, 1, 1] },
  zhuiguang: { az: -30 * D, el: 10.5 * D, wood: 0.12, haze: 1.1, mie: 1.3, cloud: 1.0, dusk: 1, snowy: [0.44, 1.02], mount: { s: 0.62, sy: 1.18, x: 2600, y: -700, z: 3400 }, wb: [1, 1, 1] },
};

export class World {
  constructor(renderer, A) {
    this.r = renderer; renderer.autoClear = true; renderer.setClearColor(0, 1); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
    this.scene = new THREE.Scene(); this.env = new Env(renderer, A.tex.noise);
    this.terrain = new Terrain(this.env, A.tex); this.forest = new Forest(this.env, A.tex, A.layout); this.mount = new Mountains(this.env, A.tex, A.mountH);
    this.sky = makeSky(this.env); this.shadows = new Shadows(renderer, this.env); this.post = new Post(renderer);
    this.scene.add(this.terrain.group, this.forest.group, this.mount.group, this.sky.mesh); this.shadows.ground = this.terrain.casters; this.shadows.scene.add(this.terrain.casters, this.forest.casters);
    this.skier = new Skier(this.env, A); this.scene.add(this.skier.mesh); this.shadows.skierScene.add(this.skier.cast); this.g = [0, 0];
    this.tracks = new Tracks(this.env, A.tex); this.spray = new Spray(this.env); this.props = new Props(this.env, A);
    this.scenery = new Scenery(this.env, A); this.scene.add(this.tracks.group, this.props.group, this.scenery.group); this.post.fx = this.spray; this.shadows.scene.add(this.props.casters, this.scenery.casters);
    this.scene.matrixWorldAutoUpdate = true; this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.cen = new THREE.Vector3();
  }
  setCourse(c) {
    const L = (this.look = LOOK[c.id]), n = !!L.night; this.c = c; this.env.u.uNight.value = n ? 1 : 0;
    c.floorY = L.mount.y - 6; c.wood = L.wood || 0; this.el = L.el; this.mount.group.position.set(0, 0, 0); this.mount.group.updateMatrixWorld(true); this.terrain.setCourse(c, n); this.forest.setCourse(c, n); this.mount.place(L.mount); this.sky.setNight(n, L.dusk); this.sky.u.uStars.value = 0; this.sky.u.uDisc.value = 1; this.scenery.setCourse(c, n); this.skier.setNight(n); this.tracks.setNight(n); this.spray.setNight(n); this.props.setCourse(c, n); this.restart(); this.sky.u.uCloud.value = L.cloud;
    this.sky.u.uMoon.value.set(Math.sin(L.az) * Math.cos(L.el), Math.sin(L.el), -Math.cos(L.az) * Math.cos(L.el));
    this.post.out.uniforms.uWB.value.set(...L.wb); this.sun(L.az, L.el); this.shadows.reset(); this.forest.snowy.value.set(...(L.snowy || [0.12, 0.7]));
    const far = c.endless ? 2900 : c.length + 2400; this.terrain.build(far); this.forest.build(c.endless ? 720 : c.length + 1700);
  }
  sun(az, el) { const L = this.look; this.env.setSun(az, el, L); this.env.u.uHazeY.value = -200; this.mount.sunMoved(this.env.u.uSun.value); }
  // 重来一趟：只清状态，不重建任何东西
  sunReset() { if (this.c.endless) { this.el = this.look.el; this.tick = 2; this.daylight(1, 0); this.shadows.reset(); } }
  restart() { this.skier.reset(); this.tracks.reset(); this.spray.reset(); }
  // 人被直接挪了位置：雪痕断开，旧的雪雾清掉
  moved() { this.tracks.cut(); this.spray.reset(); this.skier.p.ys = null; }
  // 物理事件 → 画面
  event(e, s) {
    if (e.type === 'land' && e.airT > 0.2) this.spray.burst(e.x, e.y ?? s.y, -e.d, s.vx, -s.vd, Math.round(14 + 40 * Math.min(1, e.impact / 7)), Math.min(1, 0.35 + e.impact / 9));
    if (e.type === 'crash') this.spray.burst(e.x, e.y, -e.d, s.vx, -s.vd, 150, 1.25);
    if (e.type === 'graze' && e.o.type === 'tree') this.spray.tree(e.o.x, e.o.y, -e.o.d, e.o.s, 26);
    if (e.type === 'net') this.spray.burst(s.x, s.y, -s.d, s.vx, -s.vd, Math.round(18 + 34 * Math.min(1, e.v / 10)), 0.75);
    if (e.type === 'pole') this.props.hit(e.gate, e.side);
  }
  // 人物动作：和物理同步推进
  pose(s, dt, time) {
    const g = this.c.grad(s.x, s.d, this.g); const gx = g[0], gd = g[1]; this.c.grad(s.x, s.d, g, true);
    if (s.mode !== 'lift') this.skier.pose(s, gx, gd, Math.atan2(-g[0], -g[1]), dt, time);
    this.tracks.add(s, this.skier.skis, this.c, s.mode === 'ski' ? !s.air : s.mode === 'fall'); this.spray.update(s, this.skier.skis, dt, gx, gd, this.c.height(s.x, s.d)); this.props.update(s.d, dt); this.props.nets3(s, dt); const q = this.skier.center; this.spray.body.value.set(q.x, q.y + 0.1, q.z, s.mode === 'fall' ? 0.35 : 1);
    if ((this.spray.shed -= dt) < 0) { this.spray.shed = 1.6 + Math.random() * 3; const T = this.c.near(s.d + 14 + Math.random() * 22).filter((o) => o.type === 'tree'); if (T.length) { const o = T[(Math.random() * T.length) | 0]; this.spray.tree(o.x, o.y, -o.d, o.s); } }
  }
  // 追光：太阳高度跟着日照走，平滑变化
  daylight(sun, dt) {
    const D = Math.PI / 180, want = (sun > 0.25 ? 10.5 * Math.pow((sun - 0.25) / 0.75, 1.55) : -8 * Math.pow(1 - sun / 0.25, 1.25)) * D; // 剩四分之一日照时太阳才落山，贴着山脊的金红色留得最久
     this.el = damp(this.el, want, 1.4, dt); this.tick = (this.tick || 0) + 1; if (this.tick % 3) return;
    this.env.setSun(this.look.az, this.el, this.look); this.sky.u.uDisc.value = Math.max(0, Math.min(1, (this.el / D + 0.7) / 0.7)); this.sky.u.uStars.value = Math.max(0, Math.min(1, (-this.el / D - 2.5) / 4)); this.scenery.glow.value = 0.12 + 0.88 * Math.max(0, Math.min(1, (3 - this.el / D) / 5));
  }
  // 人的影子：白天朝太阳，夜里跟着最近的两盏灯
  castSkier() {
    const u = this.env.u, p = this.skier.center; if (!this.look.night) { this.shadows.skier(p, u.uSun.value); return; }
    u.uMe.value.copy(p); const best = []; this.c.lamps.forEach((l, i) => { const v = new THREE.Vector3(l.x - l.side * 0.35 - p.x, l.y + 10.7 - p.y, -l.d - p.z), d2 = v.lengthSq(); if (d2 > 3600) return; best.push([1 / (d2 + 14), i, v.normalize()]); }); best.sort((a, b) => b[0] - a[0]);
    u.uLk.value.set(best[0] ? best[0][1] : -1, best[1] ? best[1][1] : -1); if (best[0]) this.shadows.skier(p, best[0][2]); if (best[1]) this.shadows.skier(p, best[1][2], true);
  }
  frame(cam, s, time, focus = null) {
    if (this.c.endless) { this.terrain.stream(s.d, 1.6); this.forest.stream(s.d + 760, 1.2); // 群山和谷底跟着人往下走，永远在远处
      const m = this.mount.group; m.position.set(0, this.c.row(s.d + 2300)[0] - this.c.row(2300)[0], -s.d * 0.97); m.updateMatrixWorld(true); }
    const u = this.env.u; u.uTime.value = time; const d = -cam.position.z;
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm);
    this.terrain.update(d, this.fr); this.mount.cull(this.fr); this.forest.update(d, cam.position); this.sky.update(cam);
    // 影子中心放在镜头前方
    const f = this.cen.set(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize().multiplyScalar(18).add(cam.position); if (focus) f.copy(focus); f.y = this.c.base(f.x, -f.z);
    this.castSkier(); this.scenery.px.value = this.tracks.u.uPx.value; this.scenery.update(time); this.shadows.update(f, u.uSun.value, this.shadows.C[0].at.x > 1e8);
    this.tracks.u.uPx.value = (Math.tan((cam.fov * Math.PI) / 360) * 2) / this.post.h; this.post.render(this.scene, cam, this.env.exposure, time);
  }
}
export { LOD };
