# 滑雪服：人体外扩 → 平滑 → 布料模拟出褶皱
import bpy, bmesh, numpy as np, math
z=np.load('/tmp/feibai/bake/body.npz'); V=z['v'].astype(float); F=z['f']
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def mk(name,v,f):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(p) for p in v],[],[tuple(dict.fromkeys(int(i) for i in q)) for q in f]); m.update(); o=bpy.data.objects.new(name,m); sc.collection.objects.link(o); return o
body=mk('body',V,F)
n=np.empty(len(V)*3); body.data.vertices.foreach_get('normal',n); n=n.reshape(-1,3)
S,E,W=np.array([.19,.02,1.335]),np.array([.302,.03,1.10]),np.array([.385,-.035,.865])
def seg(p,a,b): t=((p-a)@(b-a))/((b-a)@(b-a)); c=np.clip(t,0,1); return np.linalg.norm(p-(a+(b-a)*c[:,None]),axis=1),t
P=V.copy(); P[:,0]=abs(P[:,0]); d1,t1=seg(P,S,E); d2,t2=seg(P,E,W); arm=(np.minimum(d1,d2)<.1)&(P[:,0]>.215)|((P[:,0]>.27)&(P[:,2]>.6)&(P[:,2]<1.25))
hand=arm&(t2>1.09); 
torso=~arm&(P[:,2]>.6)
JK=((arm&~hand)|(~arm&(P[:,2]>.76)&(P[:,2]<1.50)&~((P[:,2]>1.46)&(V[:,1]<-.10))))
PT=(~arm&(P[:,2]<.95)&(P[:,2]>.07))
def shell(name,mask,off,it):
    keep=[q for q in F if all(mask[i] for i in q)]; ids=np.unique(np.concatenate([np.array(q) for q in keep])); mp={int(i):k for k,i in enumerate(ids)}
    v=V[ids]+n[ids]*off[ids][:,None]; o=mk(name,v,[[mp[int(i)] for i in q] for q in keep])
    bm=bmesh.new(); bm.from_mesh(o.data)
    for _ in range(it): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    aw=(W-E)/np.linalg.norm(W-E); cuts=[((0,0,.80),(0,0,1)),((0,-.02,1.452),(0,.22,-1))]+[(tuple(W*np.array([k,1,1])-aw*np.array([k,1,1])*.004),tuple(-aw*np.array([k,1,1]))) for k in(1,-1)] if name=='jacket' else [((0,0,.13),(0,0,1)),((0,0,.915),(0,0,-1))]
    for co,no in cuts: # 沿平面切整齐
        side=np.sign(co[0]); g=[x for x in bm.verts if abs(co[0])<.01 or (x.co.x*side>.25)]
        if name=='jacket' and co[2]==.80: g=[x for x in bm.verts if abs(x.co.x)<.27]
        gs=set(g); es=[e for e in bm.edges if e.verts[0] in gs and e.verts[1] in gs]; fs=[f_ for f_ in bm.faces if all(q in gs for q in f_.verts)]
        bmesh.ops.bisect_plane(bm,geom=g+es+fs,plane_co=co,plane_no=no,clear_inner=True)
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.0025)
    bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=1,use_grid_fill=True,smooth=.6)
    bmesh.ops.triangulate(bm,faces=[f_ for f_ in bm.faces if len(f_.verts)>4]); bmesh.ops.dissolve_degenerate(bm,edges=bm.edges,dist=.0008)
    bm.to_mesh(o.data); bm.free(); return o
