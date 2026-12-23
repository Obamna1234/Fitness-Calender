from pose import *
import pose as P
def T3(a): return Vector((0,-math.sin(a),math.cos(a)))
def torso(p,s,c,n,h): return {'pelvis':T3(p),'spine':T3(s),'chest':T3(c),'neck':T3(n),'head':T3(h)}
def base_dirs(): return {'clavR':Vector((1,0,-.1)),'clavL':Vector((-1,0,-.1)),'footR':V(1,-.18),'footL':V(1,-.18),
    'thighR':Vector((0,0,-1)),'thighL':Vector((0,0,-1)),'shinR':Vector((0,0,-1)),'shinL':Vector((0,0,-1)),
    'upperR':Vector((0,0,-1)),'upperL':Vector((0,0,-1)),'foreR':Vector((0,0,-1)),'foreL':Vector((0,0,-1)),'handR':Vector((0,0,-1)),'handL':Vector((0,0,-1))}
def shoulder_est(rf,rz,ang): return (-.03+rf+.46*math.sin(ang), .92+rz+.46*math.cos(ang))
def squat(w):
    t=deg(36)*w; d=base_dirs(); d.update(torso(.5*t,.8*t,t,.7*t,.3*t)); rf,rz=-.27*w,-.42*w
    sf,sz=shoulder_est(rf,rz,.85*t); hand=(sf+.52,sz-.03)
    return dict(root=(rf,rz),dir=d,ankleR=(-.05,.09),ankleL=(-.05,.09),handR=hand,handL=hand,elbowbendR=-1,elbowbendL=-1),(0,.8)
def pushup(w):
    a=deg(lerp(17,4,w)); dd=(math.cos(a),math.sin(a)); ank=(-1.25,.15)
    hip=(ank[0]+.83*dd[0],ank[1]+.83*dd[1]); phi=deg(90)-a
    d=base_dirs(); d.update(torso(phi,phi,phi,phi-deg(12),phi-deg(25)))
    d['footR']=d['footL']=V(-.5,-.87)
    hand=(-.017,.05); sp=dict(root=(hip[0]+.03,hip[1]-.92),dir=d,ankleR=ank,ankleL=ank,handR=hand,handL=hand,elbowbendR=-1,elbowbendL=-1,kneebendR=1,kneebendL=1)
    return sp,(-.65,.3)
def hinge(w):
    t=deg(68)*w; d=base_dirs(); d.update(torso(.6*t,.9*t,t,.55*t,.45*t)); rf,rz=-.26*w,-.07*w
    sf,sz=shoulder_est(rf,rz,.9*t); hand=(sf+.02,sz-.5)
    return dict(root=(rf,rz),dir=d,ankleR=(-.05,.09),ankleL=(-.05,.09),handR=hand,handL=hand,elbowbendR=-1,elbowbendL=-1),(0,.8),hand
def press(w):
    d=base_dirs(); d.update(torso(0,0,0,0,0)); sf,sz=shoulder_est(0,0,0)
    r=(sf+.07,sz+.02); u=(sf+.01,sz+.56); hand=(lerp(r[0],u[0],w),lerp(r[1],u[1],w))
    return dict(root=(0,0),dir=d,ankleR=(-.05,.09),ankleL=(-.05,.09),handR=hand,handL=hand,elbowbendR=-1,elbowbendL=-1),(0,.95),hand
def lunge(w):
    t=deg(6); d=base_dirs(); d.update(torso(t,t,t,t*.5,0)); rf,rz=-.28*w,-.42*w
    sf,sz=shoulder_est(rf,rz,t); hand=(sf+.02,sz-.5)
    d['footL']=V(lerp(1,.35,w),lerp(-.18,-.94,w))
    return dict(root=(rf,rz),dir=d,ankleR=(-.05,.09),ankleL=(lerp(-.05,-.80,w),lerp(.09,.26,w)),handR=hand,handL=hand,elbowbendR=-1,elbowbendL=-1,kneebendR=1,kneebendL=1),(-.3,.8),hand
def bridge(w):
    b=deg(35)*w; S=(0,.14); hip=(.46*math.cos(b),.14+.46*math.sin(b)); d=base_dirs()
    td=Vector((0,math.cos(b),-math.sin(b))); d.update({k:td for k in('pelvis','spine','chest')}); d['neck']=td; d['head']=Vector((0,1,-.25))
    d['footR']=d['footL']=V(1,-.1)
    sp=dict(root=(hip[0]+.03,hip[1]-.92),dir=d,ankleR=(.82,.09),ankleL=(.82,.09),handR=(.40,.07),handL=(.40,.07),elbowbendR=1,elbowbendL=1,kneebendR=1,kneebendL=1)
    return sp,(.4,.5)
EX={'squat':squat,'pushup':pushup,'hinge':hinge,'press':press,'lunge':lunge,'bridge':bridge}
