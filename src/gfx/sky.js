// 天空：大气贴图 + 太阳圆面 + 高空卷云；夜里换成星空和月亮。
import * as THREE from 'three';
import { mat } from './env.js';
export function makeSky(env) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const u = { uIP: { value: new THREE.Matrix4() }, uCloud: { value: 0.6 }, uStars: { value: 0 }, uDisc: { value: 1 }, uMoon: { value: new THREE.Vector3(0, 1, 0) } };
  const mk = (night, dusk) => mat(env, {
    uniforms: u, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, defines: { ...(night ? { NIGHT: 1 } : {}), ...(dusk ? { DUSK: 1 } : {}) },
    vertexShader: 'varying vec2 vS; void main(){ vS=position.xy; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: /* glsl */`
    varying vec2 vS; uniform mat4 uIP; uniform float uCloud, uStars, uDisc; uniform vec3 uMoon;
    void main(){
      vec4 q=uIP*vec4(vS,1.,1.); vec3 d=normalize(q.xyz/q.w-cameraPosition); vec3 s=skyAt(d); float mu=dot(d,uSun);
      vec3 c=s;
      if(d.y>.0){ // 卷云：投到高空平面，拉成风向的丝
        vec2 p=d.xz/(d.y+.09); p=mat2(.88,.47,-.47,.88)*p; vec2 w=p*vec2(.045,.17)+uTime*vec2(.0006,.0002);
        float wr=texture(uNoise,p*.021).r; float n=texture(uNoise,w+wr*.16).r*.55+texture(uNoise,w*2.7+wr*.3+.2).r*.3+texture(uNoise,w*7.1+.6).g*.15;
        float m=smoothstep(.50,.78,n+(texture(uNoise,p*.012+.4).r-.5)*.55)*uCloud*smoothstep(.015,.16,d.y);
        float ph=.55+.9*pow(max(mu,0.),6.)+2.5*pow(max(mu,0.),60.); c=mix(c,s*.80+uSunC*.17*ph,m*.5);
      }
      #if defined(NIGHT)||defined(DUSK)
      #ifdef NIGHT
      const float stars=1.;
      #else
      float stars=uStars;
      #endif
      if(stars>0.){ vec3 a=abs(d); vec2 uv; float fc; if(a.y>a.x&&a.y>a.z){uv=d.xz/a.y;fc=1.;} else if(a.x>a.z){uv=d.zy/a.x;fc=2.;} else {uv=d.xy/a.z;fc=3.;}
        for(int i=0;i<2;i++){ float k=i==0?70.:150.; vec2 g=uv*k; vec2 id=floor(g); float h=hash12(id+fc*37.+float(i)*91.); vec2 o=vec2(hash12(id+5.1),hash12(id+9.7))*.7+.15;
          float r=length(fract(g)-o); float b=step(i==0?.86:.80,h)*pow(fract(h*57.),i==0?5.:3.); float tw=.8+.2*sin(uTime*(2.+h*5.)+h*40.);
          c+=mix(vec3(1.,.86,.72),vec3(.75,.86,1.),fract(h*91.))*b*tw*smoothstep(.13,.0,r)*(i==0?.16:.05)*smoothstep(.01,.2,d.y)*stars; }
        #ifdef NIGHT
        
        vec3 tw3=pow(abs(d),vec3(5.)); tw3/=tw3.x+tw3.y+tw3.z; float mw=texture(uNoise,d.yz*.23+.13).r*tw3.x+texture(uNoise,d.xz*.23+.47).r*tw3.y+texture(uNoise,d.xy*.23+.81).r*tw3.z; /* 三个方向平滑混合，没有换面的接缝 */ float band=exp(-pow(dot(d,normalize(vec3(.55,.35,.75)))/.23,2.)); c+=vec3(.0042,.0046,.0062)*band*smoothstep(.35,.75,mw)*smoothstep(.05,.3,d.y);
        float m=dot(d,uMoon); float disc=smoothstep(.99992,.99996,m); vec2 mu2=(d-uMoon).xy*60.; c+=vec3(.95,.93,.86)*disc*(.55+.5*texture(uNoise,mu2*.11+.3).r)*1.1+vec3(.02,.024,.032)*pow(max(m,0.),900.)+vec3(.006,.008,.012)*pow(max(m,0.),40.);
        #endif
        }
      #endif
      #ifndef NIGHT
      float el=uDisc; c+=uSunC*(smoothstep(.99996,.99999,mu)*60.+pow(max(mu,0.),1800.)*1.1+pow(max(mu,0.),180.)*.06)*el;
      #endif
      gl_FragColor=vec4(min(c,vec3(90.))*(1.+(ign(gl_FragCoord.xy)-.5)*vec3(.022,.022,.036)),1.); // 抖动，避免渐变出现色带
    }` });
  const day = mk(false), night = mk(true), dusk = mk(false, true);
  const m = new THREE.Mesh(g, day); m.frustumCulled = false; m.renderOrder = 50; // 最后画，只补没被挡住的像素
  return { mesh: m, u, setNight(n, d) { m.material = n ? night : d ? dusk : day; }, update(cam) { u.uIP.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); } };
}
