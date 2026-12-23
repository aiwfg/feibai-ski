# 雪场设施：倒角方块和圆管拼出来，带积雪。材质编号写进顶点
import bpy,bmesh,numpy as np,json,math
from mathutils import Matrix,Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
P=[];cur=None
def begin(n): global cur; cur=dict(n=n,v=[],nm=[],m=[],t=[],k=0); P.append(cur)
def put(bm,mat,M,bev=0,seg=2,smooth=False):
    if bev: bmesh.ops.bevel(bm,geom=[e for e in bm.edges],offset=bev,segments=seg,profile=.6,affect='EDGES',clamp_overlap=True)
    bm.transform(M); bmesh.ops.triangulate(bm,faces=bm.faces[:]); bm.normal_update()
    for f in bm.faces:
        for v in f.verts: cur['v'].append(v.co[:]); cur['nm'].append((v.normal if smooth or bev else f.normal)[:]); cur['m'].append(mat)
        cur['t'].append([cur['k'],cur['k']+1,cur['k']+2]); cur['k']+=3
    bm.free()
def R(rx=0,ry=0,rz=0): return Matrix.Rotation(rz,4,'Z')@Matrix.Rotation(ry,4,'Y')@Matrix.Rotation(rx,4,'X')
def box(c,s,mat,bev=0,rot=(0,0,0),seg=1): bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bm.transform(Matrix.Diagonal((*s,1))); put(bm,mat,Matrix.Translation(c)@R(*rot),bev,seg)
def cyl(a,b,r,mat,n=10,r2=None): a,b=Vector(a),Vector(b); d=b-a; bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=d.length); put(bm,mat,Matrix.Translation((a+b)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4(),smooth=False)
def drift(c,s,mat=1,rough=.12,seed=1,rot=(0,0,0),sub=3): # 圆润的积雪块
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=sub,use_grid_fill=True); rg=np.random.default_rng(seed)
    for v in bm.verts:
        p=v.co*2; q=Vector((abs(p.x)**5,abs(p.y)**5,abs(p.z)**4)); l=max(1e-4,(q.x+q.y+q.z)**.2); v.co=p/max(1,l)*.5; v.co.z+=(math.sin(v.co.x*9+seed)*math.cos(v.co.y*7))*rough*.25*(v.co.z>0)
    bm.transform(Matrix.Diagonal((*s,1))); put(bm,mat,Matrix.Translation(c)@R(*rot),smooth=True)
# 材质：1 雪 2 原木 3 深木 4 玻璃 5 红漆 6 黑 7 钢 8 橙 9 灯面 10 白板 11 蓝 12 暖窗 13 履带
begin('cabin')
for i in range(13):
    z=.18+i*.23; 
    for y in(-2.6,2.6): cyl((-3.75,y,z),(3.75,y,z),.125,2,9)
    for x in(-3.5,3.5): cyl((x,-2.85,z+.11),(x,2.85,z+.11),.125,2,9)
box((0,0,.2),(7.2,5.4,.4),6)
for s in(-1,1): box((0,s*1.72,3.95),(8.6,4.25,.14),3,.02,(s*-.62,0,0)); drift((0,s*1.76,4.28),(8.9,4.4,.62),1,.3,3+s,(s*-.62,0,0),6)
drift((0,0,5.28),(8.8,1.7,.7),1,.2,9,sub=5)
for x in(-3.55,3.55): 
    for i in range(6): w=4.9-i*.86; box((x,0,3.18+i*.24),(.16,w,.23),2,.02)
