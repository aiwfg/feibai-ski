// 远山：真实高程（美国 3DEP）的网格 + 法线贴图；四面都有山，谷底是盖着雪的平原和成片的林子。
import * as THREE from 'three';
import { mat } from './env.js';
const W = 560, H = 256, SPAN_U = 35328, SPAN_V = 16284;

const VS = 'varying vec2 vUv; varying vec3 vP; varying float vH; void main(){ vUv=uv; vH=position.y; vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }';
const FS = /* glsl */`
varying vec2 vUv; varying vec3 vP; varying float vH; uniform sampler2D uMN, uHz; uniform float uSY, uTreeLine, uFlip, uWood; uniform vec2 uRot;
void main(){
  vec3 V=normalize(cameraPosition-vP); vec2 m=vP.xz/1000.; float dist=length(cameraPosition-vP);
  vec4 f0=texture(uNoise,m*.21+.4), f4=texture(uNoise,m*.50+.1), f1=texture(uNoise,m*1.4), f2=texture(uNoise,m*5.9);
  #ifdef FLAT
  vec3 n=vec3(0.,1.,0.); float snow=1., slope=0., hz=-1., h=8.;
  #else
  vec3 t=texture(uMN,vUv).rgb; vec2 a=t.xy*2.-1.; float nz=sqrt(max(.02,1.-dot(a,a))), h=vH;
  vec3 n=normalize(vec3(a.x*uSY*uFlip,nz,-a.y*uSY)); float slope=1.-n.y;
  vec2 k=vUv*vec2(${SPAN_U / 1000},${SPAN_V / 1000}); vec4 g2=texture(uNoise,k*3.7), g3=texture(uNoise,k*11.);
  float snow=smoothstep(.20,.66,t.b+(g2.g-.5)*.55+(g3.b-.5)*.35);
  n=normalize(n+vec3(g3.r-.5,0.,g3.g-.5)*(.22+.7*(1.-snow))+vec3(g2.r-.5,0.,g2.b-.5)*.25);
  n=vec3(n.x*uRot.y+n.z*uRot.x,n.y,-n.x*uRot.x+n.z*uRot.y); float hz=texture(uHz,vUv).r;
  #endif
  vec3 rock=mix(vec3(.115,.112,.115),vec3(.215,.200,.190),f2.r)*mix(.78,1.18,f1.g);
  vec3 alb=mix(rock,vec3(.90,.92,.95),snow);
  // 山林：沿山脚连成带，谷底只跟着河道走；边缘由零散的树打碎，不出现整齐的色块
  float tl=uTreeLine+(f4.r-.5)*520.+(f1.r-.5)*260.; float warp=(f1.r-.5)*.16+(f1.g-.5)*.05;
  float riv=abs(f0.r-.5+warp*.35), band=smoothstep(.20,.05,riv+(f1.g-.5)*.10)*smoothstep(.40,.60,f4.r*.7+f1.r*.3+.06);
  float foot=smoothstep(15.,170.,h+(f4.r-.5)*150.)*smoothstep(tl+110.,tl-110.,h)*smoothstep(.46,.28,slope); float cover=mix(band*.86,.93-.62*smoothstep(.56,.70,f4.r*.6+f1.r*.4),foot);
  float grit=f1.g*.45+f2.g*.35+f2.b*.20; float wood=smoothstep(-.10,.13,cover-grit-.06); wood*=mix(.55,1.,cover);
  float tex=mix(.75+.5*f2.g,1.,smoothstep(4000.,14000.,dist)); alb=mix(alb,vec3(.046,.064,.060)*tex+vec3(.080,.088,.098)*f2.r,wood*uWood);
  float el=asin(clamp(uSun.y,-1.,1.)); float sh=smoothstep(-.012,.02,el-hz);
  float nl=dot(n,uSun); vec3 w=vec3(.04,.05,.08)*snow; float ao=.62+.38*n.y;
  vec3 c=alb*(uSunC*max(vec3(0.),(nl+w)/(1.+w))*sh+mix(uGndC*.8,uSkyC,n.y*.5+.5)*ao);
  gl_FragColor=vec4(haze(c,vP),1.);
}`;

