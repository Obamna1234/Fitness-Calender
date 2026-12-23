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
SK=(0.42,0.27,0.19,1)
for n in ('skinBody','skinFace'):
    setc(n,SK,.5); bs=bpy.data.materials[n].node_tree.nodes['Principled BSDF']
    for k,v in (('Subsurface Weight',0.3),('Subsurface Scale',0.04)):
        try: bs.inputs[k].default_value=v
        except Exception as e: print('ss',k,e)
    try: bs.inputs['Subsurface Radius'].default_value=(1.0,0.35,0.2)
    except Exception: pass
setc('skinScalp',(0.06,0.045,0.04,1),.7); setc('brows',(0.05,0.04,0.035,1)); setc('lashes',SK); setc('lips',(0.42,0.22,0.19,1)); setc('scleraLeft',(0.9,0.9,0.88,1)); setc('scleraRight',(0.9,0.9,0.88,1))
setc('irisLeft',(0.12,0.07,0.04,1)); setc('irisRight',(0.12,0.07,0.04,1)); setc('pupilLeft',(0.12,0.07,0.04,1)); setc('pupilRight',(0.12,0.07,0.04,1)); setc('brows',(0.12,0.09,0.07,1)); setc('teeth',(0.9,0.9,0.85,1)); setc('nailsFingers',(0.55,0.4,0.33,1)); setc('nailsToes',(0.55,0.4,0.33,1))
for n in ('brows','lashes','corneaLeft','corneaRight','lacrimals'):
    bpy.data.materials[n].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=0.0
SHOE=(0.88,0.90,0.94,1)
setc('toeCap',SHOE,.6); setc('nailsToes',SHOE,.6)
m=bpy.data.materials['skinBody']; nt=m.node_tree; N=nt.nodes; Lk=nt.links; bsdf=N['Principled BSDF']
tc=N.new('ShaderNodeTexCoord'); sep=N.new('ShaderNodeSeparateXYZ'); Lk.new(tc.outputs['Generated'],sep.inputs[0])
def math(op,a,b=None,clamp=False):
    n=N.new('ShaderNodeMath'); n.operation=op; n.use_clamp=clamp
    for i,v in enumerate((a,b)):
        if v is None: continue
        if isinstance(v,(int,float)): n.inputs[i].default_value=v
        else: Lk.new(v,n.inputs[i])
    return n.outputs[0]
X0,XW,ZH=-0.753,1.506,1.70
def gx(wx): return (wx-X0)/XW
def gz(wz): return wz/ZH
def band(val,lo,hi,soft=0.004):
    a=math('GREATER_THAN',val,lo); b=math('LESS_THAN',val,hi); return math('MULTIPLY',a,b)
zz=sep.outputs[2]; xx=sep.outputs[0]
xabs=math('ABSOLUTE',math('SUBTRACT',xx,gx(0)))                 # |x| in generated units
top_m=math('MULTIPLY',band(zz,gz(1.15),gz(1.40)),math('LESS_THAN',xabs,0.18/XW))
sh_m=math('MULTIPLY',band(zz,gz(0.74),gz(1.00)),math('LESS_THAN',xabs,0.27/XW))
shoe_m=math('LESS_THAN',zz,gz(0.075))
def rgb(c):
    n=N.new('ShaderNodeRGB'); n.outputs[0].default_value=c; return n.outputs[0]
def mix(f,a,b):
    n=N.new('ShaderNodeMix'); n.data_type='RGBA'; Lk.new(f,n.inputs[0]); 
    for i,v in ((6,a),(7,b)):
        if isinstance(v,tuple): n.inputs[i].default_value=v
        else: Lk.new(v,n.inputs[i])
    return n.outputs[2]
c1=mix(top_m,SK,(0.37,0.92,0.83,1)); c2=mix(sh_m,c1,(0.10,0.13,0.28,1)); c3=mix(shoe_m,c2,SHOE)
Lk.new(c3,bsdf.inputs['Base Color'])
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
