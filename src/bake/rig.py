# 减面、绑骨、导出
import bpy, numpy as np, json, base64, sys
from mathutils import kdtree
z=np.load('/tmp/feibai/bake/body.npz'); cl=np.load('/tmp/feibai/bake/cloth.npz'); pt=np.load('/tmp/feibai/bake/parts.npz')
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
B=[('pelvis',(0,.015,.905),(0,.012,1.03),None),('spine',(0,.012,1.03),(0,.02,1.20),'pelvis'),('chest',(0,.02,1.20),(0,.022,1.40),'spine'),('neck',(0,.022,1.40),(0,-.005,1.50),'chest'),('head',(0,-.005,1.50),(0,-.02,1.68),'neck')]
for s,n in((1,'L'),(-1,'R')):
    B+=[('arm'+n,(s*.180,.02,1.345),(s*.302,.03,1.10),'chest'),('fore'+n,(s*.302,.03,1.10),(s*.385,-.035,.865),'arm'+n),('hand'+n,(s*.385,-.035,.865),(s*.425,-.060,.770),'fore'+n),
        ('thigh'+n,(s*.095,.005,.885),(s*.137,-.005,.485),'pelvis'),('shin'+n,(s*.137,-.005,.485),(s*.165,.055,.10),'thigh'+n),('foot'+n,(s*.165,.055,.10),(s*.165,-.12,.03),'shin'+n)]
names=[b[0] for b in B]; ix={n:i for i,n in enumerate(names)}
ar=bpy.data.armatures.new('a'); ao=bpy.data.objects.new('a',ar); sc.collection.objects.link(ao); bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT'); eb={}
for n,h,t,p in B: e=ar.edit_bones.new(n); e.head=h; e.tail=t; eb[n]=e; e.parent=eb.get(p) if p else None
bpy.ops.object.mode_set(mode='OBJECT')
def mk(name,v,f):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(map(float,p)) for p in v],[],[tuple(dict.fromkeys(int(i) for i in q)) for q in f]); m.update(); m.validate(); o=bpy.data.objects.new(name,m); sc.collection.objects.link(o); return o
body=mk('body',z['v'],z['f'])
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active=ao; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
W=np.zeros((len(body.data.vertices),len(B)),np.float32); gi={g.index:ix[g.name] for g in body.vertex_groups}
for v in body.data.vertices:
    for g in v.groups: W[v.index,gi[g.group]]=g.weight
W/=np.maximum(W.sum(1,keepdims=True),1e-6); print('R weights ok',(W.sum(1)>.9).mean())
kd=kdtree.KDTree(len(z['v'])); [kd.insert(p,i) for i,p in enumerate(z['v'])]; kd.balance()
def dec(o,ratio):
    m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; return m
def arr(o):
    dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg).to_mesh(); e.calc_loop_triangles(); v=np.empty(len(e.vertices)*3); e.vertices.foreach_get('co',v); n=np.empty(len(e.vertices)*3); e.vertices.foreach_get('normal',n); t=np.empty(len(e.loop_triangles)*3,np.int32); e.loop_triangles.foreach_get('vertices',t); return v.reshape(-1,3),n.reshape(-1,3),t.reshape(-1,3)
VV,NN,TT,MM,II,WW=[],[],[],[],[],[]; base=0
def push(v,n,t,m,w):
    global base
    o=np.argsort(-w,1)[:,:4]; q=np.take_along_axis(w,o,1); q/=q.sum(1,keepdims=True); VV.append(v);NN.append(n);TT.append(t+base);MM.append(np.full(len(v),m));II.append(o);WW.append(q); base+=len(v)
def soft(v,allow=None,k=10):
    w=np.zeros((len(v),len(B)))
    for i,p in enumerate(v):
        for co,j,d in kd.find_n(p,k): w[i]+=W[j]/(d+.004)
    if allow is not None:
        for j,n in enumerate(names):
            if n[:4] not in allow and n[:5] not in allow: w[:,j]=0
    return w/np.maximum(w.sum(1,keepdims=True),1e-9)
