import bpy,math,numpy as np
bpy.ops.wm.open_mainfile(filepath='/tmp/feibai/tools/hbm/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend')
o=bpy.data.objects['GEO-body_male_realistic']; m=o.data; v=np.empty(len(m.vertices)*3,np.float32); m.vertices.foreach_get('co',v); v=v.reshape(-1,3); print('B',v.min(0),v.max(0), [g.name for g in o.vertex_groups][:5], len(m.polygons))
f=np.array([[p.vertices[i] for i in range(4)] if len(p.vertices)==4 else list(p.vertices)+[p.vertices[0]] for p in m.polygons]); np.savez('/tmp/feibai/bake/body.npz',v=v,f=f)
for z in np.arange(0.05,1.75,.1):
    s=v[(abs(v[:,2]-z)<.02)&(v[:,0]>.0)]; print('z%.2f x %.3f..%.3f y %.3f..%.3f'%(z,s[:,0].min(),s[:,0].max(),s[:,1].min(),s[:,1].max()),end=' | ')
sc=bpy.data.scenes.new('s'); bpy.context.window.scene=sc; n=bpy.data.objects.new('b',m); sc.collection.objects.link(n); n2=bpy.data.objects.new('b2',m); n2.location.x=1.2; n2.rotation_euler.z=math.pi/2; sc.collection.objects.link(n2)
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=2.6; co=bpy.data.objects.new('c',c); co.location=(.5,-5,.88); co.rotation_euler=(math.pi/2,0,0); sc.collection.objects.link(co); sc.camera=co
sc.render.engine='BLENDER_WORKBENCH'; sc.render.resolution_x=1000; sc.render.resolution_y=740; sc.render.filepath='/tmp/feibai/shots/body.png'; bpy.ops.render.render(write_still=True)
