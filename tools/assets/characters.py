"""Garments and hair made in-house over the registered MakeHuman anatomy."""
from collections import defaultdict
import hashlib
import math
from pathlib import Path
import random
from urllib.request import urlopen

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from convert import BONE, BASE, CONTRACT, ERA, Palette, convert, game, registered
from pack import Pack, publish, require
from shapes import box, clear, ellipsoid, mesh, section, tube, between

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
SOURCE = 'sources/makehuman/base.obj'
SOURCE_URL = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/3dobjs/base.obj'
SOURCE_SHA = '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c'

# Coordinates are tied to the Dims(1.75, 1.0) rest pose. Values describing clothes
# and anatomy compensate for the sim's intentionally simple straight limb frames.
def source():
    registered(SOURCE)
    path = Path(SOURCE)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(SOURCE_URL, timeout=30) as response:
            path.write_bytes(response.read(8_000_000))
    raw = path.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == SOURCE_SHA, 'MakeHuman source hash changed')
    vertices, faces = [], defaultdict(list)
    for line in raw.decode().splitlines():
        tokens = line.split()
        if not tokens:
            continue
        if tokens[0] == 'v':
            vertices.append(tuple(map(float,tokens[1:])))
        elif tokens[0] == 'g':
            label = tokens[1]
        elif tokens[0] == 'f':
            faces[label].append(tuple(int(t.split('/')[0])-1 for t in tokens[1:]))
    return vertices, faces


def softstep(y, pivot, reach):
    t = max(0,min(1,(y-pivot+reach)/(2*reach)))
    return t*t*(3-2*t)


def join_weights(a, b, t):
    return {a:t,b:1-t}


def rig(obj, strategy):
    groups = {}
    for vertex in obj.data.vertices:
        point = game(obj.matrix_world @ vertex.co)
        for bone, weight in strategy(*point).items():
            require(bone in BONE, bone)
            if weight > 0:
                if bone not in groups:
                    groups[bone] = obj.vertex_groups.new(name=bone)
                groups[bone].add([vertex.index], weight, 'REPLACE')
    return obj


def bind(obj, bone):
    group = obj.vertex_groups.new(name=bone)
    group.add(list(range(len(obj.data.vertices))), 1, 'REPLACE')
    return obj


def arm(y, side):
    u, l = 'UARM_'+side, 'LARM_'+side
    if y > ELBOW+.075:
        return join_weights('TORSO',u,softstep(y,SHOULDER+.018,.075)*.72)
    if y < WRIST+.035:
        return join_weights(l,'HAND_'+side,softstep(y,WRIST-.015,.035))
    return join_weights(u,l,softstep(y,ELBOW,.075))


def leg(y, side):
    if y > KNEE+.12:
        return join_weights('PELVIS','ULEG_'+side,softstep(y,HIP+.025,.095))
    if y < FOOT+.055:
        return join_weights('LLEG_'+side,'FOOT_'+side,softstep(y,FOOT,.05))
    return join_weights('ULEG_'+side,'LLEG_'+side,softstep(y,KNEE,.085))


def chest(x,y,z):
    return join_weights('TORSO','PELVIS',softstep(y,TORSO+.05,.16))


def loft(rows, mat, folds, sides=32):
    def point(row,t):
        y,x,z,rx,rz,shape = row
        wave = 1 + folds*(.45*math.sin(t*5+y*63)+.31*math.cos(t*9-y*94)+.25*math.sin(t*3+y*39))
        exponent = lambda q: math.copysign(abs(q)**shape,q)
        return (x+rx*wave*exponent(math.sin(t)),y,z+rz*wave*exponent(math.cos(t)))
    return section(rows,point,mat,sides)


