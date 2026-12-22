"""Edit a captured crouch exit into two weight-bearing floor recoveries."""
import math

from mathutils import Quaternion, Vector

from convert import BONE, CONTRACT
from rest import FOOT, HIP, HX, KNEE, PELVIS


def pitch(degrees):
    return Quaternion((1,0,0),math.radians(degrees))


def pose(row):
    return Vector(row[:3]), [Quaternion((row[i+3],*row[i:i+3])) for i in range(3,len(row),4)]


def frame(root, joints):
    return (*root,*(value for q in joints for value in (q.x,q.y,q.z,q.w)))


def interpolate(a,b,amount):
    x,first=pose(a)
    y,second=pose(b)
    scaled=amount**2*(3-2*amount)
    return frame(x.lerp(y,scaled),[q.slerp(r,scaled) for q,r in zip(first,second)])


def key(root, angles, side, roll):
    rotation=Quaternion((0,0,1),math.radians(roll))
    joints=[pitch(0) for _ in range(BONE['COUNT'])]
    for name,degrees in angles.items():
        joints[BONE[name]]=(rotation@pitch(degrees)).normalized()
    # Offset the arms from the ribs so a bracing forearm can support the body.
    for name in ('UARM_L','LARM_L','HAND_L','UARM_R','LARM_R','HAND_R'):
        sign=-1 if name.endswith('_L') else 1
        spread=Quaternion((0,0,1),math.radians(sign*side))
        joints[BONE[name]]=(spread@joints[BONE[name]]).normalized()
    return frame(root,joints)


def floor_keys(front, crouch):
    if front:
        return [
            (0, key((0,-.787,0),dict(PELVIS=-85,TORSO=-87,HEAD=-49,
                 ULEG_L=-86,ULEG_R=-90,LLEG_L=-93,LLEG_R=-100,
                 UARM_L=-102,UARM_R=-95,LARM_L=-159,LARM_R=-154,HAND_L=-91,HAND_R=-88),11,0)),
            (8, key((-.018,-.718,.045),dict(PELVIS=-75,TORSO=-63,HEAD=-31,
                 ULEG_L=-81,ULEG_R=-83,LLEG_L=-89,LLEG_R=-83,
                 UARM_L=-12,UARM_R=-16,LARM_L=-47,LARM_R=-40,HAND_L=-82,HAND_R=-86),14,-3)),
            (19, key((-.034,-.502,.087),dict(PELVIS=-35,TORSO=-45,HEAD=-20,
                 ULEG_L=11,ULEG_R=32,LLEG_L=-62,LLEG_R=-77,
                 UARM_L=-10,UARM_R=-7,LARM_L=-22,LARM_R=-17,HAND_L=-55,HAND_R=-20),10,-3)),
            (30,crouch),
        ]
    return [
        (0, key((0,-.801,0),dict(PELVIS=87,TORSO=86,HEAD=74,
             ULEG_L=89,ULEG_R=89,LLEG_L=85,LLEG_R=83,FOOT_L=81,FOOT_R=74,
             UARM_L=85,UARM_R=92,LARM_L=73,LARM_R=91,HAND_L=67,HAND_R=83),13,0)),
        (10, key((.012,-.758,.10),dict(PELVIS=74,TORSO=65,HEAD=36,
             ULEG_L=102,ULEG_R=123,LLEG_L=39,LLEG_R=34,FOOT_L=24,FOOT_R=34,
             UARM_L=45,UARM_R=61,LARM_L=52,LARM_R=24,HAND_L=48,HAND_R=28),16,8)),
        (21, key((.034,-.671,.21),dict(PELVIS=13,TORSO=17,HEAD=4,
             ULEG_L=78,ULEG_R=87,LLEG_L=-41,LLEG_R=-53,
             UARM_L=29,UARM_R=-57,LARM_L=53,LARM_R=-30,HAND_L=48,HAND_R=-42),15,6)),
        (34,crouch),
    ]


def recovery(capture, front):
    _,fps,_,_,recorded=capture
    height=recorded[-1][1]
    recorded=[(row[0],row[1]-height,*row[2:]) for row in recorded]
    keys=floor_keys(front,recorded[0])
    output=[]
    for (start,a),(end,b) in zip(keys,keys[1:]):
        for i in range(start,end):
            output.append(interpolate(a,b,(i-start)/(end-start)))
    output.extend(recorded)
    return CONTRACT['CLIP']['GET_UP_FRONT' if front else 'GET_UP_BACK'],fps,0,0,output


def lean(idle):
    _,fps,_,_,frames=idle
    poses=[]
    for i,row in enumerate(frames):
        root,joints=pose(row)
        phase=math.tau*i/len(frames)
        root.x+=.045+.009*math.sin(phase)
        root.y-=.048
        root.z+=.079
        for name,angle in [('PELVIS',6),('TORSO',12),('HEAD',-7),
                           ('UARM_L',9),('LARM_L',-17),('UARM_R',12),('LARM_R',-13)]:
            slot=BONE[name]
            joints[slot]=(pitch(angle)@joints[slot]).normalized()
        for side,sign in (('L',-1),('R',1)):
            thigh,shin=(BONE[f'{bone}_{side}'] for bone in ('ULEG','LLEG'))
            old_root,old_joints=pose(row)
            attach=Vector((sign*HX,HIP-PELVIS,0))
            old_hip=old_root+Vector((0,PELVIS,0))+old_joints[BONE['PELVIS']]@attach
            hip=root+Vector((0,PELVIS,0))+joints[BONE['PELVIS']]@attach
            down=Vector((0,-1,0))
            first=old_joints[thigh]@down
            second=old_joints[shin]@down
            upper,lower=HIP-KNEE,KNEE-FOOT
            old_knee=old_hip+first*upper
            ankle=old_knee+second*lower
            route=ankle-hip
            length=min(upper+lower-.002,route.length)
            direction=route.normalized()
            along=(length**2+upper**2-lower**2)/(2*length)
            bend=Vector((0,0,-1))
            bend=(bend-direction*bend.dot(direction)).normalized()
            knee=hip+direction*along+bend*math.sqrt(max(0,upper**2-along**2))
            joints[thigh]=(first.rotation_difference((knee-hip).normalized())@old_joints[thigh]).normalized()
            joints[shin]=(second.rotation_difference((ankle-knee).normalized())@old_joints[shin]).normalized()
        poses.append(frame(root,joints))
    return CONTRACT['CLIP']['LEAN'],fps,1,0,poses