offj=np.where(arm,.034,.046)+np.where(~arm&(P[:,2]<1.0),.020*np.clip((1.0-P[:,2])/.12,0,1),0); offp=np.where(P[:,2]<.35,.040,.030)
jk=shell('jacket',JK,offj,14); pt=shell('pants',PT,offp,10)
# 雪裤裤脚罩在雪靴外：下段放宽
co=np.empty(len(pt.data.vertices)*3); pt.data.vertices.foreach_get('co',co); co=co.reshape(-1,3); k=np.clip((.42-co[:,2])/.3,0,1); sx=np.sign(co[:,0]); cx=sx*(.137+.028*k); cy=.02+.04*k
co[:,0]=cx+(co[:,0]-cx)*(1+.55*k); co[:,1]=cy+(co[:,1]-cy)*(1+.42*k); pt.data.vertices.foreach_set('co',co.ravel()); pt.data.update()
# 靴筒当碰撞体
def boot(s):
    bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=24,radius1=.075,radius2=.068,depth=.32); m=bpy.data.meshes.new('bt'); bm.to_mesh(m); bm.free(); o=bpy.data.objects.new('bt',m); o.location=(s*.16,.045,.20); o.scale=(1,1.15,1); sc.collection.objects.link(o); return o
cols=[body,boot(1),boot(-1)]
for o in cols: md=o.modifiers.new('c','COLLISION'); o.collision.thickness_outer=.006; o.collision.cloth_friction=8
def sim(o,pinf,grow,stiff,bend):
    vg=o.vertex_groups.new(name='pin')
    for v in o.data.vertices:
        w=pinf(v.co); 
        if w>0: vg.add([v.index],w,'REPLACE')
    c=o.modifiers.new('cl','CLOTH'); s=c.settings; s.quality=7; s.mass=.32; s.tension_stiffness=s.compression_stiffness=stiff; s.shear_stiffness=stiff*.4; s.bending_stiffness=bend; s.shrink_min=-grow; s.vertex_group_mass='pin'; s.pin_stiffness=1.2; s.tension_damping=s.compression_damping=12; s.air_damping=2; s.effector_weights.gravity=.4
    c.collision_settings.distance_min=.006; c.collision_settings.collision_quality=3; c.collision_settings.use_self_collision=False; c.point_cache.frame_end=34
sim(jk,lambda p:(1 if p.z>1.42 else 0) or (.6 if p.z<.812 and abs(p.x)<.27 else 0) or (.7 if abs(p.x)>.35 and p.z<.90 else 0),.060,26,7)
sim(pt,lambda p:(1 if p.z>.90 else 0) or (.35 if p.z<.13 else 0),.065,26,6)
sc.frame_end=34
for f in range(1,35): sc.frame_set(f)
dg=bpy.context.evaluated_depsgraph_get(); out={}
for o in(jk,pt):
    e=o.evaluated_get(dg).to_mesh(); v=np.empty(len(e.vertices)*3); e.vertices.foreach_get('co',v); out[o.name+'_v']=v.reshape(-1,3); out[o.name+'_f']=np.array([list(p.vertices)+[p.vertices[0]]*(4-len(p.vertices)) for p in e.polygons if len(p.vertices)<=4])
np.savez('/tmp/feibai/bake/cloth.npz',**out,arm=arm,hand=hand)
print('C',{k:v.shape for k,v in out.items()})
if __import__("sys").argv[-1]=="nopreview": raise SystemExit
# 预览
for o in cols[1:]: o.hide_render=True
body.hide_render=False
for o in(jk,pt):
    m=bpy.data.materials.new(o.name); m.diffuse_color=(.7,.05,.04,1) if o is jk else (.06,.07,.09,1); o.data.materials.append(m); s=o.modifiers.new('s','SUBSURF'); s.render_levels=0
    for p in o.data.polygons: p.use_smooth=True
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=1.9; co_=bpy.data.objects.new('c',c); sc.collection.objects.link(co_); sc.camera=co_; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='MATERIAL'; sc.display.shading.show_cavity=True; sc.render.resolution_x=640; sc.render.resolution_y=900
for i,a in enumerate((0,math.pi*.75,math.pi)): co_.location=(math.sin(a)*5,-math.cos(a)*5,.86); co_.rotation_euler=(math.pi/2,0,a); sc.render.filepath=f'/tmp/feibai/shots/cl{i}.png'; bpy.ops.render.render(write_still=True)