def makeup(name, skin, shade, lip, anatomy, width, age, head_shape):
    vertices, groups = anatomy

    def facial(pt):
        x,y,z=pt
        fac = max(0,min(1,(y-5.8)/2.7))
        jaw = 1+head_shape*(1-fac)*1.6
        return (x*.104*width*jaw, NECK+.026+(y-6.18)*.095,
                -(z-.57)*.105 + age*.007*math.exp(-((y-6.85)/.8)**2))
    selected = [face for face in groups['body'] if all(vertices[i][1] > 5.89 for i in face)]
    ids=sorted({i for face in selected for i in face})
    indices={i:j for j,i in enumerate(ids)}
    points=[facial(vertices[i]) for i in ids]
    uv=[(4*x+.5,3*(y-1.44)+.06) for x,y,z in points]
    face_geo=mesh(points, [tuple(indices[i] for i in f) for f in selected], skin, uv=uv)
    face_geo.data.materials.append(shade)
    face_geo.data.materials.append(lip)
    for polygon, face in zip(face_geo.data.polygons, selected):
        x,y,z=[sum(vertices[i][n] for i in face)/len(face) for n in range(3)]
        if z > 1.49 and abs(x)<.264 and 6.65<y<6.91:
            polygon.material_index=2
        elif z > 1.35 and .17<abs(x)<.51 and 7.36<y<7.49:
            pass
    bind(face_geo,'HEAD')
    yield face_geo
    for is_left in (True,False):
        letter='l' if is_left else 'r'
        s=1 if is_left else -1
        eye_pt = (s*.308, 7.284, 1.245)
        eye = facial(eye_pt)
        yield eye
        tag='R' if is_left else 'L'
        hand_rows=[]
        for face in groups['body']:
            if all(s*vertices[i][0] > 3.90 and vertices[i][1] < 3.05 for i in face):
                hand_rows.append(face)
        ids=sorted({i for face in hand_rows for i in face})
        indices={i:j for j,i in enumerate(ids)}
        joint_ids={i for f in groups['joint-'+letter+'-hand'] for i in f}
        wrist=Vector([sum(vertices[i][n] for i in joint_ids)/len(joint_ids) for n in range(3)])
        def hand_point(i):
            x,y,z=Vector(vertices[i])-wrist
            return (s*BX + x*.038 + s*y*.042, WRIST+(y*.67-s*x*.79)*.105, -.004-(z-.035)*.080)
        palm=mesh([hand_point(i) for i in ids], [tuple(indices[i] for i in f) for f in hand_rows], skin)
        bind(palm,'HAND_'+tag)


def hair(style, mat, fringe, width, seed, head):
    rng=random.Random(seed)
    from convert import blender
    anatomy=BVHTree.FromPolygons([v.co for v in head.data.vertices],[tuple(f.vertices) for f in head.data.polygons])
    centre=Vector((0,1.603,.017))
    def scalp(t,a, offset=0):
        # Slanted wind-cut hairline. Temple openings leave the ear and sideburn readable.
        front=max(0,-math.cos(a))
        edge=1.77-front*.77+.1*math.cos(a*3+.7)
        if style=='crop':
            edge-=.03
        if style=='bob':
            edge+=.21*(1-front)
        pitch=t*edge
        ridge=.0025*math.sin(a*15+t*7)
        direction=Vector((.76*math.sin(pitch)*math.sin(a),math.cos(pitch),math.sin(pitch)*math.cos(a))).normalized()
        origin=centre+direction*.25
        hit=anatomy.ray_cast(blender(origin),blender(-direction),.24)[0]
        if hit is None:
            return tuple(centre+direction*(.111+offset))
        return tuple(Vector(game(hit))+direction*(.0045+ridge*.25+offset))
    cap=section([j/14 for j in range(1,15)],scalp,mat,56,False)
    cap.data.flip_normals()
    bind(cap,'HEAD')
    for i in range(24 if style=='crop' else 39):
        a=i*math.tau/(24 if style=='crop' else 39)
        pts=[]
        for j in range(9):
            t=.16+j*.096
            pitch=a-.34*t -.15*t*t
            for side in (-1,1):
                p=scalp(t,pitch+side*(.017+.009*rng.random()),.0019+.0005*(i%4))
                pts.append(p)
        faces=[(j*2,j*2+1,j*2+3,j*2+2) for j in range(8)]
        bind(mesh(pts,faces,fringe if i%5==1 else mat),'HEAD')


