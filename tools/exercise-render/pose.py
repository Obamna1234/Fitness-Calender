import bpy, math, sys, json
from mathutils import Vector, Matrix
def V(f,z,x=0.0): return Vector((x,-f,z))      # f = forward (figure faces -Y)
def deg(a): return math.radians(a)
def ik(a,t,l1,l2,bend):   # a,t in (f,z); returns joint; bend=+1 knee/elbow toward +f side
    dx,dz=t[0]-a[0],t[1]-a[1]; d=math.hypot(dx,dz); d=max(abs(l1-l2)+1e-4,min(l1+l2-1e-4,d))
    base=math.atan2(dz,dx); A=math.acos(max(-1,min(1,(l1*l1+d*d-l2*l2)/(2*l1*d))))
    ang=base+bend*A; return (a[0]+l1*math.cos(ang),a[1]+l1*math.sin(ang))
def sag(ang): return (math.sin(ang),math.cos(ang))  # unit (f,z) for torso leaning forward by ang from vertical
def smooth(x): x=max(0,min(1,x)); return x*x*(3-2*x)
def wave(t):
    t%=1.0
    if t<0.08: return 0.0
    if t<0.46: return smooth((t-0.08)/0.38)
    if t<0.54: return 1.0
    if t<0.92: return 1-smooth((t-0.54)/0.38)
    return 0.0
def lerp(a,b,t): return a+(b-a)*t

ao=None
def setup():
    global ao
    bpy.ops.wm.open_mainfile(filepath='/home/claude/hum/rigged.blend')
    ao=bpy.data.objects['Rig']; return ao
def rest():
    return {b.name:(b.head_local.copy(),b.tail_local.copy()) for b in ao.data.bones}
L=None
def pose(spec):
    """spec: root=(f,z) pelvis offset, tilt,... directions as (f,z) 2D unit vectors or 3D Vectors, per bone."""
    R=rest(); A={}; HN={}; TN={}
    order=['pelvis','spine','chest','neck','head','thighR','shinR','footR','thighL','shinL','footL','clavR','upperR','foreR','handR','clavL','upperL','foreL','handL']
    par={'spine':'pelvis','chest':'spine','neck':'chest','head':'neck','clavR':'chest','clavL':'chest','upperR':'clavR','upperL':'clavL','foreR':'upperR','foreL':'upperL','handR':'foreR','handL':'foreL','thighR':'pelvis','thighL':'pelvis','shinR':'thighR','shinL':'thighL','footR':'shinR','footL':'shinL'}
    chain={'spine','chest','neck','head','upperR','upperL','foreR','foreL','handR','handL','shinR','shinL','footR','footL'}
    def rot(b,d):
        h,t=R[b]; return (t-h).normalized().rotation_difference(d.normalized()).to_matrix().to_4x4()
    # pelvis first; spec['dir'][bone]=Vector. Legs/arms solved with IK once hips/shoulders are known.
    D=dict(spec['dir'])
    def place(b):
        h,t=R[b]
        if b=='pelvis': Hn=h+Vector((0,-spec['root'][0],spec['root'][1]))
        elif b in chain: Hn=TN[par[b]]
        else:
            p=par[b]; Hn=HN[p]+A[p].to_3x3()@(h-R[p][0])
        HN[b]=Hn; return Hn
    def finish(b,d):
        h,t=R[b]; Hn=HN[b]; Rm=rot(b,d); A[b]=Matrix.Translation(Hn)@Rm@Matrix.Translation(-h)
        TN[b]=Hn+Rm.to_3x3()@(t-h)
    for b in ['pelvis','spine','chest','neck','head']:
        place(b); finish(b,D[b])
    for s in 'RL':
        place('thigh'+s); hip=HN['thigh'+s]
        if 'ankle'+s in spec:
            fa,za=spec['ankle'+s]; k=hip.x
            l1=(R['thigh'+s][1]-R['thigh'+s][0]).length; l2=(R['shin'+s][1]-R['shin'+s][0]).length
            knee=ik((-hip.y,hip.z),(fa,za),l1,l2,spec.get('kneebend'+s,1))
            kn=V(knee[0],knee[1],R['shin'+s][0].x); an=V(fa,za,R['foot'+s][0].x)
            D['thigh'+s]=kn-hip; D['shin'+s]=an-kn
        finish('thigh'+s,D['thigh'+s]); place('shin'+s); finish('shin'+s,D['shin'+s]); place('foot'+s); finish('foot'+s,D['foot'+s])
        place('clav'+s); finish('clav'+s,D['clav'+s]); place('upper'+s); sh=HN['upper'+s]
        if 'hand'+s in spec:
            fh,zh=spec['hand'+s]; l1=(R['upper'+s][1]-R['upper'+s][0]).length; l2=(R['fore'+s][1]-R['fore'+s][0]).length+0.0
            el=ik((-sh.y,sh.z),(fh,zh),l1,l2,spec.get('elbowbend'+s,-1)); xo=sh.x+(0.07 if s=='R' else -0.07)
            e3=V(el[0],el[1],xo); h3=V(fh,zh,xo)
            D['upper'+s]=e3-sh; D['fore'+s]=h3-e3; D['hand'+s]=h3-e3
        finish('upper'+s,D['upper'+s]); place('fore'+s); finish('fore'+s,D['fore'+s]); place('hand'+s); finish('hand'+s,D['hand'+s])
    for b in order:
        pb=ao.pose.bones[b]; pb.matrix=A[b]@ao.data.bones[b].matrix_local
        bpy.context.view_layer.update()
    return HN,TN
