# 主景：提顿山脉（美国 3DEP，公有领域），z=13 约 13.8 米；副景：喀喇昆仑（SRTM）
import urllib.request,math,os,numpy as np
from io import BytesIO
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
def grab(name,lat,lon,z,nx,ny):
    n=2**z; x=int((lon+180)/360*n-nx/2+.5); r=math.radians(lat); y=int((1-math.asinh(math.tan(r))/math.pi)/2*n-ny/2+.5)
    def f(k):
        i,j=k; b=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x+i}/{y+j}.png',timeout=60).read(); a=np.asarray(Image.open(BytesIO(b)).convert('RGB')).astype(np.float64); return i,j,a[...,0]*256+a[...,1]+a[...,2]/256-32768
    H=np.zeros((ny*256,nx*256),np.float32)
    with ThreadPoolExecutor(12) as ex:
        for i,j,a in ex.map(f,[(i,j) for i in range(nx) for j in range(ny)]): H[j*256:j*256+256,i*256:i*256+256]=a
    np.save(f'/tmp/feibai/dem/{name}.npy',H); px=156543.03*math.cos(r)/n; print(name,H.shape,round(px,2),H.min(),H.max())
    gy,gx=np.gradient(H,px); q=1/np.sqrt(1+gx**2+gy**2); s=np.clip((gx*-.7+gy*.35+.55)*q,0,1); im=Image.fromarray((s*255).astype(np.uint8)); im.thumbnail((1000,1000)); im.save(f'/tmp/feibai/dem/{name}.png')
grab('teton13',43.76,-110.80,13,8,10)
grab('kara12',35.70,76.45,12,8,8)
