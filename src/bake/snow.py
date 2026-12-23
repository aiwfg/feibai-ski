# 雪面贴图：压雪纹（法线+遮蔽）、松雪（Poly Haven snow_02/03 重整）、噪声
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
O='/tmp/feibai/bake/out/'; P='/tmp/feibai/ph/'
def tn(n,cell_x,cell_y,seed):  # 可平铺的值噪声
    R=np.random.default_rng(seed); gx=n//cell_x; gy=n//cell_y; g=R.random((gy,gx)); y,x=np.mgrid[0:n,0:n].astype(float); return map_coordinates(g,[y/cell_y,x/cell_x],order=3,mode='grid-wrap')-.5
def nrm(h,s): # h 米，s 每像素米
    gy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*s[1]); gx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*s[0]); q=1/np.sqrt(1+gx*gx+gy*gy); return -gx*q,-gy*q,q
n=1024
# 压雪纹：横向 1.6 米 40 道（每道 4 厘米），纵向 3.2 米
y,x=np.mgrid[0:n,0:n].astype(float); W=1.6; s=(W/n,3.2/n)
wob=tn(n,128,256,1)*5+tn(n,32,128,2)*1.6
ph=(x+wob)/n*40; t=ph-np.floor(ph); ridge=np.clip(np.sin(np.pi*t)*1.35,0,1)**.8
amp=.0085*(1+.5*tn(n,64,128,3)+.35*tn(n,16,32,4))
h=ridge*amp
crumb=gaussian_filter(np.random.default_rng(5).random((n,n)),1.6,mode='wrap'); crumb=(crumb-crumb.mean())/crumb.std()
h+=np.clip(crumb-1.1,0,2.2)*.0022 + crumb*.0005+tn(n,64,512,6)*.007+tn(n,8,16,8)*.0016
a,b,c=nrm(h,s); ao=np.clip(.5+(h-gaussian_filter(h,9,mode='wrap'))/.012*.5,0,1)
Image.fromarray((np.stack([a*.5+.5,b*.5+.5,ao],-1)*255).clip(0,255).astype(np.uint8)).save(O+'groom.webp',quality=92,method=5)
# 松雪
def soft(k,size,out):
    N=np.asarray(Image.open(P+k+'/nor_gl.jpg').convert('RGB').resize((size,size),Image.LANCZOS)).astype(float)/255; D=np.asarray(Image.open(P+k+'/Displacement.jpg').convert('L').resize((size,size),Image.LANCZOS)).astype(float)/255; A=np.asarray(Image.open(P+k+'/AO.jpg').convert('L').resize((size,size),Image.LANCZOS)).astype(float)/255
    print(k,D.min(),D.max(),D.std(),A.mean(),N.std((0,1))); d=np.clip((D-gaussian_filter(D,60,mode='wrap'))/D.std()/6+.5,0,1)
    r=np.stack([N[...,0],1-N[...,1],np.clip(d*.6+A*.4,0,1)],-1); Image.fromarray((r*255).astype(np.uint8)).save(O+out,quality=90,method=5)
soft('snow_02',1024,'powder.webp'); soft('snow_03',1024,'powder2.webp')
import os; [print(f,os.path.getsize(O+f)) for f in('groom.webp','powder.webp','powder2.webp')]
v=lambda f:Image.open(O+f).resize((512,512)); q=Image.new('RGB',(2048,512)); q.paste(v('groom.webp'),(0,0)); q.paste(v('powder.webp'),(512,0)); q.paste(v('powder2.webp'),(1024,0)); q.paste(Image.open(P+'snow_02/Diffuse.jpg').resize((512,512)),(1536,0)); q.save(O+'snowsheet.png')
