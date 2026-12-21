"""Rocketbox retarget and texture import, using registered FBX and image files."""
from collections import defaultdict
import math
from pathlib import Path
import random
import shutil

import bpy
from mathutils import Quaternion, Vector
from mathutils.kdtree import KDTree
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from convert import BASE, BONE, CONTRACT, ERA, convert, registered
from pack import Pack, publish, require
from rest import BX, HX, FOOT, KNEE, HIP, PELVIS, TORSO, NECK, SHOULDER, ELBOW, WRIST

AVATARS = [('Male_Adult_04','m006','kade'), ('Female_Adult_07','f007','mira')]
CROWD = [
    ('Female_Adult_04','f004','ada'), ('Female_Adult_08','f008','bea'),
    ('Female_Adult_09','f009','cleo'), ('Female_Adult_11','f011','dara'), ('Female_Adult_14','f017','edy'),
    ('Male_Adult_02','m003','finn'), ('Male_Adult_03','m004','gus'), ('Male_Adult_05','m009','hugo'),
    ('Male_Adult_10','m024','ivo'), ('Male_Adult_12','m007','jon'), ('Female_Adult_13','f019','eve'),
]
SOURCE = Path('sources/rocketbox')
DOWN = Vector((0,-1,0))
SHARED = {
    'Pelvis':'PELVIS','Spine':'TORSO','Spine1':'TORSO','Spine2':'TORSO','Head':'HEAD',
    'UpperArm':'UARM','Forearm':'LARM','Hand':'HAND','Thigh':'ULEG','Calf':'LLEG','Foot':'FOOT',
}


def from_source(p):
    return Vector((-p.x,p.z,p.y))


def target_points():
    result={'PELVIS':Vector((0,PELVIS,0)),
            'TORSO':Vector((0,TORSO,0)),
            'HEAD':Vector((0,NECK,0))}
    for side,sgn in [('L',-1),('R',1)]:
        for prefix,x,y in [('UARM',BX,SHOULDER),('LARM',BX,ELBOW),('HAND',BX,WRIST),
                           ('ULEG',HX,HIP),('LLEG',HX,KNEE),('FOOT',HX,FOOT)]:
            result[f'{prefix}_{side}']=Vector((sgn*x,y,0))
    return result


def collapse(bone):
    label=bone.name.removeprefix('Bip01 ')
    if label=='Neck':
        return {'TORSO':.48,'HEAD':.52}
    if label in ('Pelvis','Spine','Spine1','Spine2','Head'):
        return {SHARED[label]:1}
    if label.startswith(('L ','R ')):
        side,part=label.split(' ',1)
        if part=='Clavicle':
            return {'TORSO':.66,'UARM_'+side:.34}
        if part.startswith('Finger'):
            return {'HAND_'+side:1}
        if part.startswith('Toe'):
            return {'FOOT_'+side:1}
        if part in SHARED:
            return {SHARED[part]+'_'+side:1}
    if bone.parent:
        return collapse(bone.parent)
    return {'PELVIS':1}


