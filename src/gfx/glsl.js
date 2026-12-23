// 所有材质共用的着色代码：天空取样、雾、阴影、雪面光照、夜场灯光。
export const COMMON = /* glsl */`
precision highp float; precision highp sampler2DShadow;
#define PI 3.14159265
uniform vec3 uSun, uSunC, uSkyC, uGndC, uHaze; uniform float uTime, uHazeY;
uniform sampler2D uSkyLut, uNoise;
uniform sampler2DShadow uShA, uShB, uShC, uShS; uniform mat4 uMA, uMB, uMC, uMS;
uniform vec3 uShCen; uniform vec4 uShR; // 三级阴影的半径
float sat(float x){ return clamp(x,0.,1.); }
vec3 skyAt(vec3 d){ float e=asin(clamp(d.y,0.,1.)); return texture(uSkyLut,vec2(atan(d.x,-d.z)/6.2831853+.5,sqrt(e/1.5707963)*.992+.004)).rgb; }
// 空气透视：越远越淡越蓝，散射光直接取天边的颜色
vec3 haze(vec3 c, vec3 wp){
  vec3 v=wp-cameraPosition; float L=length(v); vec3 d=v/L;
  float k=exp(-max(0.,(wp.y+cameraPosition.y)*.5-uHazeY)/900.);
  vec3 T=exp(-uHaze*L*(.35+.65*k)); vec3 q=normalize(vec3(d.x,max(d.y,.015),d.z));
  return c*T+skyAt(q)*(1.-T);
}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float pcf(sampler2DShadow m, vec3 p, float r, float a){
  vec2 t=r/vec2(textureSize(m,0)); float s=0., c=cos(a), k=sin(a); mat2 R=mat2(c,k,-k,c);
  s+=texture(m,vec3(p.xy+R*vec2(-.94,-.17)*t,p.z)); s+=texture(m,vec3(p.xy+R*vec2(.34,.93)*t,p.z));
  s+=texture(m,vec3(p.xy+R*vec2(.76,-.52)*t,p.z)); s+=texture(m,vec3(p.xy+R*vec2(-.31,.28)*t,p.z));
  s+=texture(m,vec3(p.xy+R*vec2(-.2,-.86)*t,p.z)); return s*.2;
}
bool inside(vec3 p){ return all(greaterThan(p,vec3(.004)))&&all(lessThan(p,vec3(.996))); }
#ifdef NIGHT
float skierShadow(vec3 wp){ return 1.; }
#else
float skierShadow(vec3 wp){ vec3 s=(uMS*vec4(wp,1.)).xyz; return inside(s)?pcf(uShS,s,1.4,ign(gl_FragCoord.xy)*6.28):1.; }
#endif
float sunShadow(vec3 wp, vec3 n){
  float r=length(wp.xz-uShCen.xz), j=ign(gl_FragCoord.xy), a=j*6.28; float s=1.; r*=1.+(j-.5)*.16;
  float nb=1.-sat(dot(n,uSun));
  if(r<uShR.x){ vec3 q=(uMA*vec4(wp+n*(.03+.09*nb),1.)).xyz; if(inside(q)) s=pcf(uShA,q,2.1,a); }
  else if(r<uShR.y){ vec3 q=(uMB*vec4(wp+n*(.12+.3*nb),1.)).xyz; if(inside(q)) s=pcf(uShB,q,1.5,a); }
  else if(r<uShR.z){ vec3 q=(uMC*vec4(wp+n*(.5+.9*nb),1.)).xyz; if(inside(q)) s=pcf(uShC,q,1.2,a); s=mix(s,1.,smoothstep(uShR.z*.8,uShR.z,r)); }
  return s;
}
uniform vec3 uDirA; // 天边亮的一侧（水平方向 × 强度）
#ifdef NIGHT
uniform sampler2D uLamps; uniform vec4 uLampI; uniform vec3 uLampC; // uLampI: 起点 d、间距、数量
#ifdef LAMPSH
uniform sampler2DShadow uShT; uniform mat4 uMT; uniform vec2 uLk; uniform vec3 uMe;
float lampSh(sampler2DShadow m, mat4 M, vec3 p){ vec3 s=(M*vec4(p,1.)).xyz; return inside(s)?pcf(m,s,2.6,ign(gl_FragCoord.xy)*6.28):1.; }
#endif
vec3 lampLight(vec3 p, vec3 n, float wrap, out vec3 dirSum){
  vec3 L=vec3(0.); dirSum=vec3(0.,1e-3,0.); float f=(-p.z-uLampI.x)/uLampI.y; int i0=int(floor(f+.5))-1;
  #ifdef LAMPSH
  bool nearMe=distance(p,uMe)<9.;
  #endif
  for(int k=0;k<3;k++){ int i=i0+k; if(i<0||float(i)>=uLampI.z) continue; vec4 q=texelFetch(uLamps,ivec2(i%256,i/256),0);
    vec3 v=q.xyz-p; float d2=dot(v,v); vec3 l=v*inversesqrt(d2); float c=sat((dot(n,l)+wrap)/(1.+wrap));
    float cone=smoothstep(.30,.86,l.y); float I=q.w*cone/(d2+70.);
    #ifdef LAMPSH
    if(nearMe&&c>0.){ if(float(i)==uLk.x) c*=lampSh(uShS,uMS,p); else if(float(i)==uLk.y) c*=lampSh(uShT,uMT,p); }
    #endif
    L+=uLampC*(c*I); dirSum+=l*I; }
  dirSum=normalize(dirSum); return L; }
#else
vec3 lampLight(vec3 p, vec3 n, float wrap, out vec3 d){ d=vec3(0.,1.,0.); return vec3(0.); }
#endif
vec3 gLamp, gLampD; // 最近一次雪面着色用到的灯光，闪光直接复用
// 雪：扩散里带一点透光，逆光时有前向散射的亮面
vec3 shadeSnow(vec3 alb, vec3 N, vec3 V, vec3 P, float sh, float ao){
  float nl=dot(N,uSun); vec3 w=vec3(.05,.07,.11); vec3 d=max(vec3(0.),(nl+w)/(1.+w));
  vec3 H=normalize(V+uSun); float nh=max(dot(N,H),0.), fr=pow(1.-max(dot(V,N),0.),4.);
  float sp=(pow(nh,26.)*.16+pow(nh,140.)*.12)*(.25+fr*1.6)*step(0.,nl);
  vec3 ld; vec3 lamp=lampLight(P,N,.12,ld); gLamp=lamp; gLampD=ld;
  // 背着光的陡坡：天光不会掉到零，对面雪地还会反一点暖光回来
  float da=dot(N,uDirA); vec3 amb=(mix(uGndC,uSkyC,N.y*.5+.5)*max(.62,1.+da)+uGndC*.30*clamp(-da,0.,1.))*ao;
  return alb*(uSunC*d*sh*mix(1.,ao,.35)+amb+lamp*mix(1.,ao,.5))+uSunC*sp*sh;
}
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// 零星闪光：每个雪粒一个随机朝向，正好把太阳反射进眼睛才亮
float glint(vec2 uv, vec3 V, vec3 l, float dist){
  float s=0.; vec3 H=normalize(V+l);
  for(int i=0;i<2;i++){ float cell=i==0?.011:.034; float a=i==0?smoothstep(11.,5.,dist):smoothstep(5.,9.,dist)*smoothstep(34.,18.,dist); if(a<=0.) continue;
    vec2 p=uv/cell, c=floor(p), f=fract(p)-.5; float h1=hash12(c), h2=hash12(c+71.7), h3=hash12(c+13.1);
    vec3 g=normalize(vec3((h1-.5)*1.5,1.,(h2-.5)*1.5)); float k=smoothstep(.9965,.9995,dot(g,H))*step(.62,h3);
    s+=k*a*smoothstep(.42,.1,length(f+(vec2(h2,h1)-.5)*.3)); }
  return s;
}
`;
