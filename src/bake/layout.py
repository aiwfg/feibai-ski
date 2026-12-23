# 四种云杉的枝条排布，近处枝片和远景烘焙共用同一份，切换时轮廓才对得上
import numpy as np, json
def tree(seed,H,Rb,mix,gap,droop,power):
    R=np.random.default_rng(seed); out=[]; z=.35
    side=R.uniform(0,6.283); 
    while z<H*.975:
        q=z/H; rad=Rb*((1-q)**power)*(1-.35*np.exp(-q*26))+.09
        n=int(round(R.uniform(4.6,6.6) if q<.85 else R.uniform(3,4.5))); a0=R.uniform(0,6.283)
        for i in range(n):
            a=a0+i*6.283/n+R.normal(0,.24)
            if R.random()<gap: continue
            asym=1+.14*np.cos(a-side)
            ln=max(.11,rad*asym*R.uniform(.72,1.16)*(1+.22*(R.random()<.1)))
            pitch=np.interp(q,[0,.25,.6,.9,1],[-30,-25,-14,8,38])*droop+R.normal(0,5.5)
            v=int(R.choice(3,p=mix)); out.append([z+R.normal(0,.05),a%6.283,float(np.radians(pitch)),float(R.normal(0,.16)),ln,v])
        for i in range(int(round(R.uniform(3,5)))):  # 内层下垂短枝，把树冠填厚
            if R.random()<gap: continue
            out.append([z+R.normal(0,.09),R.uniform(0,6.283),float(np.radians(np.interp(q,[0,.6,1],[-40,-30,10])+R.normal(0,8))),float(R.normal(0,.2)),max(.13,rad*R.uniform(.42,.72)),int(R.choice(3,p=mix))])
        z+=np.interp(q,[0,.5,1],[.38,.30,.15])*R.uniform(.75,1.25)*(H/13)**.5
    return dict(H=H,R=Rb,branches=[[round(float(x),4) for x in b] for b in out])
T=[tree(101,13,2.15,[.62,.31,.07],.05,1.0,.86),tree(202,11.6,2.75,[.42,.43,.15],.08,.9,.8),tree(303,14.2,1.6,[.74,.24,.02],.05,1.25,.72),tree(404,9.2,2.15,[.22,.45,.33],.17,.8,.92)]
if __name__=='__main__':
    json.dump(T,open('/tmp/feibai/bake/tree/layout.json','w')); print([len(t['branches']) for t in T])
