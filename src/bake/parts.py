# 硬件部分：距离场 → 等值面。坐标沿用人体的 Blender 坐标（面朝 -y，z 向上）
import numpy as np
from skimage.measure import marching_cubes
L=np.linalg.norm
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def cap(p,a,b,ra,rb=None):
    a,b=np.array(a,float),np.array(b,float); rb=ra if rb is None else rb; d=b-a; t=np.clip(((p-a)@d)/(d@d),0,1); return L(p-(a+t[...,None]*d),axis=-1)-(ra+(rb-ra)*t)
def box(p,c,h,r): q=np.abs(p-np.array(c))-np.array(h)+r; return L(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def ell(p,c,r): r=np.array(r); q=(p-np.array(c))/r; k=L(q,axis=-1); return (k-1)*r.min()
def mesh(f,lo,hi,h):
    ax=[np.arange(l,u+h,h) for l,u in zip(lo,hi)]; g=np.stack(np.meshgrid(*ax,indexing='ij'),-1); v,t,_,_=marching_cubes(f(g).astype(np.float32),0,spacing=(h,)*3); return v+np.array(lo),t[:,::-1]
out=[]  # (顶点, 三角, 材质, 骨骼)
def add(v,t,m,b):
    c=v-v.mean(0); vol=np.einsum('ij,ij->i',c[t[:,0]],np.cross(c[t[:,1]],c[t[:,2]])).sum()  # 体积为负说明面朝里
    if vol<0: t=t[:,::-1]
    out.append((v,t,m,b)); print(m,b,len(t),'flip' if vol<0 else '')
# —— 头盔 ——
C=(0,-.040,1.594)
def shell(p): return ell(p,C,(.108,.130,.114))
def helmet(p):
    d=shell(p); x,y,z=p[...,0],p[...,1],p[...,2]
    ear=box(np.stack([np.abs(x),y,z],-1),(.080,-.022,1.535),(.024,.048,.052),.022); d=smin(d,ear,.018)
    d=smax(d,-(z-(1.503+.10*np.clip(y+.02,0,1))),.008)                 # 下沿
    d=smax(d,-box(p,(0,-.175,1.545),(.082,.082,.070),.028),.010)       # 脸部开口
    brim=box(p,(0,-.158,1.632),(.070,.020,.007),.006); d=smin(d,brim,.016)
    for s in(-1,0,1):                                                    # 顶部通风槽
        for y0 in(-.09,-.02): d=smax(d,-cap(p,(s*.040,y0-.022,1.712-.018*abs(s)-.02*(y0<-.05)),(s*.044,y0+.022,1.713-.018*abs(s)),.0085),.006)
    for s in(-1,1): d=smax(d,-cap(p,(s*.05,.045,1.675),(s*.045,.080,1.63),.0085),.006)
    return d
add(*mesh(helmet,(-.14,-.21,1.46),(.14,.11,1.74),.0045),4,'head')
add(*mesh(lambda p:smax(smax(np.abs(shell(p)-.0045)-.0032,np.abs(p[...,2]-1.578-.10*(p[...,1]+.04))-.018,.003),-(p[...,1]+.115),.003),(-.13,-.13,1.53),(.13,.11,1.63),.004),6,'head')
gg=lambda p,g:box(np.stack([p[...,0],p[...,1]-3.6*p[...,0]**2,p[...,2]],-1),(0,-.150+.002,1.572),(.083+g,.022,.040+g),.022)
add(*mesh(lambda p:smax(gg(p,0),-gg(p+np.array([0,.02,0]),-.008),.003),(-.11,-.20,1.51),(.11,-.05,1.63),.004),6,'head')
add(*mesh(lambda p:gg(p+np.array([0,-.004,0]),-.0065),(-.11,-.20,1.51),(.11,-.05,1.63),.0045),5,'head')
add(*mesh(lambda p:smin(cap(p,(0,.012,1.40),(0,-.028,1.52),.074,.070),ell(p,(0,-.10,1.512),(.055,.055,.045)),.03),(-.1,-.18,1.31),(.1,.1,1.60),.006),7,'neck')
# —— 手套（握住雪杖）——
W=np.array([.385,-.035,.865]); a=np.array([.377,-.236,-.896]); a/=L(a); b=np.array([0,-1.,0]); b-=a*(a@b); b/=L(b); c=np.cross(b,a); c*=np.sign(c[0]); R=np.stack([a,b,c])
def glove(q):
    pa=np.array([.078,0,-.012]); d=box(q,(.048,0,.014),(.050,.046,.018),.016); r=np.hypot(q[...,0]-pa[0],q[...,2]-pa[2]); th=np.arctan2(q[...,2]-pa[2],q[...,0]-pa[0])
    for bb in(-.0345,-.0115,.0115,.0345):
        ring=np.hypot(r-.0275,q[...,1]-bb)-.0128; ring=np.where((th<-.2)&(th>-1.9)&(r<.02),ring+.01,ring); d=smin(d,ring,.007)
    d=smin(d,cap(q,(.022,.040,-.004),(.060,.050,-.036),.0155,.0135),.012); d=smin(d,cap(q,(.060,.050,-.036),(.092,.040,-.034),.0135,.012),.008)
    cuff=smax(cap(q,(-.10,0,.0),(.02,0,.004),.060,.040),-(q[...,0]+.085),.006); return smin(d,cuff,.018)
v,t=mesh(glove,(-.095,-.075,-.075),(.13,.08,.075),.0042); G0=v.copy()
for s,n in((1,'L'),(-1,'R')):
    w=v@R+W; w=w*np.array([s,1,1]); add(w,t if s>0 else t[:,::-1],2,'hand'+n)
# —— 雪靴、雪板：都固定在脚骨上，直指正前方 ——
def boot(p):
    x,y,z=p[...,0],p[...,1],p[...,2]; d=smin(cap(p,(0,.050,.062),(0,-.150,.052),.052,.045),box(p,(0,-.045,.022),(.043,.165,.020),.010),.02)
    d=smin(d,box(p,(0,-.165,.016),(.036,.055,.014),.006),.006); q=p.copy(); q[...,1]=(q[...,1]-(.055-.03*(z-.09)))/1.10; d=smin(d,smax(cap(q,(0,0,.06),(0,0,.36),.056,.058),z-.27,.01),.025)
    for zz,yy in((.075,-.10),(.098,-.045)): d=smin(d,box(p,(.047,yy,zz),(.012,.012,.007),.003),.004)
    return smax(d,-z,.004)
v,t=mesh(boot,(-.08,-.25,-.004),(.08,.15,.36),.0055)
for s,n in((1,'L'),(-1,'R')):
    hi=v[:,2]>.165; w=v*np.array([s,1,1])+np.array([s*.165,.0,.0]); T=t if s>0 else t[:,::-1]; add(w,T,3,'foot'+n)
def ski(s):
    n=46; u=np.linspace(0,1,n); y=.80-1.76*u; wd=np.interp(u,[0,.02,.06,.45,.88,.955,.985,1],[.030,.086,.104,.072,.118,.106,.070,.012])/2; zc=-.056+.105*np.clip((u-.80)/.2,0,1)**2.1+.022*np.clip((.05-u)/.05,0,1)**2; th=np.interp(u,[0,.1,.45,.8,1],[.007,.010,.019,.010,.006])
    V=[];F=[]
    for i in range(n): w=wd[i]; V+=[[-w,y[i],zc[i]],[w,y[i],zc[i]],[w,y[i],zc[i]+.0025],[w*.86,y[i],zc[i]+th[i]],[-w*.86,y[i],zc[i]+th[i]],[-w,y[i],zc[i]+.0025]]
    for i in range(n-1):
        for k in range(6): p,q=i*6+k,i*6+(k+1)%6; F+=[[p,q,q+6],[p,q+6,p+6]]
    for e in(0,(n-1)*6): F+=[[e,e+k,e+k+1] if e==0 else [e,e+k+1,e+k] for k in range(1,5)]
    V=np.array(V); V[:,0]+=s*.165; return V,np.array(F)
def bx(c,h): V=np.array([[x,y,z] for x in(-1,1) for y in(-1,1) for z in(-1,1)])*np.array(h)+np.array(c); F=[[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]]; return V,np.array(F)
for s,n in((1,'L'),(-1,'R')):
    v,f=ski(s); add(v,f,8,'foot'+n)
    for c_,h_ in(((0,-.045,-.022),(.032,.20,.014)),((0,-.232,.006),(.026,.036,.020)),((0,.135,.016),(.024,.040,.030))): v,f=bx((s*.165+c_[0],c_[1],c_[2]),h_); add(v,f,12,'foot'+n)
def tube(P,rs,k=10):
    V=[];F=[]; P=np.array(P,float)
    for i,(p,r) in enumerate(zip(P,rs)):
        for j in range(k): an=j*2*np.pi/k; V.append(p+np.array([np.cos(an)*r,0,np.sin(an)*r]))
        if i:
            for j in range(k): q0=(i-1)*k+j;q1=(i-1)*k+(j+1)%k; F+=[[q0,q1,q1+k],[q0,q1+k,q0+k]]
    for e,fl in((0,1),((len(P)-1)*k,0)): F+=[[e,e+j+1,e+j] if fl else [e,e+j,e+j+1] for j in range(1,k-1)]
    return np.array(V),np.array(F)
for s,n in((1,'L'),(-1,'R')):
    def put(v,f,m): w=(v+np.array([.078,0,-.012]))@R+W; w=w*np.array([s,1,1]); add(w,f[:,::-1] if s>0 else f,m,'hand'+n)
    put(*tube([[0,y,0] for y in(.086,.082,.060,.02,-.05,-.075)],[.010,.021,.0175,.0165,.0175,.013]),2)
    put(*tube([[0,y,0] for y in(-.07,-.5,-1.08,-1.13)],[.0088,.0082,.0068,.002]),10)
    put(*tube([[0,y,0] for y in(-1.035,-1.042,-1.05,-1.056)],[.010,.046,.047,.012],14),11)
np.savez('/tmp/feibai/bake/parts.npz',n=len(out),names=np.array([o[3] for o in out]),mats=np.array([o[2] for o in out]),**{f'v{i}':o[0] for i,o in enumerate(out)},**{f'f{i}':o[1] for i,o in enumerate(out)})
print('tris',sum(len(o[1]) for o in out))