def retarget(source_obj, rig):
    old_bones=rig.data.bones
    src={b.name.removeprefix('Bip01 '):from_source(rig.matrix_world@b.head_local) for b in old_bones}
    dst=target_points()
    tr={}
    for k,label in [('PELVIS','Pelvis'),('TORSO','Spine'),('HEAD','Neck')]:
        tr[k]=(src[label],dst[k],Quaternion(),DOWN,1.)
    source_points=[from_source(source_obj.matrix_world@v.co) for v in source_obj.data.vertices]
    crown=max(p.y for p in source_points)
    tr['HEAD']=(src['Neck'],dst['HEAD'],Quaternion(),DOWN,(1.775-NECK)/(crown-src['Neck'].y))
    torso_ratio=(NECK-TORSO)/(src['Neck'].y-src['Spine'].y)
    tr['TORSO']=(src['Spine'],dst['TORSO'],Quaternion(),DOWN,torso_ratio)
    for side in ('L','R'):
        for first,last in [('UpperArm','Forearm'),('Forearm','Hand'),('Hand','Finger2'),
                           ('Thigh','Calf'),('Calf','Foot'),('Foot','Toe0')]:
            orig=src[f'{side} {first}']
            vec=src[f'{side} {last}']-orig
            target=dst[SHARED[first]+'_'+side]
            if first=='Foot':
                rot=Quaternion()
                stretch=1.0
            elif first=='Hand':
                # Follow the forearm rotation, then ease the hand from the original splayed wrist.
                previous=tr['LARM_'+side][2]
                relaxed=Vector((0,-1,-.10))
                rot=(previous@vec).rotation_difference(relaxed) @ previous
                stretch=.98
            else:
                rot=vec.rotation_difference(DOWN)
                end=dst[SHARED[last]+'_'+side]
                stretch=(end-target).length/vec.length
            tr[SHARED[first]+'_'+side]=(orig,target,rot,vec.normalized(),stretch)
    groups={g.index:collapse(old_bones[g.name]) for g in source_obj.vertex_groups if old_bones.get(g.name)}
    mesh=source_obj.data.copy()
    obj=bpy.data.objects.new(source_obj.name+' KADE',mesh)
    bpy.context.collection.objects.link(obj)
    target_groups={name:obj.vertex_groups.new(name=name) for name in dst}
    sway=obj.vertex_groups.new(name='KADE_SWAY')
    hair_vertices={idx for poly in mesh.polygons
                   if mesh.materials[poly.material_index].name.endswith('_opacity') for idx in poly.vertices}
    bindings=[]
    bound=KDTree(len(source_points))
    for i,point in enumerate(source_points):
        weights=defaultdict(float)
        for g in source_obj.data.vertices[i].groups:
            if g.weight>0:
                for name,mix in groups.get(g.group,{}).items():
                    weights[name]+=mix*g.weight
        if weights:
            bound.insert(point,i)
        bindings.append(weights)
    bound.balance()
    repaired=0
    for i,point in enumerate(source_points):
        weights=bindings[i]
        if not weights:
            _,closest,distance=bound.find(point)
            require(closest is not None and distance<.06, f'isolated unskinned source vertex {i}')
            weights=bindings[closest]
            repaired+=1
        warped=Vector()
        total=sum(weights.values())
        for name,value in weights.items():
            weight=value/total
            start,finish,rot,axis,stretch=tr[name]
            offset=point-start
            move=finish+rot@(offset+axis*offset.dot(axis)*(stretch-1))
            warped+=move*weight
            target_groups[name].add([i],weight,'REPLACE')
        mesh.vertices[i].co=(warped.x,-warped.z,warped.y)
        if i in hair_vertices:
            radius=math.hypot(warped.x,warped.z-.016)
            value=max(0,min(1,(radius-.055)/.076))*.7
        elif .84<warped.y<1.035 and weights['PELVIS']+weights['TORSO']>.72 and abs(warped.x)>.075:
            value=max(0,min(1,(1.035-warped.y)/.15))*.32
        else:
            value=0
        if value>0:
            sway.add([i],value,'REPLACE')
    mesh.update()
    if repaired:
        print(f'{source_obj.name}: transferred nearby weights to {repaired} unweighted vertices',flush=True)
    return obj


def source_map(directory,prefix,label,channel):
    path=directory/f'{prefix}_{label}_{channel}.tga'
    registered(str(path))
    with Image.open(path) as image:
        require(all(256 <= side <= 4096 for side in image.size), str(path))
        return image.convert('RGBA' if channel=='color' else 'RGB')


