# Blender：渲染枝片。正交俯视，分别输出颜色(含遮蔽)、法线、雪掩码
import bpy, numpy as np, sys, math
i=int(sys.argv[sys.argv.index('--')+1]); T='/tmp/feibai/bake/tree/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'
p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=d.type=='METAL'
sc.cycles.device='GPU'; sc.cycles.samples=32; sc.cycles.use_denoising=False; sc.cycles.max_bounces=3; sc.cycles.transparent_max_bounces=4
def mesh(name,v,f,mat,smooth=False):
    m=bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co',v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index',f.ravel())
    m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype=np.int32)); m.update(calc_edges=True); 
    if smooth: m.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    o=bpy.data.objects.new(name,m); sc.collection.objects.link(o); m.materials.append(mat); return o
def emis(name,build):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); out=nt.nodes.new('ShaderNodeOutputMaterial'); e=nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0],out.inputs[0]); build(nt,e); return m
z=np.load(T+f'branch{i}.npz')
objs={k:mesh(k,z[a],z[b],bpy.data.materials.new(k),k=='snow') for k,a,b in(('needle','nv','nf'),('twig','tv','tf'),('snow','sv','sf'))}
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=2.4; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(1.1,0,3); co.rotation_euler=(0,0,0)
sc.render.resolution_x=1536; sc.render.resolution_y=1280; sc.render.film_transparent=True
sc.view_settings.view_transform='Raw'; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.color_depth='16'
def setmat(f): 
    for k,o in objs.items(): o.data.materials[0]=f(k)
def nrm(k):
    def b(nt,e):
        g=nt.nodes.new('ShaderNodeNewGeometry'); m=nt.nodes.new('ShaderNodeVectorMath'); m.operation='MULTIPLY_ADD'; m.inputs[1].default_value=(.5,.5,.5); m.inputs[2].default_value=(.5,.5,.5); nt.links.new(g.outputs['Normal'],m.inputs[0]); nt.links.new(m.outputs[0],e.inputs[0])
    return emis('n',b)
def col(k):
    def b(nt,e):
        ao=nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples=8; ao.inputs['Distance'].default_value=.22
        c={'snow':(.92,.92,.92,1),'twig':(.075,.05,.035,1),'needle':(.032,.052,.026,1)}[k]
        if k=='needle':
            tx=nt.nodes.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value=9; r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=(.018,.034,.02,1); r.color_ramp.elements[1].color=(.06,.085,.038,1); g=nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'],tx.inputs['Vector']); nt.links.new(tx.outputs['Fac'],r.inputs[0]); nt.links.new(r.outputs[0],ao.inputs['Color'])
        else: ao.inputs['Color'].default_value=c
        nt.links.new(ao.outputs['Color'],e.inputs[0])
    return emis('c',b)
def msk(k): return emis('m',lambda nt,e: setattr(e.inputs[0],'default_value',(1,1,1,1) if k=='snow' else (0,0,0,1)))
for nm,f in(('col',col),('nrm',nrm),('msk',msk)):
    setmat(f); sc.render.filepath=T+f'b{i}_{nm}.png'; bpy.ops.render.render(write_still=True)
