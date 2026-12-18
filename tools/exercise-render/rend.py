import sys, os; sys.path.insert(0,'/home/claude/hum')
from ex import *; import pose as P
CEN={'squat':(.0,.72,1.7),'pushup':(-.62,.35,1.9),'hinge':(-.05,.78,1.8),'press':(0,1.0,2.3),'lunge':(-.3,.76,1.8),'bridge':(.35,.4,1.9)}
def scene(res):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=int(res.get('samples',24))
    sc.cycles.use_denoising=True
    try: sc.cycles.denoiser='OPENIMAGEDENOISE'
    except Exception: pass
    sc.render.resolution_x=sc.render.resolution_y=res['px']; sc.render.film_transparent=True
    w=bpy.data.worlds.new('w'); w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.083,0.098,0.133,1); bg.inputs[1].default_value=0.5; sc.world=w
    # floor
    bpy.ops.mesh.primitive_plane_add(size=12,location=(0,0,0)); fl=bpy.context.object
    m=bpy.data.materials.new('floor'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0.10,0.12,0.17,1); b.inputs['Roughness'].default_value=0.8; fl.data.materials.append(m); fl.is_shadow_catcher=True
    for loc,en,sz in [((2.5,-3,3.5),430,2.5),((-3,-1.5,2),150,3),((0,3,2.5),300,2)]:
        l=bpy.data.lights.new('l','AREA'); l.energy=en; l.size=sz; lo=bpy.data.objects.new('l',l); sc.collection.objects.link(lo); lo.location=loc
        d=Vector((0,0,.8))-Vector(loc); lo.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); cam.data.type='ORTHO'; sc.camera=cam
    # dumbbells
    for s in 'RL':
        parts=[]
        bpy.ops.mesh.primitive_cylinder_add(radius=.018,depth=.16); parts.append(bpy.context.object)
        for dx in (-.085,.085):
            bpy.ops.mesh.primitive_cylinder_add(radius=.05,depth=.05,location=(dx,0,0)); parts.append(bpy.context.object)
        for p in parts: p.rotation_euler=(0,math.pi/2,0)
        for p in parts: p.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); db=bpy.context.object; db.name='db'+s
        bpy.ops.object.transform_apply(rotation=True)
        mm=bpy.data.materials.new('db'); mm.use_nodes=True; bb=mm.node_tree.nodes['Principled BSDF']; bb.inputs['Base Color'].default_value=(0.55,0.62,1.0,1); bb.inputs['Metallic'].default_value=.3; bb.inputs['Roughness'].default_value=.4; db.data.materials.append(mm)
    return cam
AZ={'squat':32,'pushup':60,'hinge':35,'press':25,'lunge':45,'bridge':65}
def render(key,w,path,cam,az=None):
    import os; az=float(os.environ.get('AZ',AZ[key]))
    r=EX[key](w); spec,cen=r[0],CEN[key]; HN,TN=P.pose(spec)
    for s in 'RL':
        db=bpy.data.objects['db'+s]
        if key in ('hinge','press','lunge'):
            h=HN['hand'+s]; t=TN['hand'+s]; db.location=(h+t)/2+Vector((0,0,0)); db.hide_render=False
        else: db.hide_render=True
    c=Vector((0,-cen[0],cen[1])); a=deg(az); dirv=Vector((math.cos(a),-math.sin(a),0.12)).normalized()
    cam.location=c+dirv*6; cam.rotation_euler=(-dirv).to_track_quat('-Z','Y').to_euler(); cam.data.ortho_scale=cen[2]
    sc=bpy.context.scene; sc.render.filepath=path; bpy.ops.render.render(write_still=True)
    from PIL import Image
    im=Image.open(path).convert('RGBA'); bgc=Image.new('RGBA',im.size,(0x15,0x19,0x22,255)); bgc.alpha_composite(im); bgc.convert('RGB').save(path)
if __name__=='__main__':
    key=sys.argv[-4]; n=int(sys.argv[-3]); px=int(sys.argv[-2]); outdir=sys.argv[-1]
    import os; os.makedirs(outdir,exist_ok=True)
    P.setup(); cam=scene({'px':px,'samples':int(os.environ.get('SMP',20))})
    ts=[i/n for i in range(n)] if n>1 else [0.27]
    for i,t in enumerate(ts): render(key,wave(t) if n>1 else 1.0,f'{outdir}/{key}_{i:03d}.png',cam)
