# 生成挂雪云杉枝：主枝、下垂侧枝、针叶、体素化的积雪。输出 npz 给 Blender 渲染
import numpy as np, sys
from scipy.ndimage import gaussian_filter
from skimage.measure import marching_cubes
OUT='/tmp/feibai/bake/tree/'
def noise3(shape,cell,rng):
    s=[int(np.ceil(n/cell))+3 for n in shape]; g=rng.random(s)
    from scipy.ndimage import zoom
    z=zoom(g,[ (n+cell*2)/ (k-1) for n,k in zip(shape,s)],order=1); return z[:shape[0],:shape[1],:shape[2]]
def make(idx,seed,snow,droop,density):
    R=np.random.default_rng(seed); L=2.2
    segs=[] # (p0,p1,radius,level)
    def curve(p,dirv,length,n,sag,lift,wob):
        pts=[p]; d=dirv/np.linalg.norm(dirv); st=length/n
        for i in range(n):
            t=i/n
            d=d+np.array([0,0,-sag*(1-t)*st+lift*t*st])+R.normal(0,wob,3)*st; d/=np.linalg.norm(d)
            pts.append(pts[-1]+d*st)
        return np.array(pts)
    main=curve(np.zeros(3),np.array([1,0,.05]),L,44,droop*.35,droop*.45,.12)
    for a,b,t in zip(main[:-1],main[1:],np.linspace(0,1,44)): segs.append((a,b,.017*(1-t)+.004,0))
    tips=[]
    n2=int(54*density)
    for i in range(n2):
        t=.05+.93*(i+R.random()*.6)/n2
        k=t*44; j=int(min(k,43)); p=main[j]+(main[j+1]-main[j])*(k-j); ax=main[j+1]-main[j]; ax/=np.linalg.norm(ax)
        side=1 if i%2 else -1
        ln=(.72*np.sin(np.pi*min(1,t*1.02)**.62)**.8*(1-t*.42)+.07)*R.uniform(.7,1.12)
        ang=np.radians(R.uniform(44,64)-t*14)
        d=ax*np.cos(ang)+np.array([-ax[1],ax[0],0])*side*np.sin(ang)+np.array([0,0,R.uniform(-.12,.1)])
        c=curve(p,d,ln,12,droop*R.uniform(.9,1.9),.25,.35)
        for a,b,q in zip(c[:-1],c[1:],np.linspace(0,1,12)): segs.append((a,b,.0055*(1-q)+.0015,1))
        n3=int(ln/.048)
        for m in range(n3):
            q=.1+.86*(m+R.random()*.5)/max(1,n3); kk=q*12; jj=int(min(kk,11)); pp=c[jj]+(c[jj+1]-c[jj])*(kk-jj); aa=c[jj+1]-c[jj]; aa/=np.linalg.norm(aa)
            s3=1 if m%2 else -1; l3=(.17*(1-q*.6)+.02)*R.uniform(.6,1.2)*min(1,ln/.4)
            an=np.radians(R.uniform(38,58)); dd=aa*np.cos(an)+np.array([-aa[1],aa[0],0])*s3*np.sin(an)+np.array([0,0,R.uniform(-.35,.12)])
            cc=curve(pp,dd,l3,4,1.4,.1,.5)
            for a,b in zip(cc[:-1],cc[1:]): segs.append((a,b,.0013,2))
    A=np.array([s[0] for s in segs]);B=np.array([s[1] for s in segs]);rad=np.array([s[2] for s in segs]);lev=np.array([s[3] for s in segs])
    # 针叶：沿每段小枝撒，朝前上方张开
    ln=np.linalg.norm(B-A,axis=1); cnt=np.where(lev==0,ln*600,ln*1150)
    cnt=np.floor(cnt+R.random(len(cnt))).astype(int); I=np.repeat(np.arange(len(A)),cnt); n=len(I); t=R.random(n)[:,None]
    P=A[I]*(1-t)+B[I]*t; ax=(B-A)[I]; ax/=np.linalg.norm(ax,axis=1)[:,None]
    v=R.normal(size=(n,3)); v[:,2]=v[:,2]*.75+.22; v-=ax*(v*ax).sum(1)[:,None]; v/=np.linalg.norm(v,axis=1)[:,None]
    D=ax*R.uniform(.45,.95,n)[:,None]+v; D/=np.linalg.norm(D,axis=1)[:,None]
    nl=R.uniform(.016,.029,n)[:,None]; W=np.cross(D,v); W/=np.linalg.norm(W,axis=1)[:,None]+1e-9; w=.0016
    U=np.cross(D,W)
    V=np.concatenate([P+W*w,P-W*w*.5+U*w*.87,P-W*w*.5-U*w*.87,P+D*nl],0).astype(np.float32); o=np.arange(n)
    F=np.concatenate([np.stack([o,o+n,o+3*n],1),np.stack([o+n,o+2*n,o+3*n],1),np.stack([o+2*n,o,o+3*n],1)],0).astype(np.int32)
    # 小枝：三棱管
    m=len(A); d=(B-A)/np.maximum(ln,1e-6)[:,None]; h=np.where(np.abs(d[:,2:3])<.9,[[0,0,1.]],[[1.,0,0]]); s1=np.cross(d,h); s1/=np.linalg.norm(s1,axis=1)[:,None]; s2=np.cross(d,s1)
    TV=[];
    for e in (A,B):
        for k in range(3):
            a=k*2.0944; TV.append(e+(s1*np.cos(a)+s2*np.sin(a))*rad[:,None])
    TV=np.concatenate(TV,0).astype(np.float32); o=np.arange(m); TF=[]
    for k in range(3):
        a=o+k*m; b=o+((k+1)%3)*m; TF+= [np.stack([a,b,b+3*m],1),np.stack([a,b+3*m,a+3*m],1)]
    TF=np.concatenate(TF,0).astype(np.int32)
    # 积雪：体素里撒密度，模糊后取等值面
    vx=.0095; lo=np.array([-.12,-1.0,-.95]); hi=np.array([L+.15,1.0,.4]); sh=np.ceil((hi-lo)/vx).astype(int); G=np.zeros(sh,np.float32)
    k=8; tt=np.linspace(0,1,k)
    wgt=np.where(lev==0,2.6,np.where(lev==1,1.5,.62))
    # 雪结成团：低频噪声决定哪里厚
    nz=noise3(sh,int(.13/vx),R)*.5+noise3(sh,int(.045/vx),R)*.5
    for q in tt:
        p=A*(1-q)+B*q; p=p+np.array([0,0,.018]); ijk=((p-lo)/vx).astype(int); ok=np.all((ijk>=0)&(ijk<sh),1); ijk=ijk[ok]
        np.add.at(G,(ijk[:,0],ijk[:,1],ijk[:,2]),(wgt*ln)[ok]/k*30)
    G=gaussian_filter(G,[1.75,1.75,1.35]); ref=np.percentile(G[G>G.max()*.01],72)
    G=np.minimum(G/ref,1.5)*np.clip((nz-.5)*3.6+snow,0,1.5)
    G=gaussian_filter(G,[.9,.9,.8]); lvl=.4
    SV,SF,_,_=marching_cubes(G,lvl); SV=(SV*vx+lo).astype(np.float32); SV[:,2]+=.004
    np.savez(f'{OUT}branch{idx}.npz',nv=V,nf=F,tv=TV,tf=TF,sv=SV,sf=SF[:,::-1].astype(np.int32))
    print(idx,'needles',n,'snow tris',len(SF),'bbox',V.min(0),V.max(0))
if __name__=='__main__':
    i=int(sys.argv[1]); cfg=[(11,.78,.6,1.15),(23,.56,.75,1.1),(37,.36,.65,1.05)][i]; make(i,*cfg)
