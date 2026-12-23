# 合成无缝松雪（3 米一格）和风蚀雪波（14 米一格），频谱法，天然可平铺
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
O='/tmp/feibai/bake/out/'; n=1024
def spec(seed,beta,lo,hi,anis=1.0):
    R=np.random.default_rng(seed); fy=np.fft.fftfreq(n)*n; fx=np.fft.fftfreq(n)*n; X,Y=np.meshgrid(fx,fy); f=np.hypot(X*anis,Y); f[0,0]=1
    A=f**(-beta)*np.exp(-(lo/f)**4)*np.exp(-(f/hi)**2); A[0,0]=0; z=np.fft.ifft2(np.fft.fft2(R.normal(size=(n,n)))*A).real; return z/z.std()
def nrm(h,s):
    gy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*s); gx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*s); q=1/np.sqrt(1+gx*gx+gy*gy); return -gx*q,-gy*q
def save(h,s,rad,amp,f):
    a,b=nrm(h,s); ao=np.clip(.5+(h-gaussian_filter(h,rad,mode='wrap'))/amp*.5,0,1); im=Image.fromarray((np.stack([a*.5+.5,b*.5+.5,ao],-1)*255).clip(0,255).astype(np.uint8)); im.save(O+f,quality=91,method=5); print(f,a.std(),b.std()); return im
# 松雪：柔软的团块加细颗粒，少量小雪球
h=spec(1,1.7,5,70)*.010+np.maximum(spec(2,1.2,26,120)-.9,0)*.006+spec(3,.5,120,330)*.0011
a=save(h,3/n,10,.022,'powder.webp')
# 雪波：迎风缓、背风陡，方向一致但蜿蜒
y,x=np.mgrid[0:n,0:n].astype(float); w=spec(4,2.0,2,14,.6)*26+spec(5,1.6,8,40)*7
ph=(y+w)/n*22; t=ph-np.floor(ph); saw=np.where(t<.74,t/.74,1-(t-.74)/.26); saw=saw*saw*(3-2*saw)
m=np.clip(spec(6,2,2,12)*.6+.55,0,1.3); h=saw*m*.055+spec(7,1.8,3,40)*.028+spec(8,1.0,40,220)*.0022
h=gaussian_filter(h,1.1,mode='wrap'); b=save(h,14/n,16,.07,'drift.webp')
# 蓝噪近似 + 多尺度噪声：R 大团 G 中团 B 细 A 白噪
N=512
def sp(seed,beta,lo,hi):
    R=np.random.default_rng(seed); f1=np.fft.fftfreq(N)*N; X,Y=np.meshgrid(f1,f1); f=np.hypot(X,Y); f[0,0]=1; A=f**(-beta)*np.exp(-(lo/f)**4)*np.exp(-(f/hi)**2); A[0,0]=0; z=np.fft.ifft2(np.fft.fft2(R.normal(size=(N,N)))*A).real; z/=z.std(); return np.clip(z*.18+.5,0,1)
im=np.stack([sp(11,1.8,2,60),sp(12,1.6,6,120),sp(13,.6,30,200),np.random.default_rng(9).random((N,N))],-1); Image.fromarray((im*255).astype(np.uint8)).save(O+'noise.png')
q=Image.new('RGB',(1536,512)); q.paste(a.resize((512,512)),(0,0)); q.paste(b.resize((512,512)),(512,0)); q.paste(Image.open(O+'noise.png').convert('RGB'),(1024,0)); q.save(O+'s2.png')
import os; [print(f,os.path.getsize(O+f)) for f in('powder.webp','drift.webp','noise.png')]
