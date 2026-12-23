// 三级缓存阴影：树影不动，所以只在走出一段距离或太阳移动后才重画；人单独一张小图，每帧画。
import * as THREE from 'three';

const depthRT = (n) => {
  const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  rt.depthTexture = d; return rt;
};
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3();

export class Shadows {
  constructor(renderer, env, scale = 1) {
    this.r = renderer; this.env = env;
    this.scene = new THREE.Scene(); this.skierScene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    const u = env.u;
    this.C = [
      { R: 34, drop: 0.05, n: 2048, move: 9, tex: u.uShA, m: u.uMA }, { R: 125, drop: 0.35, n: 2048, move: 34, tex: u.uShB, m: u.uMB }, { R: 430, drop: 1.6, n: 2048, move: 110, tex: u.uShC, m: u.uMC },
    ].map((c) => ({ ...c, rt: depthRT(Math.round(c.n * scale)), cam: new THREE.OrthographicCamera(), at: new THREE.Vector3(1e9, 0, 0), sun: new THREE.Vector3() }));
    this.sk = { R: 3.2, rt: depthRT(768), cam: new THREE.OrthographicCamera(), tex: u.uShS, m: u.uMS };
    this.sk2 = { R: 3.2, rt: depthRT(768), cam: new THREE.OrthographicCamera(), tex: u.uShT, m: u.uMT };
    for (const c of [...this.C, this.sk, this.sk2]) c.tex.value = c.rt.depthTexture;
    u.uShR.value.set(26, 100, 360, 0);
    for (const c of [...this.C, this.sk, this.sk2]) { renderer.setRenderTarget(c.rt); renderer.clear(true, true, false); } // 先清一遍，贴图才存在
    renderer.setRenderTarget(null);
  }
  reset() { for (const c of this.C) c.at.set(1e9, 0, 0); }
  setup(c, center, sun, ext, h, R) {
    const cam = c.cam; cam.left = -R; cam.right = R; cam.bottom = -ext; cam.top = ext + h; cam.near = 1; cam.far = 2 * R + 900;
    A.copy(center).addScaledVector(sun, R + 450); cam.position.copy(A); cam.up.copy(up); cam.lookAt(center);
    // 对齐到像素，重画时影子边缘不会抖
    cam.updateMatrixWorld(); const n = c.rt.width, inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const o = B.set(0, 0, 0).applyMatrix4(inv), px = (2 * R) / n, py = (2 * ext + h) / n;
    const ox = o.x - Math.round(o.x / px) * px, oy = o.y - Math.round(o.y / py) * py;
    cam.left += ox; cam.right += ox; cam.top += oy; cam.bottom += oy; cam.updateProjectionMatrix();
    c.m.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }
  // center: 人前方一点；每帧最多重画一级，避免卡顿
  update(center, sun, force = false) {
    const el = Math.max(0.05, sun.y);
    this.env.u.uShCen.value.copy(center);
    let left = force ? 9 : 1;
    for (const c of this.C) {
      const moved = Math.hypot(center.x - c.at.x, center.z - c.at.z), turned = c.sun.distanceTo(sun);
      if (left > 0 && (moved > c.move || turned > (c.R < 50 ? 0.0012 : 0.004) || force)) {
        left--; c.at.copy(center); c.sun.copy(sun);
        this.setup(c, center, sun, c.R * Math.min(1, el + 0.38), 16, c.R + c.move);
        this.draw(c, this.scene);
      }
    }
  }
  skier(pos, dir, second = false) { const k = second ? this.sk2 : this.sk; this.setup(k, pos, dir, k.R, 0, k.R); this.draw(k, this.skierScene); }
  draw(c, scene) { if (this.ground) { this.ground.visible = (c.drop || 0) < 0.1; this.ground.position.y = -(c.drop || 0); // 远两级只让树和设施投影，地形自投影会出噪点
       this.ground.updateMatrixWorld(true); } const r = this.r; r.setRenderTarget(c.rt); r.clear(true, true, false); r.render(scene, c.cam); r.setRenderTarget(null); }
}