def tile(directory,prefix,label,shape,is_hero):
    source=source_map(directory,prefix,label,'color')
    a=source.resize(shape,Image.Resampling.LANCZOS)
    width,height=shape
    rng=random.Random(141 if is_hero else 634)
    noise=Image.frombytes('L',shape,rng.randbytes(width*height))
    grain=Image.blend(noise,Image.new('L',shape,128),.79)
    cloth=label=='body'
    cutout=label=='opacity'
    if cutout:
        n=Image.new('RGB', shape,(128,128,255))
    else:
        n=source_map(directory,prefix,label,'normal').resize(shape,Image.Resampling.LANCZOS)
    nx,ny,_=n.split()
    nx=Image.blend(nx,grain,.075 if cloth else .025)
    # Atlas UVs point down the stored image, so tangent Y has the opposite sign.
    ny=ImageOps.invert(Image.blend(ny,grain,.075 if cloth else .025))
    roughness=grain.point(lambda n: max(0,min(255,round((n-128)*1.1+(171 if cloth else 134 if cutout else 147)))))
    if cloth and is_hero:
        # The supplied shirt carries a brightly printed motif. Recolour only
        # saturated cyan and magenta into the same unprinted faded jersey.
        cleaned=[]
        for r,g,b,alpha in a.getdata():
            cyan=b>r*1.30 and g>r*1.27 and b>55
            pink=r>g*1.25 and b>g*1.22 and r>85
            if cyan or pink:
                l=.22*r+.63*g+.15*b
                cleaned.append((round(l*.56),round(l*.67),round(l*.57),alpha))
            else:
                cleaned.append((r,g,b,alpha))
        a.putdata(cleaned)
        mottling=noise.resize((max(2,width//31),max(2,height//31)),Image.Resampling.BOX).resize(shape,Image.Resampling.BICUBIC)
        low=mottling.filter(ImageFilter.GaussianBlur(3)).point(lambda value: max(0,min(255,(value-116)*10)))
        wear=Image.new('RGBA',shape,(96,86,70,255))
        a=Image.composite(wear,a,low.point(lambda n: round(n*.115)))
    if cutout and is_hero:
        r,g,b,alpha=a.split()
        a=Image.merge('RGBA',(r.point(lambda n: round(n*.61)),g.point(lambda n: round(n*.66)),
                              b.point(lambda n: round(n*.71)),alpha))
    return a,Image.merge('RGBA',(nx,ny,roughness,Image.new('L',shape,0)))



def extra_strands(obj, atlas_a, atlas_b, seed, box=(904,791,116,174)):
    """Short tapered wisps anchored to source hair-card vertices."""
    hair=next((m for m in obj.data.materials if m.name.endswith('_opacity')),None)
    if hair is None:
        return None
    ink=Image.new('RGBA',(116,174),(34,25,21,0))
    draw=ImageDraw.Draw(ink)
    rng=random.Random(seed)
    for i in range(44):
        x=16+rng.random()*84
        end=x+(rng.random()-.5)*27
        opa=100+int(rng.random()*150)
        points=[(x,172),(x+4,139),(x+8,98),(end+4,45),(end,9+rng.randint(0,27))]
        draw.line(points,fill=(46+i%7,32+i%6,25+i%4,opa),width=1+i%2)
    ink=ink.filter(ImageFilter.GaussianBlur(.33))
    sx,sy,sw,sh=box
    ink=ink.resize((sw,sh),Image.Resampling.LANCZOS)
    atlas_a.paste(ink,(sx,sy))
    atlas_b.paste(Image.new('RGBA',ink.size,(128,128,153,0)),(sx,sy))
    indices={idx for poly in obj.data.polygons if obj.data.materials[poly.material_index]==hair
             for idx in poly.vertices}
    candidates=[]
    for idx in sorted(indices):
        p=obj.data.vertices[idx].co.copy()
        radius=math.hypot(p.x,p.y+.01)
        if p.z>1.606 and radius>.071:
            candidates.append(p)
    if not candidates:
        return None
    rng.shuffle(candidates)
    points,faces,coords=[],[],[]
    selected=[]
    for p in candidates:
        if len(selected)>=(28 if sw>100 else 19):
            break
        if any((p-q).length<.017 for q in selected):
            continue
        selected.append(p)
        radial=Vector((p.x,p.y+.009,.33*(p.z-1.555))).normalized()
        tangent=Vector((-radial.y,radial.x,0)).normalized()
        size=.011+rng.random()*.017
        width=.0034+rng.random()*.004
        root=p-radial*.0035
        k=len(points)
        angle=rng.uniform(-.7,.7)
        tip=radial*.6+Vector((0,0,1))*.4+tangent*angle
        for j in range(4):
            t=j/3
            centre=root+(tip*size)*t+Vector((0,0,-.0045))*t*t
            for side in (-1,1):
                points.append(centre+tangent*side*width*(1-.55*t))
                coords.append(((sx+1 if side<0 else sx+sw-2)/1024,(sy+sh-2-(sh-4)*t)/1024))
        faces.extend((k+j*2,k+j*2+1,k+j*2+3,k+j*2+2) for j in range(3))
    data=bpy.data.meshes.new('Additional silhouette wisps')
    data.from_pydata(points,[],faces)
    data.materials.append(hair)
    uv=data.uv_layers.new()
    for loop in data.loops:
        uv.data[loop.index].uv=coords[loop.vertex_index]
    for poly in data.polygons:
        poly.use_smooth=True
    wisps=bpy.data.objects.new(data.name,data)
    bpy.context.collection.objects.link(wisps)
    head=wisps.vertex_groups.new(name='HEAD')
    head.add(list(range(len(points))),1,'REPLACE')
    sway=wisps.vertex_groups.new(name='KADE_SWAY')
    for i in range(len(points)):
        value=.95*(i%8//2)/3
        if value:
            sway.add([i],value,'REPLACE')
    return wisps


def avatar(index, source_name, prefix, short):
    path=SOURCE/source_name/'Export'/(source_name+'.fbx')
    textures=path.parent.parent/'Textures'
    registered(str(path))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path.resolve()),use_image_search=False,use_anim=False)
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    source=max((o for o in bpy.context.scene.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
    print(f'{source_name}: {len(source.data.vertices)} source vertices, {len(source.data.polygons)} source faces')
    obj=retarget(source,rig)
    pack=Pack()
    offset=BASE+32+index*4
    hero=index<2
    atlas_a=Image.new('RGBA',(1024,1024),(28,25,23,0))
    atlas_b=Image.new('RGBA',(1024,1024),(128,128,166,0))
    regions=({'body':(2,2,1020,762),'opacity':(2,770,893,250),'head':(0,0,1024,1024)}
             if hero else {'body':(2,2,508,1020),'head':(514,2,508,508),'opacity':(514,514,508,508)})
    coordinates={}
    for j,label in enumerate(('body','head','opacity')):
        matched=[m for m in obj.data.materials if m.name.rsplit('_',1)[-1] == label]
        if label=='opacity' and not matched:
            continue
        require(len(matched)==1,f'{label} for {source_name}')
        x,y,w,h=regions[label]
        a,b=tile(textures,prefix,label,(w,h),index==0)
        dedicated=hero and label=='head'
        if dedicated:
            pack.surface(offset+1,short+' head',1,a,b)
        else:
            atlas_a.paste(a,(x,y))
            atlas_b.paste(b,(x,y))
        kind={'body':'cloth','head':'skin','opacity':'hair'}[label]
        mid=offset+j
        pack.material(mid,offset+int(dedicated),kind=kind)
        coordinates[label]=(x,y,w,h)
        matched[0]['kpk_id']=mid
    uv=obj.data.uv_layers.active
    for polygon in obj.data.polygons:
        label=obj.data.materials[polygon.material_index].name.rsplit('_',1)[-1]
        x,y,w,h=coordinates[label]
        for li in polygon.loop_indices:
            u,v=uv.data[li].uv
            uv.data[li].uv=(x+max(0,min(1,u))*w)/1024,(y+(1-max(0,min(1,v)))*h)/1024
    wisps=extra_strands(obj,atlas_a,atlas_b,609+index) if hero else None
    pack.surface(offset,short+' apparel and hair',1,atlas_a,atlas_b)
    bpy.context.view_layer.update()
    convert(pack,'character/'+short,CONTRACT['MESH_ASSET_BASE']+64+index,([[obj,wisps],[obj]] if wisps else [[obj]]),ERA['PRESENT'],origin=(0,0,0))
    return pack


def build(out, crowd=False):
    assets=CROWD if crowd else AVATARS
    start=2 if crowd else 0
    packs=[avatar(i,*details) for i,details in enumerate(assets,start)]
    publish(packs,out,'rocketbox-crowd' if crowd else 'rocketbox-people',CONTRACT,
            replace=() if crowd else ('characters-2026','props-2026','converter'))
    shutil.copyfile(Path(__file__).with_name('ROCKETBOX-LICENSE.md'),out/'ROCKETBOX-LICENSE.md')