fj=cl['jacket_f']; o=mk('jk',cl['jacket_v'],fj); dec(o,.46); v,n,t=arr(o); w=soft(v,('pelv','spin','ches','neck','armL','armR','fore','thig')); 
tw=np.clip((v[:,2]-.80)/.10,0,1)[:,None]; thi=[ix['thighL'],ix['thighR']]; w[:,thi]*=.75
push(v,n,t,0,w/w.sum(1,keepdims=True))
f=cl['pants_f']; keep=(cl['pants_v'][f][:,:,2].mean(1)<.862); o=mk('pt',cl['pants_v'],f[keep]); bpy.context.view_layer.objects.active=o; dec(o,.55); v,n,t=arr(o); push(v,n,t,1,soft(v,('pelv','thig','shin')))
# 脸（只露出雪镜下的一点）
hf=[q for q in z['f'] if all(z['v'][i][2]>1.47 and z['v'][i][1]<-.02 for i in q)]; ids=np.unique(np.concatenate(hf)); mp={int(i):k for k,i in enumerate(ids)}; o=mk('fc',z['v'][ids],[[mp[int(i)] for i in q] for q in hf]); dec(o,.4); v,n,t=arr(o); w=np.zeros((len(v),len(B))); w[:,ix['head']]=1; push(v,n,t,9,w)
R={4:.13,5:.10,6:.14,7:.18,2:.20,3:.16}
for i in range(int(pt['n'])):
    m=int(pt['mats'][i]); nm=str(pt['names'][i]); f=pt[f'f{i}']; o=mk('p',pt[f'v{i}'],f)
    if len(f)>1500: 
        for p in o.data.polygons: p.use_smooth=True
        dec(o,R.get(m,.2))
    v,n,t=arr(o); w=np.zeros((len(v),len(B)))
    if m in(8,10,11,12): # 硬边：每面独立顶点
        fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); fn/=np.maximum(np.linalg.norm(fn,axis=1,keepdims=True),1e-12)
        if m in(8,12): v=v[t].reshape(-1,3); n=np.repeat(fn,3,0); t=np.arange(len(v)).reshape(-1,3); w=np.zeros((len(v),len(B)))
    if nm=='neck': k=np.clip((v[:,2]-1.40)/.09,0,1); w[:,ix['chest']]=1-k; w[:,ix['neck']]=k*.6; w[:,ix['head']]=k*.4
    elif m==3: k=np.clip((v[:,2]-.115)/.05,0,1); w[:,ix[nm]]=1-k; w[:,ix['shin'+nm[-1]]]=k
    else: w[:,ix[nm]]=1
    push(v,n,t,m,w)
V,N,T,M,I,Wt=[np.concatenate(a) for a in(VV,NN,TT,MM,II,WW)]; print('R verts',len(V),'tris',len(T))
C=lambda a:np.stack([-a[:,0],a[:,2],a[:,1]],1) # Blender → 游戏坐标：面朝 -z，y 向上
P=(C(V)/2.2*32767).round().astype('<i2'); Nn=(C(N)*127).round().astype(np.int8); w8=(Wt*255).round().astype(np.int32); w8[:,0]+=255-w8.sum(1); assert len(V)<65536
raw=P.tobytes()+np.concatenate([Nn.view(np.uint8),M.astype(np.uint8)[:,None]],1).tobytes()+I.astype(np.uint8).tobytes()+w8.astype(np.uint8).tobytes()+T.astype('<u2').tobytes()
open('/Volumes/CodingNas/飞白滑雪/assets/skier.bin','wb').write(raw)
g=lambda p:[round(-p[0],4),round(p[2],4),round(p[1],4)]
json.dump(dict(nv=len(V),nt=len(T),bones=[dict(n=n,h=g(h),t=g(t),p=names.index(p) if p else -1) for n,h,t,p in B]),open('/Volumes/CodingNas/飞白滑雪/assets/skier.json','w'),separators=(',',':')); print('R bytes',len(raw))
