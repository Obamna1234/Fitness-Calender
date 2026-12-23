import bpy
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath='/home/claude/hum/rigged.blend')
body=bpy.data.objects['Body']; ao=bpy.data.objects['Rig']
bones={b.name:(b.head_local.copy(),b.tail_local.copy()) for b in ao.data.bones}
def seg_d(p,a,b):
    ab=b-a; t=max(0,min(1,(p-a).dot(ab)/ab.dot(ab))); return (p-(a+ab*t)).length
# radius-ish scale per bone so thin hands/feet don't lose to big bones
for v in body.data.vertices:
    p=v.co
    ds={n:seg_d(p,a,b) for n,(a,b) in bones.items()}
    # side guard for arms/legs: only same-side limb bones for verts clearly on one side
    side='R' if p.x>0 else 'L'
    for n in list(ds):
        if n[-1] in 'RL' and n[-1]!=side and abs(p.x)>0.05: ds[n]=ds[n]+1.0
    w={n:1.0/(d+0.012)**3 for n,d in ds.items()}
    top=sorted(w.items(),key=lambda kv:-kv[1])[:4]; s=sum(x for _,x in top)
    for g in body.vertex_groups: g.remove([v.index])
    for n,x in top: body.vertex_groups[n].add([v.index],x/s,'REPLACE')
print('unweighted',sum(1 for v in body.data.vertices if not v.groups))
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/hum/rigged.blend')
