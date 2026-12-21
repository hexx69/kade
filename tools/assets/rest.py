from convert import BONE
from mathutils import Vector

HEIGHT = 1.75
FOOT = HEIGHT*.045
KNEE = FOOT + HEIGHT*.245
HIP = KNEE + HEIGHT*.235
PELVIS = HIP + HEIGHT*.10*.3
TORSO = PELVIS + HEIGHT*.10*.45
NECK = TORSO + HEIGHT*.27
SHOULDER = NECK - HEIGHT*.05
BX = HEIGHT*(.245*.5 + .0285*.35)
HX = HEIGHT*.215*.27
ELBOW = SHOULDER - HEIGHT*.17
WRIST = ELBOW - HEIGHT*.15

def skeleton_pose(name):
    """Match the preview transform to the runtime part-centre skinning equation."""
    from mathutils import Quaternion
    # In a rigid pose the part-centre and pivot forms of the skin transform are equivalent.
    parents={'PELVIS':'PELVIS','TORSO':'PELVIS','HEAD':'TORSO'}
    pivots={'PELVIS':Vector((0,PELVIS,0)), 'TORSO':Vector((0,TORSO,0)), 'HEAD':Vector((0,NECK,0))}
    for s,tag in [(-1,'L'),(1,'R')]:
        for prefix,x,y,parent in [
            ('UARM',BX,SHOULDER,'TORSO'),('LARM',BX,ELBOW,'UARM_'+tag),('HAND',BX,WRIST,'LARM_'+tag),
            ('ULEG',HX,HIP,'PELVIS'),('LLEG',HX,KNEE,'ULEG_'+tag),('FOOT',HX,FOOT,'LLEG_'+tag)]:
            bone=prefix+'_'+tag
            pivots[bone]=Vector((s*x,y,0))
            parents[bone]=parent
    rotations = {
        'walk':{'TORSO':(1,.15),'HEAD':(1,-.10),'UARM_L':(0,.31),'LARM_L':(0,.24),
                'UARM_R':(0,-.26),'LARM_R':(0,.48),'ULEG_L':(0,-.37),'LLEG_L':(0,.18),
                'ULEG_R':(0,.28),'LLEG_R':(0,.53)},
        'sit':{'TORSO':(0,.16),'ULEG_L':(0,1.50),'ULEG_R':(0,1.50),'LLEG_L':(0,-1.52),
               'LLEG_R':(0,-1.52),'UARM_L':(0,.32),'UARM_R':(0,.32),'LARM_L':(0,.96),'LARM_R':(0,.96)},
        'reach':{'HEAD':(0,-.19),'UARM_L':(2,-2.53),'UARM_R':(2,2.52),'LARM_L':(0,.36),'LARM_R':(0,.25)},
        'fall':{'PELVIS':(2,.96),'TORSO':(0,-.34),'HEAD':(0,-.23),'UARM_L':(2,-1.08),'UARM_R':(0,1.27),
                'LARM_L':(0,-.31),'LARM_R':(0,.74),'ULEG_L':(0,.36),'ULEG_R':(0,-.54),'LLEG_R':(0,.95)},
    }[name]
    rot, loc = {}, {}
    adjust={'sit':-.43,'fall':-.27,'walk':-.01,'reach':0}[name]
    for key, index in sorted(BONE.items(),key=lambda kv:kv[1]):
        if key=='COUNT':
            continue
        axis,angle=rotations.get(key,(0,0))
        basis=Vector(tuple(float(i==axis) for i in range(3)))
        q=Quaternion(basis,angle)
        parent=parents[key]
        if key=='PELVIS':
            loc[key]=pivots[key]+Vector((0,adjust,0))
            rot[key]=q
        else:
            loc[key]=loc[parent]+rot[parent]@(pivots[key]-pivots[parent])
            rot[key]=rot[parent]@q
    by_id={i:k for k,i in BONE.items() if k!='COUNT'}

    def transform(p, skin):
        result=Vector((0,0,0))
        for index, weight in zip(skin[:4],skin[4:]):
            if weight:
                bone=by_id[index]
                result+=(loc[bone]+rot[bone]@(p-pivots[bone]))*(weight/255)
        return result
    return transform
