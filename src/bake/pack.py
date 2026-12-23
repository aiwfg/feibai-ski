import numpy as np, json, os, shutil
from PIL import Image
from scipy.ndimage import distance_transform_edt
from concurrent.futures import ThreadPoolExecutor
T='/tmp/feibai/bake/tree/'; A='/Volumes/CodingNas/飞白滑雪/assets/'
def rd(f,sz,lin=False):
    im=Image.open(f).convert('RGBA'); a=np.asarray(im).astype(np.float32)/255; return a
def resize_pm(a,sz):  # 预乘缩小，边缘不发黑
    al=a[...,3:]; p=np.concatenate([a[...,:3]*al,al],-1); ch=[np.asarray(Image.fromarray(p[...,c],'F').resize(sz,Image.LANCZOS)) for c in range(4)]; p=np.stack(ch,-1).clip(0,1); al=p[...,3:]; c=np.where(al>.02,p[...,:3]/np.maximum(al,.02),0); return np.concatenate([c,al],-1)
def bleed(a,th=.35):  # 透明处填最近的不透明颜色
    m=a[...,3]<th; idx=distance_transform_edt(m,return_distances=False,return_indices=True); a=a.copy(); a[...,:3]=a[idx[0],idx[1],:3]; return a
def cell(col,nrm,msk,sz,crop=None):
    r=[]
    for f in(col,nrm,msk):
        a=rd(f,sz); a=a if crop is None else a[crop]; r.append(bleed(resize_pm(a,sz)))
    c,n,m=r; c[...,:3]=np.clip(c[...,:3],0,1)**(1/2.2); return c,np.stack([n[...,0],n[...,1],m[...,0]],-1)
W,H=216,576
def imp(kv): k,v=kv; return kv,cell(T+f'imp/{k}_{v}_col.png',T+f'imp/{k}_{v}_nrm.png',T+f'imp/{k}_{v}_msk.png',(W,H))
C=np.zeros((H*4,W*8,4),np.float32); N=np.zeros((H*4,W*8,3),np.float32)
with ThreadPoolExecutor(4) as ex:
    for (k,v),(c,n) in ex.map(imp,[(k,v) for k in range(4) for v in range(8)]): C[k*H:(k+1)*H,v*W:(v+1)*W]=c; N[k*H:(k+1)*H,v*W:(v+1)*W]=n
sv=lambda a,f,q:Image.fromarray((a*255+.5).clip(0,255).astype(np.uint8)).save(A+f,quality=q,method=5)
sv(C,'tree_far_col.webp',88); sv(N,'tree_far_nrm.webp',86)
cw,ch=1024,600; C=np.zeros((ch*3,cw,4),np.float32); N=np.zeros((ch*3,cw,3),np.float32)
def br(i): return i,cell(T+f'b{i}_col.png',T+f'b{i}_nrm.png',T+f'b{i}_msk.png',(cw,ch),np.s_[192:1088])
with ThreadPoolExecutor(3) as ex:
    for i,(c,n) in ex.map(br,range(3)): C[i*ch:(i+1)*ch]=c; N[i*ch:(i+1)*ch]=n
sv(C,'branch_col.webp',90); sv(N,'branch_nrm.webp',88)
shutil.copy(T+'layout.json',A+'tree_layout.json')
for f in('groom.webp','powder.webp','drift.webp','noise.png','mount_nrm.webp','mount_h.bin'): shutil.copy(T+'../out/'+f,A+f)
[print(f,os.path.getsize(A+f)//1024,'KB') for f in sorted(os.listdir(A))]
im=Image.open(A+'tree_far_col.webp'); bg=Image.new('RGB',im.size,(110,140,180)); bg.paste(im,mask=im.split()[3]); bg.resize((864,1152)).save('/tmp/feibai/shots/atlas.png')