def garments(m, width, coat_length, seed):
    top, under, seam, hardware, pants, boot, sole, label = m
    bottom = .86-coat_length
    rows=[]
    for i in range(18):
        t=i/17
        y=bottom+(1.488-bottom)*t
        rx=(.178+.027*math.exp(-((y-1.35)/.13)**2)-.104*softstep(y,1.477,.030))*width
        rz=.113-.049*softstep(y,1.477,.024)+.012*math.sin(t*math.pi)
        rows.append((y,0,.016,rx,rz,.81))
    obj=loft(rows,top,.058,44)
    rig(obj,chest)
    collar = loft([(1.434,0,.016,.082,.081,.84),(1.487,0,.02,.081,.074,.85),
                   (1.515,0,.025,.069,.066,.86)], under,.032)
    bind(collar,'TORSO')
    for s,tag in [(-1,'L'),(1,'R')]:
        rows=[]
        for i in range(22):
            t=i/21
            y=WRIST+.01+(SHOULDER+.041-WRIST-.01)*t
            r=.046+.017*t+.016*math.exp(-((t-.84)/.15)**2)-.051*softstep(t,.96,.055)
            rows.append((y,s*BX*(.96+.04*(1-t)-.26*softstep(t,.92,.085)),.003,r*width,r*1.09,.88))
        rig(loft(rows,top,.069),lambda x,y,z:arm(y,tag))
        rig(loft([(WRIST+.011,s*BX,.004,.048*width,.049,.86),
                  (WRIST+.060,s*BX,.004,.048*width,.052,.87)],under,.04,24),lambda x,y,z:arm(y,tag))
        # Welted hand pockets rise toward the zipper.
        y=1.035-coat_length*.53
        welt=box((s*.098,y,-.091),(.105,.015,.006),seam,.003)
        welt.rotation_euler.y=s*.32
        rig(welt,chest)
        for j in range(3):
            bind(tube((s*(BX+.012),WRIST+.023+j*.014,-.047),
                      (s*(BX+.012),WRIST+.023+j*.014,-.050),.0052,hardware,sides=7),'LARM_'+tag)
        rows=[]
        for j in range(20):
            t=j/19
            y=.10+(HIP+.118-.10)*t
            radius=.048+.041*t+.006*math.sin(t*2.4)
            rows.append((y,s*HX, -.013*math.sin(t*2), radius*width,radius*1.04,.87))
        rig(loft(rows,pants,.16,32),lambda x,y,z:leg(y,tag))
        bind(box((s*HX,.022,-.063),(.112,.044,.244),sole,.019),'FOOT_'+tag)
        boot_obj=loft([(.037,s*HX,-.070,.055,.118,.52),(.061,s*HX,-.070,.056,.115,.63),
                       (.086,s*HX,-.063,.053,.103,.64),(.111,s*HX,-.022,.053,.064,.75),
                       (.169,s*HX,.004,.052,.055,.79)],boot,.025,28)
        bind(boot_obj,'FOOT_'+tag)
        for j in range(5):
            y=.119-j*.006
            z=-.068-j*.013
            bind(tube((s*HX-.023,y,z),(s*HX+.024,y-.003,z-.004),.0031,seam,sides=8),'FOOT_'+tag)
    for j in range(12):
        a=bottom+.029+(1.435-bottom-.029)*j/12
        b=a+(1.435-bottom-.029)/12
        def front(y):
            t=(y-bottom)/(1.488-bottom)
            return .016-(.113-.049*softstep(y,1.477,.024)+.012*math.sin(t*math.pi))
        rig(tube((.004,a,front(a)-.002),(.004,b,front(b)-.002),.006,seam,sides=8),chest)
        rig(tube((.004,a,front(a)-.007),(.004,b,front(b)-.007),.0023,hardware,sides=7),chest)
    rig(box((-.105,1.31,-.111),(.036,.015,.002),label,.003),chest)
    rig(box((.009,1.405,-.105),(.010,.025,.005),hardware,.002),chest)


