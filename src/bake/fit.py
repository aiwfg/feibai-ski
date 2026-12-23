# 枝片的弯曲形状：对针叶和雪的高度做二次拟合，近处枝片就有厚度和下垂
import numpy as np, json
T='/tmp/feibai/bake/tree/'; out=[]
for i in range(3):
    z=np.load(T+f'branch{i}.npz'); v=np.concatenate([z['nv'][::7],z['sv'][::3]]); x,y,h=v[:,0],np.abs(v[:,1]),v[:,2]
    A=np.stack([np.ones_like(x),x,x*x,y,y*y,x*y],1); c=np.linalg.lstsq(A,h,rcond=None)[0]; out.append([round(float(k),4) for k in c]); print(i,out[-1],'rms',(A@c-h).std(), 'ymax',np.percentile(y,99.8),'x',x.max())
L=json.load(open('/Volumes/CodingNas/飞白滑雪/assets/tree_layout.json')); L=L if isinstance(L,list) else L['trees']
json.dump(dict(bend=out,trees=L),open('/Volumes/CodingNas/飞白滑雪/assets/tree_layout.json','w'),separators=(',',':'))
