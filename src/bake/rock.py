# 扫描岩石减面：保留高模法线，贴图缩小
import bpy,numpy as np,json
out=[];raw=b''
for k in('boulder_01','namaqualand_boulder_02'):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'/tmp/feibai/ph/{k}/{k}.gltf')
    o=max((x for x in bpy.data.objects if x.type=='MESH'),key=lambda x:len(x.data.vertices)); bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0004); bpy.ops.object.mode_set(mode='OBJECT'); [setattr(p,'use_smooth',True) for p in o.data.polygons]
    n0=len(o.data.polygons); m=o.modifiers.new('d','DECIMATE'); m.ratio=2600/n0; dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg).to_mesh(); e.calc_loop_triangles(); L=len(e.loops); v=np.empty(len(e.vertices)*3); e.vertices.foreach_get('co',v); v=v.reshape(-1,3); vn=np.empty(len(e.vertices)*3); e.vertices.foreach_get('normal',vn); vn=vn.reshape(-1,3); vi=np.empty(L,np.int32); e.loops.foreach_get('vertex_index',vi); uv=np.empty(L*2); e.uv_layers[0].data.foreach_get('uv',uv); uv=uv.reshape(-1,2); t=np.empty(len(e.loop_triangles)*3,np.int32); e.loop_triangles.foreach_get('loops',t)
    key=np.concatenate([vi[:,None],np.round(uv*4096).astype(int)],1); u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); P=v[vi[ix]];N=vn[vi[ix]];U=uv[ix];T=inv.ravel()[t]
    c=(P.max(0)+P.min(0))/2; s=(P[:,:2].max(0)-P[:,:2].min(0)).max()/2; P=(P-[c[0],c[1],P[:,2].min()])/s; print('K',k,n0,len(P),len(T)//3,'h',P[:,2].max())
    P=np.stack([P[:,0],P[:,2],-P[:,1]],1);N=np.stack([N[:,0],N[:,2],-N[:,1]],1)
    raw+=(P/2.5*32767).round().astype('<i2').tobytes()+np.concatenate([(N*127).round(),np.zeros((len(N),1))],1).astype(np.int8).tobytes()+(U.clip(0,1)*65535).astype('<u2').tobytes()+T.astype('<u2').tobytes(); 
    if len(T)//3%2: raw+=b'\0\0'
    out.append(dict(nv=len(P),nt=len(T)//3))
A='/Volumes/CodingNas/飞白滑雪/assets/'; open(A+'rock.bin','wb').write(raw); json.dump(out,open(A+'rock.json','w'))