box((-1.6,-2.78,1.15),(1.0,.12,2.05),3,.02); box((-1.6,-2.85,1.15),(.82,.05,1.85),2,.01)
for x in(.55,2.25): box((x,-2.76,1.7),(1.15,.1,1.0),3,.02); box((x,-2.80,1.7),(.98,.06,.82),12); box((x,-2.84,1.7),(.05,.05,.84),3); box((x,-2.84,1.7),(1.0,.05,.05),3); drift((x,-2.95,1.17),(1.3,.35,.16),1,.1,int(x*7),sub=2)
for y in(-1.0,1.0): box((-3.68,y,1.7),(.08,1.0,.9),12); box((3.68,y,1.7),(.08,1.0,.9),12)
box((0,-3.9,.28),(7.4,2.2,.12),3,.02); [cyl((x,-4.85,.2),(x,-4.85,1.2),.06,2,8) for x in(-3.5,-1.75,.4,1.9,3.5)]; box((1.95,-4.85,1.2),(3.4,.1,.09),2,.02); drift((1.95,-4.85,1.3),(3.4,.2,.14),1,.05,4); drift((0,-4.0,.40),(7.2,2.0,.18),1,.1,5,sub=5)
box((2.2,.9,5.6),(.75,.75,2.2),7,.04); drift((2.2,.9,6.78),(.95,.95,.35),1,.1,6)
drift((0,3.3,.45),(9.5,2.2,1.5),1,.4,7,sub=6); drift((4.7,0,.4),(2,6.4,1.2),1,.4,8,sub=6); drift((-4.7,0,.35),(2,6.4,1.1),1,.4,11,sub=6)
begin('cat') # 压雪车，朝 -y
box((0,.35,1.02),(2.1,3.7,.55),5,.09,seg=2); box((0,-.55,1.98),(1.95,1.75,1.42),5,.14,seg=2); box((0,-1.40,2.08),(1.72,.12,.98),4,.03,(-.13,0,0))
for s in(-1,1): box((s*.985,-.55,2.12),(.05,1.32,.88),4,.02); box((s*.82,-1.02,2.03),(.10,.12,1.3),6,.02)
box((0,-.55,2.74),(1.75,1.5,.10),6,.03); drift((0,-.5,2.84),(1.6,1.3,.14),1,.05,3)
for x in(-.62,-.2,.2,.62): box((x,-1.28,2.86),(.24,.14,.17),6,.03); box((x,-1.36,2.86),(.19,.04,.12),9)
cyl((.0,.1,2.75),(.0,.1,3.02),.07,8,10); box((0,1.35,1.52),(1.85,1.5,.5),5,.08,seg=2); [box((x,1.35,1.80),(.06,1.3,.05),6) for x in(-.6,-.2,.2,.6)]
for s in(-1,1):
    box((s*1.42,.25,.52),(1.12,4.0,.22),13,.05); box((s*1.42,.25,.98),(1.12,3.4,.12),13,.04)
    for y in(-1.75,2.25): cyl((s*.86,y,.74),(s*1.98,y,.74),.40,13,14)
    for y in(-.9,-.05,.8,1.55): cyl((s*.95,y,.58),(s*1.9,y,.58),.30,6,12)
    for i in range(15): box((s*1.42,-1.7+i*.28,.38),(1.18,.05,.13),7)
    for i in range(12): box((s*1.42,-1.4+i*.29,1.06),(1.18,.05,.10),7)
