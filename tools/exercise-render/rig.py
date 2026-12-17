import bpy, bmesh
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath='/home/claude/hum/base.blend')
body=[o for o in bpy.data.objects if o.type=='MESH'][0]; body.name='Body'
B={}  # name: (head, tail, parent)
def add(n,h,t,p=None): B[n]=(Vector(h),Vector(t),p)
add('pelvis',(0,.03,.92),(0,.03,1.0)); add('spine',(0,.03,1.0),(0,.04,1.26),'pelvis'); add('chest',(0,.04,1.26),(0,.05,1.44),'spine')
add('neck',(0,.05,1.44),(0,.05,1.52),'chest'); add('head',(0,.05,1.52),(0,.05,1.70),'neck')
for s,k in (('R',1),('L',-1)):
    add('clav'+s,(.02*k,.04,1.40),(.18*k,.03,1.38),'chest'); add('upper'+s,(.18*k,.03,1.38),(.41*k,.025,1.37),'clav'+s)
    add('fore'+s,(.41*k,.025,1.37),(.64*k,0,1.465),'upper'+s); add('hand'+s,(.64*k,0,1.465),(.75*k,-.02,1.49),'fore'+s)
    add('thigh'+s,(.09*k,.05,.93),(.10*k,.06,.49),'pelvis'); add('shin'+s,(.10*k,.06,.49),(.10*k,.05,.09),'thigh'+s)
    add('foot'+s,(.10*k,.05,.09),(.10*k,-.13,.03),'shin'+s)
# clothing: assign materials by rest position BEFORE rigging
def mat(n,c,r=.6):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=c; b.inputs['Roughness'].default_value=r; return m
def setc(name,c,r=.55):
    m=bpy.data.materials[name]; m.use_nodes=True; bs=m.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value=c; bs.inputs['Roughness'].default_value=r
SK=(0.50,0.33,0.23,1)
for n in ('skinBody','skinFace'): setc(n,SK)
setc('skinScalp',(0.06,0.045,0.04,1),.7); setc('brows',(0.05,0.04,0.035,1)); setc('lashes',SK); setc('lips',(0.42,0.22,0.19,1)); setc('scleraLeft',(0.9,0.9,0.88,1)); setc('scleraRight',(0.9,0.9,0.88,1))
setc('irisLeft',(0.12,0.07,0.04,1)); setc('irisRight',(0.12,0.07,0.04,1)); setc('pupilLeft',(0.12,0.07,0.04,1)); setc('pupilRight',(0.12,0.07,0.04,1)); setc('brows',(0.12,0.09,0.07,1)); setc('teeth',(0.9,0.9,0.85,1)); setc('nailsFingers',(0.55,0.4,0.33,1)); setc('nailsToes',(0.55,0.4,0.33,1))
for n in ('brows','lashes'):
    bpy.data.materials[n].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=0.0
top=mat('top',(0.37,0.92,0.83,1),.7); shorts=mat('shorts',(0.10,0.13,0.28,1),.75)
for m in (top,shorts): body.data.materials.append(m)
ti=len(body.data.materials)-2; si=ti+1; skin_i=[i for i,m in enumerate(body.data.materials) if m.name=='skinBody'][0]
for p in body.data.polygons:
    if body.data.materials[p.material_index].name!='skinBody': continue
    c=p.center; ax=abs(c.x)
    if 1.13<=c.z<=1.40 and ax<0.18: p.material_index=ti
    elif 0.74<=c.z<=1.00 and ax<0.27: p.material_index=si
arm=bpy.data.armatures.new('Rig'); ao=bpy.data.objects.new('Rig',arm); bpy.context.scene.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,p) in B.items():
    eb=arm.edit_bones.new(n); eb.head=h; eb.tail=t
    if p: eb.parent=arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active=ao
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('groups',len(body.vertex_groups),[g.name for g in body.vertex_groups][:30])
# count unweighted verts
un=sum(1 for v in body.data.vertices if not v.groups); print('unweighted',un)
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/hum/rigged.blend')
