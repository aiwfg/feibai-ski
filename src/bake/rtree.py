import bpy, numpy as np, sys, math, json
from mathutils import Matrix
a=sys.argv[sys.argv.index('--')+1:]; mode=a[0]; types=[int(c) for c in a[1]]; T='/tmp/feibai/bake/tree/'
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.engine='CYCLES'
p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=d.type=='METAL'
sc.cycles.device='GPU'; sc.cycles.use_denoising=False; sc.render.use_persistent_data=True; sc.view_settings.view_transform='Raw'
def mkmesh(name,v,f,mat,smooth=False):
    m=bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co',v.astype(np.float32).ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index',f.astype(np.int32).ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype=np.int32)); m.update(calc_edges=True)
    if smooth: m.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    m.materials.append(mat); return m
mats={k:bpy.data.materials.new(k) for k in('needle','twig','snow')}
M=[]
for i in range(3):
    z=np.load(T+f'branch{i}.npz'); M.append([mkmesh(f'n{i}',z['nv'],z['nf'],mats['needle']),mkmesh(f't{i}',z['tv'],z['tf'],mats['twig']),mkmesh(f's{i}',z['sv'],z['sf'],mats['snow'],True)])
L=json.load(open(T+'layout.json'))
def build(k,ox):
    t=L[k]; col=bpy.data.collections.new(f'T{k}'); sc.collection.children.link(col)
    n=10; H=t['H']; r=.17*(H/13); ang=np.arange(n)*6.28319/n; rings=[(0,r*1.25),(1,r),(H*.6,r*.5),(H*.985,.012)]
    V=np.concatenate([np.stack([np.cos(ang)*q,np.sin(ang)*q,np.full(n,z)],1) for z,q in rings]); F=[]
    for j in range(3):
        for i in range(n): a0=j*n+i;a1=j*n+(i+1)%n; F+= [[a0,a1,a1+n],[a0,a1+n,a0+n]]
    o=bpy.data.objects.new('trunk',mkmesh('trunk',V,np.array(F),mats['twig'],True)); col.objects.link(o); o.location.x=ox
    for z,az,pi,ro,ln,v in t['branches']:
        s=ln/2.2; w=s**.55*1.02
        m=Matrix.Translation((ox,0,z))@Matrix.Rotation(az,4,'Z')@Matrix.Rotation(-pi,4,'Y')@Matrix.Rotation(ro,4,'X')@Matrix.Diagonal((s,w,w,1))
        for me in M[int(v)]:
            o=bpy.data.objects.new('b',me); o.matrix_world=m; col.objects.link(o)
    return col
def ntree(m): m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); return nt,nt.nodes.new('ShaderNodeOutputMaterial')
COL={'snow':(.92,.92,.92,1),'twig':(.045,.034,.027,1),'needle':(.034,.055,.028,1)}
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.render.film_transparent=True
if mode=='prev':
    for k in types: build(k,k*5.2)
    for k,m in mats.items():
        nt,o=ntree(m); d=nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value=COL[k]; nt.links.new(d.outputs[0],o.inputs[0])
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.55,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55; sc.render.film_transparent=False
    s=bpy.data.lights.new('s','SUN'); s.energy=3.2; s.angle=.01; s.color=(1,.86,.68); so=bpy.data.objects.new('s',s); sc.collection.objects.link(so); so.rotation_euler=(math.radians(68),0,math.radians(55))
    sc.view_settings.view_transform='AgX'; sc.cycles.samples=20; sc.cycles.use_denoising=True
    cam.ortho_scale=21; co.location=(7.8,-40,7.2); co.rotation_euler=(math.pi/2,0,0); sc.render.resolution_x=1400; sc.render.resolution_y=1000
    sc.render.filepath=T+'prev.png'; bpy.ops.render.render(write_still=True)
else: # 远景片：每种树 8 个方向，颜色×遮蔽、法线（镜头坐标系）、雪掩码+厚度
    sc.cycles.samples=10; sc.cycles.max_bounces=0; W,Hh=432,1152
    sc.render.resolution_x=W; sc.render.resolution_y=Hh
    def mk(m,k,what,az):
        nt,o=ntree(m); e=nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0],o.inputs[0])
        if what=='col':
            ao=nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples=6; ao.inputs['Distance'].default_value=.9; ao.inputs['Color'].default_value=COL[k]; nt.links.new(ao.outputs['Color'],e.inputs[0])
        elif what=='msk': e.inputs[0].default_value=(1,1,1,1) if k=='snow' else (0,0,0,1)
        else:
            g=nt.nodes.new('ShaderNodeNewGeometry'); vt=nt.nodes.new('ShaderNodeVectorTransform'); vt.vector_type='NORMAL'; vt.convert_from='WORLD'; vt.convert_to='CAMERA'; v=nt.nodes.new('ShaderNodeVectorMath'); v.operation='MULTIPLY_ADD'; v.inputs[1].default_value=(.5,.5,-.5); v.inputs[2].default_value=(.5,.5,.5); nt.links.new(g.outputs['Normal'],vt.inputs[0]); nt.links.new(vt.outputs[0],v.inputs[0]); nt.links.new(v.outputs[0],e.inputs[0])
    for k in types:
        col=build(k,0); cam.ortho_scale=15.6; cam.sensor_fit='VERTICAL'
        for what in('col','nrm','msk'):
            for n,m in mats.items(): mk(m,n,what,0)
            for v in range(8):
                az=v*math.pi/4; co.location=(math.sin(az)*40,-math.cos(az)*40,7.5); co.rotation_euler=(math.pi/2,0,az); sc.render.filepath=T+f'imp/{k}_{v}_{what}.png'; bpy.ops.render.render(write_still=True)
        for o in list(col.objects): bpy.data.objects.remove(o)
