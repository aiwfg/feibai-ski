// 光照状态：太阳方向 → 直射光、天光、雾、天空贴图、曝光。
import * as THREE from 'three';
import { ATMOS_GLSL, lightFrom, MIE0 } from './atmos.js';
import { COMMON } from './glsl.js';
import { clamp, lerp, smooth } from '../core/mathx.js';

const V3 = THREE.Vector3;

export class Env {
  constructor(renderer, noise) {
    this.r = renderer;
    const M = () => ({ value: new THREE.Matrix4() });
    // 所有材质共享同一批 uniform 对象，改一处处处生效
    this.u = {
      uSun: { value: new V3(0, 1, 0) }, uSunC: { value: new V3() }, uSkyC: { value: new V3() }, uGndC: { value: new V3() },
      uHaze: { value: new V3() }, uHazeY: { value: 0 }, uTime: { value: 0 },
      uSkyLut: { value: null }, uNoise: { value: noise },
      uShA: { value: null }, uShB: { value: null }, uShC: { value: null }, uShS: { value: null },
      uMA: M(), uMB: M(), uMC: M(), uMS: M(), uShCen: { value: new V3() }, uShR: { value: new THREE.Vector4(1, 2, 3, 4) },
      uLamps: { value: null }, uLampI: { value: new THREE.Vector4() }, uLampC: { value: new V3() },
      uNight: { value: 0 }, uDirA: { value: new V3() }, uShT: { value: null }, uMT: M(), uLk: { value: new THREE.Vector2(-1, -1) }, uBody: { value: new THREE.Vector4() }, uMe: { value: new V3() },
    };
    this.exposure = 1;
    this.lut = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.u.uSkyLut.value = this.lut.texture;
    this.lutMat = new THREE.ShaderMaterial({
      uniforms: { uS: { value: new V3() }, uE: { value: 1 }, uMie: { value: MIE0 }, uMoonSky: { value: new V3() }, uWh: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uS, uMoonSky; uniform float uE, uWh; ${ATMOS_GLSL}
        void main(){ float a=(vUv.x-.5)*6.2831853, k=max(0.,(vUv.y-.004)/.992), e=k*k*1.5707963; vec3 d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));
        vec3 c=scatter(d,uS); float l=dot(c,vec3(.25,.6,.15)); c=mix(c,l*vec3(1.03,1.,.98),.55*uWh*exp(-e*6.5)); // 天边水汽重，颜色发白
        gl_FragColor=vec4(c*uE+uMoonSky*mix(1.6,.75,smoothstep(0.,.5,d.y)),1.); }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.lutMat); this.quad.frustumCulled = false;
    this.cam = new THREE.Camera();
    this.last = null;
  }

  // 太阳颜色和天光只跟高度角有关，算一次存成表，追光里太阳连续下落时直接插值
  light(el, mie) {
    if (this.tabMie !== mie) { this.tabMie = mie; this.tab = new Map(); }
    const q = (el + 0.2) / 0.012, i = Math.floor(q), t = q - i, at = (k) => { if (!this.tab.has(k)) { const e = k * 0.012 - 0.2; this.tab.set(k, lightFrom([0, Math.sin(e), -Math.cos(e)], mie)); } return this.tab.get(k); };
    const a = at(i), b = at(i + 1), mx = (k) => a[k].map((v, c) => v + (b[k][c] - v) * t); return { direct: mx('direct'), sky: mx('sky'), hor: mx('hor') };
  }
  // az：从正下坡方向(-z)朝右(+x)量的方位角；el：高度角（弧度）
  setSun(az, el, opt = {}) {
    const { haze = 1, mie = 1, night = 0 } = opt;
    const s = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
    const u = this.u, L = night ? null : this.light(el, MIE0 * mie), E = 20;
    if (night) {
      // 月光：很淡的冷光，天空深蓝
      u.uSun.value.set(...s); u.uSunC.value.set(0.022, 0.030, 0.046); u.uSkyC.value.set(0.0078, 0.0122, 0.0232);
      this.lutMat.uniforms.uMoonSky.value.set(0.0040, 0.0068, 0.0135);
      this.lutMat.uniforms.uE.value = 0;
    } else {
      // 太阳到地平线附近时圆面逐渐被地形挡住
      const disc = smooth(-0.012, 0.03, el);
      u.uSun.value.set(...s).normalize();
      if (el < 0.02) { const e2 = Math.max(el, 0.02); u.uSun.value.set(Math.sin(az) * Math.cos(e2), Math.sin(e2), -Math.cos(az) * Math.cos(e2)); }
      u.uSunC.value.set(...L.direct).multiplyScalar((E / Math.PI) * disc);
      { // 天光：多次散射补一点量，也别蓝得太过
        const k = L.sky, m = k[0] * 0.25 + k[1] * 0.6 + k[2] * 0.15; u.uSkyC.value.set(...k.map((v) => (m + (v - m) * 0.78) * E * 1.55));
      }
      this.lutMat.uniforms.uMoonSky.value.set(0.0016, 0.0027, 0.0055);
      this.lutMat.uniforms.uE.value = E;
      u.uSkyC.value.add(new V3(0.004, 0.006, 0.011));
    }
    // 天边哪一侧更亮；太阳越低越明显，暮色里靠它分得清起伏
    { const k = night ? 0.22 : lerp(0.85, 0.20, smooth(-0.02, 0.18, el)); u.uDirA.value.set(Math.sin(az) * k, 0, -Math.cos(az) * k); }
    // 周围雪地反上来的光
    const up = u.uSun.value.y;
    u.uGndC.value.copy(u.uSunC.value).multiplyScalar(up * 0.7).addScaledVector(u.uSkyC.value, 0.7);
    u.uHaze.value.set(8.5e-6 + 1.7e-5 * haze, 1.55e-5 + 1.8e-5 * haze, 3.1e-5 + 2.0e-5 * haze);
    this.lutMat.uniforms.uWh.value = smooth(0.0, 0.2, el); // 太阳贴近地平线时保留橙红
    this.lutMat.uniforms.uMie.value = MIE0 * mie;
    this.lutMat.uniforms.uS.value.set(...s);
    this.r.setRenderTarget(this.lut); this.r.render(this.quad, this.cam); this.r.setRenderTarget(null);
    // 曝光：让受光雪面落在合适的亮度；天黑时只补偿一部分，保留“越来越暗”的感觉
    const lum = (v) => v.x * 0.25 + v.y * 0.62 + v.z * 0.13;
    const lit = lum(u.uSunC.value) * Math.max(0.12, up + 0.1) + lum(u.uSkyC.value);
    this.lit = lit;
    const want = opt.dusk ? lerp(0.13, 0.76, smooth(-0.13, 0.15, el)) : (opt.bright || 0.86); this.exposure = night ? 5.2 : want / Math.pow(lit, 0.93);
    this.night = night;
  }
}

export const mat = (env, o) => new THREE.ShaderMaterial({
  ...o,
  defines: { ...(o.defines || {}) },
  uniforms: { ...env.u, ...(o.uniforms || {}) },
  vertexShader: (o.plainV ? '' : 'precision highp float;\n') + o.vertexShader,
  fragmentShader: COMMON + o.fragmentShader,
});