export class Mountains {
  constructor(env, tex, bin) {
    this.env = env; this.r = env.r; this.wood = { value: 0.9 };
    const q = new Uint16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + W * H * 2));
    const P = new Float32Array(W * H * 3), uv = new Float32Array(W * H * 2), hh = new Float32Array(W * H);
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const o = v * W + u; const e = Math.min(u, W - 1 - u, v * 2, H - 1 - v) / 14, h = (q[o] / 65535) * 2400 + 1900 - 2040; hh[o] = h;
      P[o * 3] = (u / (W - 1) - 0.5) * SPAN_U; P[o * 3 + 1] = e < 1 ? h * e * e * (3 - 2 * e) - 40 * (1 - e) : h; /* 边缘沉到谷底以下，看不到断口 */ P[o * 3 + 2] = -(v / (H - 1)) * SPAN_V; uv[o * 2] = (u + 0.5) / W; uv[o * 2 + 1] = (v + 0.5) / H; }
    const ix = new Uint32Array((W - 1) * (H - 1) * 6); let k = 0;
    for (let v = 0; v < H - 1; v++) for (let u = 0; u < W - 1; u++) { const a = v * W + u, b = a + W; ix[k++] = a; ix[k++] = a + 1; ix[k++] = b; ix[k++] = a + 1; ix[k++] = b + 1; ix[k++] = b; }
    const g = (this.geo = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingBox();
    // 左右和背后的山用一半密度，看不出差别
    const hx = []; for (let v = 0; v < H - 2; v += 2) for (let u = 0; u < W - 2; u += 2) { const a = v * W + u, b = a + W * 2; hx.push(a, a + 2, b, a + 2, b + 2, b); } const half = new THREE.BufferGeometry(); half.setAttribute('position', g.attributes.position); half.setAttribute('uv', g.attributes.uv); half.setIndex(hx); half.boundingBox = g.boundingBox;
    const ht = new THREE.DataTexture(hh, W, H, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
    // 每个像素朝太阳方向的遮挡仰角：太阳低于它就在影子里，日落时影子会沿山往上爬
    this.hMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uH: { value: ht }, uDir: { value: new THREE.Vector2() }, uSY: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uH; uniform vec2 uDir; uniform float uSY;
        float hs(vec2 uv){ vec2 p=uv*vec2(${W}.,${H}.)-.5, i=floor(p), f=p-i; ivec2 a=ivec2(i), m=ivec2(${W - 1},${H - 1});
          #define T(x,y) texelFetch(uH,clamp(a+ivec2(x,y),ivec2(0),m),0).r
          return mix(mix(T(0,0),T(1,0),f.x),mix(T(0,1),T(1,1),f.x),f.y); }
        void main(){ float h0=hs(vUv), t=0., s=0.; for(int i=0;i<110;i++){ t+=40.+float(i)*2.4; vec2 q=vUv+uDir*t/vec2(${SPAN_U}.,${SPAN_V}.); if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) break; s=max(s,(hs(q)-h0-12.)*uSY/t); } gl_FragColor=vec4(atan(s),0.,0.,1.); }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.hMat); this.quad.frustumCulled = false; this.cam = new THREE.Camera(); this.group = new THREE.Group();
    this.set = [0, 1, 2, 3].map((i) => { const hz = new THREE.WebGLRenderTarget(i ? 560 : 1120, i ? 256 : 512, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false });
      const m = new THREE.Mesh(i ? half : g, mat(env, { vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, uniforms: { uMN: { value: tex.mount }, uHz: { value: hz.texture }, uSY: { value: 1 }, uFlip: { value: 1 }, uRot: { value: new THREE.Vector2(0, 1) }, uTreeLine: { value: 760 }, uWood: this.wood } })); m.renderOrder = 20 + i; m.frustumCulled = false; this.group.add(m); return { hz, m }; });
    // 谷底：一大块平原，四面的山都从这里起来
    const R = [900, 1500, 2300, 3400, 5000, 7200, 10500, 15000, 22000, 34000], n = 48, fp = [], fi = []; for (const r of R) for (let i = 0; i < n; i++) fp.push(Math.cos((i / n) * 6.28318) * r, 0, Math.sin((i / n) * 6.28318) * r); fp.push(0, 0, 0);
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); fi.push(a, b, a + n, b, b + n, a + n); } for (let i = 0; i < n; i++) fi.push(R.length * n, (i + 1) % n, i);
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fp), 3)); f.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((fp.length / 3) * 2), 2)); f.setIndex(fi);
    this.floor = new THREE.Mesh(f, mat(env, { vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, defines: { FLAT: 1 }, uniforms: { uTreeLine: { value: 760 }, uWood: this.wood } })); this.floor.frustumCulled = false; this.floor.renderOrder = 25; this.group.add(this.floor);
  }
  // 摆位：正面主山，左右和背后各一段，尺度和镜像不同，看不出是同一片
  place(c) {
    this.wood.value = c.wood ?? 0.9;
    const S = c.s, y = c.y; const put = (i, rot, x, z, s, sy, flip) => { const { m } = this.set[i], u = m.material.uniforms; m.scale.set(s * flip, s * sy, s); m.rotation.y = rot; m.position.set(x, y, z); m.updateMatrixWorld(true); u.uSY.value = sy; u.uFlip.value = flip; u.uRot.value.set(Math.sin(rot), Math.cos(rot)); };
    put(0, 0, c.x, -c.z, S, c.sy, 1); put(1, -1.30, c.x + 7400, -c.z - 1800, S * 0.84, c.sy * 1.05, -1); put(2, 1.28, c.x - 7600, -c.z - 1500, S * 0.90, c.sy * 1.0, -1); put(3, Math.PI, c.x - 2500, 5200, S * 0.9, c.sy, 1);
    this.floor.position.set(0, y - 6, -1500); this.floor.updateMatrixWorld(true);
  }
  // 不在镜头里的山不画
  cull(fr) { for (const { m } of this.set) m.visible = fr.intersectsBox((this.bx ||= new THREE.Box3()).copy(this.geo.boundingBox).applyMatrix4(m.matrixWorld)); }
  sunMoved(sun) {
    for (const { hz, m } of this.set) { const u = m.material.uniforms, a = m.rotation.y, x = sun.x * Math.cos(a) - sun.z * Math.sin(a), z = sun.x * Math.sin(a) + sun.z * Math.cos(a);
      this.hMat.uniforms.uDir.value.set(x * u.uFlip.value, -z).normalize(); this.hMat.uniforms.uSY.value = u.uSY.value; this.r.setRenderTarget(hz); this.r.render(this.quad, this.cam); }
    this.r.setRenderTarget(null);
  }
}
