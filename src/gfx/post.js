// 后期：高动态画面 → 很轻的光晕 → 曝光、电影色调、暗角、细颗粒。
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.w = this.h = 0;
    this.cam = new THREE.Camera(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 vUv;' + fs, uniforms: u, depthTest: false, depthWrite: false });
    this.down = M(`uniform sampler2D t; uniform vec2 px; uniform float uE, uFirst; void main(){ vec3 c=vec3(0.); float w=0.;
      for(int i=0;i<4;i++){ vec2 o=(vec2(float(i&1),float(i>>1))-.5)*2.; vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(1e3)); if(uFirst>.5){ s*=uE; float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.9,2.6,l); s=min(s,vec3(14.)); float k=1./(1.+l); c+=s*k; w+=k; } else { c+=s; w+=1.; } }
      gl_FragColor=vec4(c/w,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, uE: { value: 1 }, uFirst: { value: 1 } });
    this.up = M('uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*2.; c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1.,-1.)).rgb+texture2D(t,vUv-px*vec2(1.,-1.)).rgb; gl_FragColor=vec4(c/16.*k,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.up.blending = THREE.CustomBlending; this.up.blendSrc = THREE.OneFactor; this.up.blendDst = THREE.OneFactor; this.up.transparent = true;
    this.out = M(`uniform sampler2D t, b, f; uniform float uFx, uWhite; uniform vec3 uWC; uniform float uE, uBloom, uTime, uVig, uFade, uSat; uniform vec3 uTint, uWB;
      // 中间段保持线性、两头柔和压缩，雪面亮部留得住层次
      vec3 tone(vec3 x){ const float P=1.,a=1.04,m=.24,l=.36,c=1.28; float l0=(P-m)*l/a, S0=m+l0, S1=m+a*l0, C2=a*P/(P-S1), CP=-C2/P;
        vec3 w0=1.-smoothstep(0.,m,x), w2=step(m+l0,x), w1=1.-w0-w2; vec3 T=m*pow(x/m,vec3(c)), S=P-(P-S1)*exp(CP*(x-S0)), L=m+a*(x-m); return T*w0+L*w1+S*w2; }
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){ vec3 c=texture2D(t,vUv).rgb; if(uFx>.5){ vec4 s=texture2D(f,vUv); c=c*(1.-s.a)+s.rgb; } // 合上雪雾
        c=min(c*uE,vec3(60.)); vec3 bl=texture2D(b,vUv).rgb; c=c*(1.-uBloom*.35)+bl*uBloom; c*=uWB;
        vec2 q=vUv-.5; c*=1.-dot(q,q)*uVig; if(uWhite>0.){ vec2 p=q*vec2(1.6,1.)+vec2(uTime*.9,uTime*.25); float n=.5+.25*sin(p.x*7.+sin(p.y*9.+uTime*3.)*1.3)+.25*sin(p.y*13.-p.x*5.+uTime*4.); float w=smoothstep(0.,1.,uWhite*1.7-.7*(1.-n)); c=mix(c,uWC*(.90+.16*n),w); } // 送回雪道时盖一层吹雪
        float lum=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),mix(vec3(lum),c,uSat)); 
        float pk=max(c.r,max(c.g,c.b)); c=mix(c,vec3(pk),smoothstep(1.2,9.,pk)*.55); c=tone(min(c,vec3(14.))); /* 太亮的值先钳住，指数函数在极大值上会出黑点 */ c=mix(c*uTint,c,smoothstep(0.,.5,lum));
        c=clamp(c,0.,1.); c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*(1.6/255.)*(1.+2.*(1.-min(lum,1.))); gl_FragColor=vec4(c*uFade,1.); }`,
      { t: { value: null }, b: { value: null }, f: { value: null }, uFx: { value: 0 }, uWhite: { value: 0 }, uWC: { value: new THREE.Vector3(1, 1, 1) }, uE: { value: 1 }, uBloom: { value: 0.06 }, uTime: { value: 0 }, uVig: { value: 0.34 }, uFade: { value: 1 }, uSat: { value: 1.03 }, uTint: { value: new THREE.Vector3(0.96, 0.99, 1.05) }, uWB: { value: new THREE.Vector3(1, 1, 1) } });
  }
  size(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.frt = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mips = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false })); }
  }
  dispose() { if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); this.frt.dispose(); this.mips.forEach((m) => m.dispose()); } }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.quad, this.cam); }
  render(scene, cam, exposure, time, target = null) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(true, true, false); r.render(scene, cam);
    // 雪雾：半分辨率、16 位浮点，叠几十层颜色也不偏
    const fx = this.fx, live = fx && fx.alive; if (live) { fx.depth.value = this.rt.depthTexture; fx.pj.value.set(1 / this.frt.width, 1 / this.frt.height, cam.near, cam.far); r.getClearColor(this.cc ||= new THREE.Color()); const ca = r.getClearAlpha(); r.setRenderTarget(this.frt); r.setClearColor(0, 0); r.clear(true, false, false); r.render(fx.scene, cam); r.setClearColor(this.cc, ca); }
    let src = this.rt; const D = this.down.uniforms; D.uE.value = exposure;
    this.mips.forEach((m, i) => { D.t.value = src.texture; D.px.value.set((i ? 0.5 : 1) / src.width, (i ? 0.5 : 1) / src.height); D.uFirst.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    const ac = r.autoClear; r.autoClear = false; const U = this.up.uniforms;
    for (let i = this.mips.length - 1; i > 0; i--) { U.t.value = this.mips[i].texture; U.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); U.k.value = 1.0; this.pass(this.up, this.mips[i - 1]); }
    r.autoClear = ac; const O = this.out.uniforms; O.t.value = this.rt.texture; O.b.value = this.mips[0].texture; O.uE.value = exposure; O.f.value = this.frt.texture; O.uFx.value = live ? 1 : 0; O.uTime.value = time; this.pass(this.out, target); r.setRenderTarget(null);
  }
}
