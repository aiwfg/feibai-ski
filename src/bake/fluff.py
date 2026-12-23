# 蓬松深雪：大小不一的圆润雪包互相叠压，再加细颗粒。2.4 米一格，可平铺
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
A='/Volumes/CodingNas/飞白滑雪/assets/'; n=1024; s=2.4/n; R=np.random.default_rng(12); h=np.zeros((n,n),np.float32)
def spec(seed,beta,lo,hi):
    r=np.random.default_rng(seed); f1=np.fft.fftfreq(n)*n; X,Y=np.meshgrid(f1,f1); f=np.hypot(X,Y); f[0,0]=1; a=f**(-beta)*np.exp(-(lo/f)**4)*np.exp(-(f/hi)**2); a[0,0]=0; z=np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*a).real; return z/z.std()
for r0,cnt,k in((.17,110,.30),(.09,420,.34),(.045,1500,.36),(.022,4200,.36)):
    lay=np.zeros((n,n),np.float32)
    for _ in range(cnt):
        r=r0*R.uniform(.65,1.45)/s; q=int(r*1.02)+1; cx,cy=R.integers(0,n,2); y,x=np.mgrid[-q:q+1,-q:q+1]; e=R.uniform(.75,1.3); d=np.sqrt((x*e)**2+(y/e)**2)/r; b=np.clip(1-d*d,0,1)**1.35*r*s*k*R.uniform(.5,1.1); ix=(x+cx)%n; iy=(y+cy)%n; lay[iy,ix]=np.maximum(lay[iy,ix],b)
    m=np.clip(spec(int(r0*1000),1.8,2,14)*.5+.62,0,1.2); h+=gaussian_filter(lay,1.3+r0/s*.035,mode='wrap')*m
h+=spec(5,1.7,3,40)*.006+spec(6,.6,110,330)*.0009
gy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*s); gx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*s); q=1/np.sqrt(1+gx*gx+gy*gy); ao=np.clip(.62+(h-gaussian_filter(h,16,mode='wrap'))/.035*.42,0,1)
im=Image.fromarray((np.stack([-gx*q*.5+.5,-gy*q*.5+.5,ao],-1)*255).clip(0,255).astype(np.uint8)); im.save(A+'powder.webp',quality=90,method=5); print((-gx*q).std()); im.resize((700,700)).save('/tmp/feibai/shots/fluff.png')
