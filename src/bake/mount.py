# 远山：从东侧谷地望向提顿山脉。输出高度网格(16 位)、法线+积雪掩码
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
O='/tmp/feibai/bake/out/'
H=np.load('/tmp/feibai/dem/teton13.npy'); px=13.8
colmax=1560; N=1180
M=H[::-1,colmax-N+1:colmax+1][:,::-1].T.copy()   # M[v,u]：v 由近到远，u 由左到右
print(M.shape,M.min(),M.max())
R=np.random.default_rng(3)
def fbm(shape,cells):
    s=np.zeros(shape,np.float32);a=1;t=0
    for c in cells:
        g=R.random((shape[0]//c+4,shape[1]//c+4)).astype(np.float32); z=zoom(g,c,order=1)[:shape[0],:shape[1]]; s+=a*z; t+=a; a*=.62
    return s/t
base=2040.; h=M-base
gy,gx=np.gradient(M,px); slope=np.degrees(np.arctan(np.hypot(gx,gy)))
sm=gaussian_filter(slope,.8)
conc=gaussian_filter(M,5)-M            # 正 = 凹处，存得住雪
conc2=gaussian_filter(M,16)-M
n=fbm(M.shape,[23,11,5,3]); alt=np.clip((M-2500)/1500,0,1)
rock=(sm-50.5 +(n-.5)*24 - np.clip(conc,-9,9)*2.1 - np.clip(conc2,-40,40)*.20 + alt*2.5)/8
rock=np.clip(rock+.5,0,1)
snow=1-rock; print('露岩比例 陡坡区',rock[slope>30].mean(),'全部',rock.mean())
nz=1/np.sqrt(1+gx**2+gy**2); nx=-gx*nz; ny=-gy*nz
rgb=np.stack([nx*.5+.5,ny*.5+.5,snow],-1); im=Image.fromarray((rgb*255+.5).astype(np.uint8)); im.save(O+'mount_nrm.png'); print(im.size)
im.save(O+'mount_nrm.webp',quality=88,method=5)
hs=zoom(M,(256/M.shape[0],560/M.shape[1]),order=1)
q=np.clip((hs-1900)/2400*65535,0,65535).astype(np.uint16); q.astype('<u2').tofile(O+'mount_h.bin')
print('span km',M.shape[1]*px/1000,M.shape[0]*px/1000)
import os,gzip; print(os.path.getsize(O+'mount_nrm.webp'), len(gzip.compress(q.tobytes())))