def person(name, palette, anatomy, spec, seed):
    clear()
    skin_rgb, top_rgb, under_rgb, pants_rgb, hair_rgb, width, length, age, jaw, style = spec
    rgb=lambda f: tuple(round(v*f) for v in skin_rgb)
    skin=palette.add(name+' skin',skin_rgb,.54,kind='skin')
    shadow=palette.add(name+' brow',rgb(.61),.69,kind='skin')
    lips=palette.add(name+' lips',(round(skin_rgb[0]*.82),round(skin_rgb[1]*.54),round(skin_rgb[2]*.58)),.53,kind='skin')
    eye_white=palette.add(name+' sclera',(178,162,144),.31)
    iris=palette.add(name+' iris',(62,44,33),.26)
    pupil=palette.add(name+' pupil',(16,14,13),.21)
    derived=makeup(name,skin,shadow,lips,anatomy,width,age,jaw)
    face=next(derived)
    neck=loft([(1.441,0,.014,.063*width,.064,.91),
               (1.486,0,.014,.057*width,.059,.93),
               (1.535,0,.016,.057*width,.062,.93)],skin,.012,30)
    rig(neck,lambda x,y,z:join_weights('HEAD','TORSO',softstep(y,NECK+.022,.05)))
    for x,y,z in derived:
        bind(ellipsoid((x,y,z),(.0142,.0137,.014),eye_white,16,10),'HEAD')
        side=1 if x>0 else -1
        brow=[]
        for i in range(7):
            t=i/6
            brow.append((x+side*(t-.43)*.027,y+.015+.005*math.sin(t*math.pi),z-.012+.014*t))
        for a,b in zip(brow,brow[1:]):
            bind(tube(a,b,.0018,shadow,sides=7),'HEAD')
        bind(ellipsoid((x-.0012,y+.0005,z-.013),(.0054,.0059,.0018),iris,16,10),'HEAD')
        bind(ellipsoid((x-.0013,y+.0005,z-.0144),(.0028,.0030,.0008),pupil,12,8),'HEAD')
    crop=palette.add(name+' hair',hair_rgb,.61,kind='hair')
    sheen=palette.add(name+' strands',tuple(round(v*1.17) for v in hair_rgb),.46,kind='hair')
    if style != 'shaved':
        hair(style,crop,sheen,width,seed,face)
    trim=palette.add(name+' coat',(top_rgb),.68,kind='cloth')
    lining=palette.add(name+' knit',under_rgb,.81,kind='cloth')
    seam=palette.add(name+' seam',tuple(round(v*.77) for v in top_rgb),.71,kind='cloth')
    zip_mat=palette.add(name+' hardware',(113,101,83),.47,.69)
    pants=palette.add(name+' trousers',pants_rgb,.84,kind='cloth')
    boots=palette.add(name+' boots',(59,42,32),.54,kind='opaque')
    sole=palette.add(name+' soles',(36,30,29),.82)
    label=palette.add(name+' old repair tape',(154,144,110),.76)
    garments((trim,lining,seam,zip_mat,pants,boots,sole,label),width,length,seed)
    bpy.context.view_layer.update()
    return list(bpy.context.scene.objects)


KADE=((163,113,83),(69,75,60),(66,53,44),(58,64,64),(57,42,33),1.0,.10,.52,.06,'swept')
EXTRAS=[
    ('marta',((192,137,105),(119,65,53),(80,59,57),(48,47,54),(80,71,65),1.04,.18,.92,-.03,'bob')),
    ('niles',((99,64,53),(84,88,90),(102,78,64),(72,65,61),(37,32,28),.94,.01,.46,.11,'crop')),
    ('jules',((158,106,78),(125,99,67),(76,69,54),(54,57,61),(45,36,32),.90,.06,.15,-.10,'swept')),
    ('omar',((126,80,62),(58,68,60),(69,46,42),(74,76,65),(50,41,37),1.12,.15,.78,.13,'shaved')),
    ('inez',((175,122,95),(100,63,71),(62,57,58),(51,57,61),(59,44,38),.94,.14,.36,-.11,'bob')),
    ('len',((205,148,112),(102,103,72),(71,67,56),(85,76,68),(103,95,83),1.08,.04,.97,.09,'crop')),
]


def build(out, hero=True):
    registered('tools/assets/characters.py')
    anatomy=source()
    first=BASE+32 if hero else BASE+192
    assets=[('kade',KADE),EXTRAS[0]] if hero else EXTRAS[1:]
    packs=[]
    for i in range(0,len(assets),2):
        pack=Pack()
        p=Palette(pack,first+i*16,'2026 clothing and anatomy')
        for j,(name,spec) in enumerate(assets[i:i+2],i):
            objects=person(name,p,anatomy,spec,j+49)
            convert(pack,'character/'+name,CONTRACT['MESH_ASSET_BASE']+(64+j if hero else 66+j),
                    [objects],ERA['PRESENT'],origin=(0,0,0))
        p.finish()
        packs.append(pack)
    publish(packs,out,'characters-2026' if hero else 'people-2026',CONTRACT)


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
