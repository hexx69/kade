"""Append six activity takes with explicit hand and prop contacts."""
import math
from pathlib import Path
import sys

from mathutils import Quaternion, Vector

from convert import CONTRACT
from motion import BONE_NAMES, clip, data_file, load
from motion_sources import stage
from pack import require
from rest import ELBOW, FOOT, HEIGHT, HIP, KNEE, SHOULDER, WRIST
from rocketbox import target_points

CLIP = CONTRACT['CLIP']
DOWN = Vector((0,-1,0))
REST = target_points()
HALF_HAND = HEIGHT*.035
TAKES = [
    ('CARRY','static','m_trolley_idle',True),
    ('SLEEP','static','m_sit_chair_idle_relaxed_01',True),
    ('FEED_BIRDS','static','m_crouch_gestic',True),
    ('LEAN_SILL','static','m_work_table',True),
    ('HAND_OVER','static','m_documents_out',True),
    ('SWEEP','static','m_work_mid',True),
]
CONTACT = {
    'CARRY': (-.175,-.02,-.04),
    'SLEEP': (.12,.02,0),
    'FEED_BIRDS': (0,-.041,0),
    'LEAN_SILL': (0,.18,0),
    'HAND_OVER': (0,-.033,0),
    'SWEEP': (0,-.93,0),
}


def unpack(frame):
    return Vector(frame[:3]), {name:Quaternion((frame[6+i*4],*frame[3+i*4:6+i*4]))
                               for i,name in enumerate(BONE_NAMES)}


def pack(root, q):
    return (*root, *(v for name in BONE_NAMES for v in (q[name].x,q[name].y,q[name].z,q[name].w)))


def joint(q, name, parent, pivot):
    return pivot + q[parent] @ (REST[name]-REST[parent])


def torso(root,q):
    return joint(q,'TORSO','PELVIS',REST['PELVIS']+root)


def hand_to(root,q,side,target,orientation,elbow_pole,check=True):
    """Retain shoulder placement and solve wrist position using the rig lengths."""
    upper,lower,hand=(prefix+'_'+side for prefix in ('UARM','LARM','HAND'))
    shoulder=joint(q,upper,'TORSO',torso(root,q))
    wrist=target-orientation@(DOWN*HALF_HAND)
    delta=wrist-shoulder
    maximum=SHOULDER-WRIST-.003
    span=max(.04,min(maximum,delta.length))
    if check:
        require(abs(span-delta.length)<.012,f'{side} hand beyond reach by {abs(span-delta.length):.3f} m')
    direction=delta.normalized()
    pole=elbow_pole-shoulder
    pole=(pole-direction*pole.dot(direction)).normalized()
    ua,la=SHOULDER-ELBOW,ELBOW-WRIST
    along=(ua**2-la**2+span**2)/(2*span)
    elbow=shoulder+direction*along+pole*math.sqrt(max(0,ua**2-along**2))
    for name, aim in ((upper,elbow-shoulder),(lower,shoulder+direction*span-elbow)):
        q[name]=((q[name]@DOWN).rotation_difference(aim.normalized())@q[name]).normalized()
    q[hand]=orientation
    return shoulder+direction*span+orientation@(DOWN*HALF_HAND)


def grounded_legs(root,q,targets):
    upper,lower=HIP-KNEE,KNEE-FOOT
    pelvis=REST['PELVIS']+root
    for side,target in targets:
        leg,shin,foot=(part+'_'+side for part in ('ULEG','LLEG','FOOT'))
        hip=joint(q,leg,'PELVIS',pelvis)
        delta=target-hip
        axis=delta.normalized()
        bend=Vector((0,0,-1))
        bend=(bend-axis*bend.dot(axis)).normalized()
        span=min(upper+lower-.002,delta.length)
        along=(upper**2-lower**2+span**2)/(2*span)
        knee=hip+axis*along+bend*math.sqrt(max(0,upper**2-along**2))
        q[leg]=DOWN.rotation_difference((knee-hip).normalized())
        q[shin]=DOWN.rotation_difference((hip+axis*span-knee).normalized())
        q[foot]=Quaternion()


def tilt(axis,angle):
    return Quaternion(Vector(axis),angle)


def ease(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)


def sample(frames,t):
    return frames[min(len(frames)-1,int(t*len(frames)))]