box((0,-3.0,.75),(4.3,.12,.95),5,.03,(.18,0,0)); box((0,-3.02,.28),(4.3,.10,.10),7); [box((s*2.3,-3.2,.75),(.10,.62,.92),5,.03,(0,0,s*-.45)) for s in(-1,1)]; [cyl((s*.6,-2.9,.7),(s*.6,-1.6,.9),.07,7,8) for s in(-1,1)]
cyl((-2.05,3.0,.48),(2.05,3.0,.48),.26,6,12); box((0,3.28,.42),(4.2,.35,.36),6,.05); box((0,3.75,.20),(4.2,.62,.05),6); [cyl((s*.7,2.4,.85),(s*.7,3.0,.6),.06,7,8) for s in(-1,1)]
begin('chair') # 四人吊椅，原点在缆绳上
cyl((0,0,.05),(0,0,-.35),.06,7,8); cyl((0,0,-.3),(0,.32,-2.1),.045,7,8); cyl((-1.05,.32,-2.1),(1.05,.32,-2.1),.045,7,8)
for x in(-1.05,1.05): cyl((x,.32,-2.1),(x,.36,-2.75),.035,7,8); cyl((x,.36,-2.75),(x,-.25,-2.85),.035,7,8)
box((0,.0,-2.86),(2.05,.50,.09),6,.035); box((0,.34,-2.52),(2.05,.08,.55),6,.035,(.12,0,0)); cyl((-1.0,-.42,-2.45),(1.0,-.42,-2.45),.022,7,6); cyl((-1.0,-.42,-3.25),(1.0,-.42,-3.25),.022,7,6); [cyl((x,-.42,-2.45),(x,-.42,-3.25),.02,7,6) for x in(-.45,.45)]; drift((0,.02,-2.78),(1.9,.42,.12),1,.05,2)
begin('tower') # 缆车塔，高 11
cyl((0,0,-1),(0,0,11),.34,7,14,.24); box((0,0,11.05),(5.6,.34,.30),7,.03); 
for x in(-2.5,2.5): box((x,0,11.32),(.14,2.4,.16),6,.02); [cyl((x-.1,y,11.36),(x+.1,y,11.36),.17,6,12) for y in(-1.0,-.6,-.2,.2,.6,1.0)]
[box((.34,0,z),(.36,.03,.03),6) for z in np.arange(.8,10.6,.42)]; cyl((.5,-.02,.6),(.5,-.02,10.7),.018,6,5); drift((0,0,11.28),(5.0,.4,.2),1,.05,3); drift((0,0,0),(1.6,1.6,.5),1,.1,4); box((0,-.36,4.2),(.62,.04,.62),8,.02)
begin('lamp') # 高杆灯，高 11
cyl((0,0,-1),(0,0,11),.13,7,12,.085); cyl((-.75,0,10.95),(.75,0,10.95),.045,7,8)
for x in(-.5,.5): box((x,-.12,10.95),(.52,.20,.40),6,.03,(-.62,0,0)); box((x,-.225,10.875),(.44,.03,.32),9,0,(-.62,0,0)); drift((x,-.06,11.20),(.56,.36,.12),1,.05,2)
box((0,-.2,1.5),(.30,.22,.42),7,.03); drift((0,0,0),(1.1,1.1,.4),1,.1,5)
begin('arch') # 终点充气拱门，跨度 1（按半宽拉伸），朝坡上
n=22;pts=[(-1.0,-.4)]+[(-1.0,y) for y in(.8,2.0,3.0)]+[(-1.0+.10*(1-math.cos(a)),3.0+1.25*math.sin(a)) for a in(.5,1.1)]+[(-.8,4.35),(-.4,4.45),(0,4.48),(.4,4.45),(.8,4.35)]+[(1.0-.10*(1-math.cos(a)),3.0+1.25*math.sin(a)) for a in(1.1,.5)]+[(1.0,y) for y in(3.0,2.0,.8,-.4)]
cur['pts']=pts
begin('sign') # 指示牌
cyl((0,.05,-.6),(0,.05,2.35),.055,2,9); box((0,-.02,1.95),(1.05,.05,.62),10,.012); box((0,-.05,1.95),(.95,.02,.52),11); drift((0,0,2.29),(1.12,.22,.13),1,.05,2); drift((0,0,.0),(.8,.8,.3),1,.1,3)
raw=b'';J=[]
for q in P:
    if q['n']=='arch': continue
    v=np.array(q['v'],np.float32); n=np.array(q['nm']); m=np.array(q['m']); key=np.concatenate([np.round(v*1000),np.round(n*50),m[:,None]],1).astype(np.int64); u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); v,n,m=v[ix],n[ix],m[ix]; t=inv.ravel()[np.array(q['t'])]
    v=np.stack([-v[:,0],v[:,2],v[:,1]],1); n=np.stack([-n[:,0],n[:,2],n[:,1]],1); print('K',q['n'],len(v),len(t)); assert len(v)<65536
    raw+=(v/14*32767).round().astype('<i2').tobytes()+np.concatenate([(n*127).round(),m[:,None]],1).astype(np.int8).tobytes()+t.astype('<u2').tobytes(); 
    if len(raw)%4: raw+=b'\0'*(4-len(raw)%4)
    J.append(dict(n=q['n'],nv=len(v),nt=len(t)))
A='/Volumes/CodingNas/飞白滑雪/assets/'; open(A+'props.bin','wb').write(raw); json.dump(J,open(A+'props.json','w')); print('K bytes',len(raw))
# 预览
sc=bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'; C={1:(.95,.96,1),2:(.35,.2,.1),3:(.18,.1,.06),4:(.1,.15,.2),5:(.7,.05,.04),6:(.05,.05,.05),7:(.45,.46,.48),8:(.9,.3,.02),9:(1,1,.8),10:(.9,.9,.9),11:(.05,.2,.6),12:(1,.7,.3),13:(.1,.1,.1)}
ms={k:bpy.data.materials.new(str(k)) for k in C}; [setattr(ms[k],'diffuse_color',(*C[k],1)) for k in C]
X={'cabin':(-6,0,0),'cat':(3.5,0,0),'chair':(8,0,5),'tower':(11.5,3,0),'lamp':(15,0,0),'sign':(6.5,-2,0)}
for q in P:
    if q['n']=='arch': continue
    m=bpy.data.meshes.new(q['n']); m.from_pydata(q['v'],[],q['t']); ks=sorted(set(q['m'])); [m.materials.append(ms[k]) for k in ks]; [setattr(p,'material_index',ks.index(q['m'][p.vertices[0]])) for p in m.polygons]; o=bpy.data.objects.new(q['n'],m); o.location=X[q['n']]; o.rotation_euler.z=.5 if q['n'] in('cabin','cat') else .2; sc.collection.objects.link(o)
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=32; co=bpy.data.objects.new('c',c); co.location=(3,-30,14); co.rotation_euler=(1.2,0,0); sc.collection.objects.link(co); sc.camera=co; sc.display.shading.color_type='MATERIAL'; sc.display.shading.show_cavity=True; sc.render.resolution_x=1600; sc.render.resolution_y=800; sc.render.filepath='/tmp/feibai/shots/props.png'; bpy.ops.render.render(write_still=True)
