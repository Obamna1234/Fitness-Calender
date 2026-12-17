import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath='/home/claude/odf/antonia.polygon-1.2-meshonly/AntoniaA-lo-1.2.obj')
o=bpy.context.selected_objects[0]
bpy.context.view_layer.objects.active=o
o.scale=(1,1,1)
# bake import rotation and scale to 1.70m
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
vs=[v.co.copy() for v in o.data.vertices]
zmin=min(v.z for v in vs); zmax=max(v.z for v in vs); s=1.70/(zmax-zmin)
for v in o.data.vertices: v.co=(v.co-__import__('mathutils').Vector((0,0,zmin)))*s
vs=[v.co for v in o.data.vertices]
print('scaled bbox',[(round(min(v[i] for v in vs),3),round(max(v[i] for v in vs),3)) for i in range(3)])
for z in [0.05,0.2,0.45,0.5,0.85,0.9,1.0,1.1,1.2,1.3,1.4,1.45,1.5,1.55,1.6,1.65]:
    sl=[v for v in vs if abs(v.z-z)<0.02]
    if sl: print(z,'x',round(min(v.x for v in sl),2),round(max(v.x for v in sl),2),'y',round(min(v.y for v in sl),2),round(max(v.y for v in sl),2))
print('hand tip right',max(vs,key=lambda v:v.x)); 
# elbow guess: arm centerline x at several x slices
for x in [0.2,0.3,0.4,0.5,0.6,0.7]:
    sl=[v for v in vs if abs(v.x-x)<0.02]
    if sl: print('x',x,'z',round(min(v.z for v in sl),2),round(max(v.z for v in sl),2),'y',round(min(v.y for v in sl),2),round(max(v.y for v in sl),2))
# front direction: nose = most protruding y near z 1.6
head=[v for v in vs if v.z>1.55]; print('head y range',min(v.y for v in head),max(v.y for v in head))
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/hum/base.blend')