def contact_take(name, source, walk):
    _,fps,_,_,captured=source
    rows=[]
    error=0.
    count=len(walk[4]) if name=='CARRY' else min(len(captured),180)
    for i in range(count):
        t=i/count
        wave=math.sin(math.tau*t)
        root,q=unpack(walk[4][i] if name=='CARRY' else sample(captured,t))
        pole_l,pole_r=Vector((-.47,1.03,.08)),Vector((.47,1.03,.08))
        targets=[]
        if name=='CARRY':
            _,donor=unpack(sample(captured,t))
            for key in ('HEAD','TORSO','UARM_L','UARM_R','LARM_L','LARM_R'):
                q[key]=q[key].slerp(donor[key],.35 if key in ('TORSO','HEAD') else .87)
            orientation=DOWN.rotation_difference(Vector((0,0,-1)))
            height=1.04 + root.y*.65
            targets=[('L',Vector((-.175,height,-.37)),orientation,pole_l),
                     ('R',Vector((.175,height,-.37)),orientation,pole_r)]
        elif name=='SLEEP':
            root=Vector((0,-.34+.006*wave,0))
            recline=tilt((0,0,1),-math.pi*.5)
            q={k:recline for k in BONE_NAMES}
            q['TORSO']=tilt((0,0,1),-1.49+.012*wave)
            q['HEAD']=tilt((0,0,1),-1.53)
            for side,angle in (('L',.35),('R',.19)):
                q['ULEG_'+side]=tilt((0,1,0),angle)@recline
                q['LLEG_'+side]=tilt((0,1,0),-.28)@recline
                q['FOOT_'+side]=q['LLEG_'+side]
            targets=[('L',Vector((.29,.53,-.092)),recline,Vector((.08,.43,-.25))),
                     ('R',Vector((.40,.54,.081)),recline,Vector((.12,.43,.29)))]
        elif name=='FEED_BIRDS':
            release=ease((t-.20)/.23)*(1-ease((t-.53)/.27))
            root.y=min(-.17,max(-.30,root.y))
            q['TORSO']=tilt((1,0,0),-.47)
            q['HEAD']=tilt((1,0,0),-.36)
            grounded_legs(root,q,(('L',Vector((-.15,FOOT,.08))),('R',Vector((.16,FOOT,-.19)))))
            targets=[('R',Vector((.16+.13*release,.78-.10*release,-.25-.175*release)),
                      tilt((1,0,0),.51+.42*release),pole_r)]
        elif name=='LEAN_SILL':
            root.y=max(-.05,min(.01,root.y))
            q['TORSO']=tilt((1,0,0),-.28+.022*wave)
            orientation=tilt((1,0,0),1.47)
            targets=[('L',Vector((-.13,1.12,-.46)),orientation,Vector((-.31,1.13,-.33))),
                     ('R',Vector((.14,1.12,-.46)),orientation,Vector((.31,1.13,-.33)))]
        elif name=='HAND_OVER':
            release=ease((t-.19)/.30)*(1-ease((t-.55)/.24))
            orientation=tilt((1,0,0),1.38)
            root.y=max(-.07,min(-.025,root.y-.023))
            grounded_legs(root,q,(('L',Vector((-.12,FOOT,.055))),('R',Vector((.13,FOOT,-.10)))))
            targets=[('R',Vector((.15-.04*release,1.05+.085*release,-.27-.245*release)),
                      orientation,pole_r)]
        else:
            root.y=max(-.075,min(.01,root.y))
            q['TORSO']=tilt((1,0,0),-.19)@tilt((0,1,0),.14*wave)
            tip=Vector((.07+.30*wave,.012,-.43+.05*math.cos(math.tau*t)))
            axis=(Vector((.08,1.22,-.16))-tip).normalized()
            orientation=DOWN.rotation_difference(-axis)
            targets=[('L',tip+axis*1.18,orientation,pole_l),
                     ('R',tip+axis*.93,orientation,pole_r)]
        for side, point, orientation, pole in targets:
            solved=hand_to(root,q,side,point,orientation,pole)
            error=max(error,(solved-point).length)
        row=pack(root,q)
        if rows:
            row=list(row)
            for j in range(3,len(row),4):
                if sum(a*b for a,b in zip(row[j:j+4],rows[-1][j:j+4]))<0:
                    row[j:j+4]=[-v for v in row[j:j+4]]
        rows.append(row)
    print(f'{name}: {count} frames at {fps:g} Hz, maximum grip error {error*1000:.1f} mm',flush=True)
    return CLIP[name],fps,1,walk[3] if name=='CARRY' else 0,rows


def build(original,output):
    baseline=load(original.read_bytes())
    walk=next(row for row in baseline if row[0]==CLIP['WALK'])
    new=[contact_take(take[0],clip(*take),walk) for take in TAKES]
    ids={row[0] for row in new}
    payload=data_file([row for row in baseline if row[0] not in ids]+new)
    verified=load(payload)
    require({row[0] for row in verified}>=ids,'Missing activity clips')
    output.write_bytes(payload)
    print(f'{len(verified)} takes, {len(payload):,} bytes',flush=True)


if __name__=='__main__':
    action,*args=sys.argv[sys.argv.index('--')+1:]
    if action=='stage':
        stage(TAKES)
    else:
        build(*map(Path,args))
