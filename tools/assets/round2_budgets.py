"""Trim over-budget geometry while keeping the full character close-ups."""
import math
from pathlib import Path
import sys

import bmesh
import bpy
from convert import CONTRACT, bake
from lod_pass import lod_stream, raw_pack, screens, shorten, triangles, unpack_mesh
from pack import VERT, publish
from shapes import mesh as shape
from planar_walls import recessed_windows, simplify
from round2 import load

TARGETS = {
    'character/accessory/watch':(400,125,12),
    'character/accessory/hat':(1200,360,60),
    'prop/diner-booth/main':(4000,1100,100),
    'prop/diner-counter/main':(4000,1200,150),
    'prop/diner-stool/main':(1320,390,116),
    'prop/diner-pendant/main':(2400,620,105),
    'street/fire-hydrant/main':(None,None,280),
    'street/fire-hydrant/main@dirty':(None,None,280),
    'street/modular-electricity-poles/main':(None,None,280),
    'street/modular-electricity-poles/connection-small-01':(None,None,280),
    'facade/exterior-aircon-unit/main':(None,None,280),
    'facade/exterior-aircon-unit/main@dirty':(None,None,280),
    'vehicle/covered-car/main':(None,None,280),
}


def remove_small_islands(obj, target):
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    remaining=set(bm.faces)
    shapes=[]
    while remaining:
        found=[]
        queue=[remaining.pop()]
        while queue:
            face=queue.pop()
            found.append(face)
            for vert in face.verts:
                for neighbour in vert.link_faces:
                    if neighbour in remaining:
                        remaining.remove(neighbour)
                        queue.append(neighbour)
        shapes.append((sum(f.calc_area() for f in found),min(f.index for f in found),found))
    if len(shapes)>1:
        # Leave ample topology for the decimator while discarding detached
        # screws, stitches and small shelf contents from the far silhouette.
        used=0
        remove=[]
        for _,_,faces in sorted(shapes,key=lambda item:(-item[0],item[1])):
            if used < target*3:
                used+=len(faces)
            else:
                remove.extend(faces)
        if remove:
            bmesh.ops.delete(bm,geom=remove,context='FACES')
            bm.to_mesh(obj.data)
    bm.free()
    bpy.context.view_layer.update()


def level_at(obj, target, screen, low, skin):
    result=shorten(obj,target,screen,low,skin)
    count=sum(p['indexCount'] for p in result[-1])//3
    if count<=target+2:
        return result
    data=obj.data.copy()
    edited=obj.copy()
    edited.data=data
    bpy.context.collection.objects.link(edited)
    remove_small_islands(edited,target)
    second=shorten(edited,max(8,int(target*.83)),screen,low,skin)
    if sum(p['indexCount'] for p in second[-1]) < sum(p['indexCount'] for p in result[-1]):
        result=second
    bpy.data.objects.remove(edited,do_unlink=True)
    bpy.data.meshes.remove(data)
    return result


def hat_silhouette(definition, blob, screen):
    lod=definition['lods'][0]
    _,raw,_,_,parts=lod_stream(lod,blob)
    if len(parts)!=1:
        return None
    source=list(VERT.iter_unpack(raw))
    low,high=definition['min'],definition['max']
    centre=[(a+b)*.5 for a,b in zip(low,high)]
    height=high[1]-low[1]
    points=[]
    uv=[]
    n=10
    for wanted in (.05,.35,.91):
        for i in range(n):
            angle=math.tau*i/n
            x,z=math.cos(angle),math.sin(angle)
            pool=[row for row in source if abs((row[1]-low[1])/height-wanted)<.11]
            sample=max(pool,key=lambda row:
                x*(row[0]-centre[0])+z*(row[2]-centre[2])-
                2.4*abs(z*(row[0]-centre[0])-x*(row[2]-centre[2])))
            points.append(sample[:3])
            uv.append(sample[11:13])
    faces=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for i in range(n) for j in range(2)]
    faces.append(tuple(reversed(range(2*n,3*n))))
    material=bpy.data.materials.new('Distant hat shell')
    material['kpk_id']=parts[0]['material']
    obj=shape(points,faces,material,uv=uv)
    bpy.context.view_layer.update()
    result,_=bake([obj],False,1,screen,1,(0,0,0),low[1])
    data=obj.data
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(data)
    return result


def target_levels(mesh, blob):
    name=mesh['name']
    lods=mesh['lods']
    old=[lod_stream(l,blob) for l in lods]
    skin=bool(old[0][2])
    if name in TARGETS:
        first,medium,far=TARGETS[name]
    elif skin and mesh.get('slot')=='hair':
        first,medium,far=None,max(30,triangles(lods[0])//3),min(85,max(12,triangles(lods[0])//8))
    elif skin:
        first,medium,far=None,None,300
    else:
        return None
    if triangles(lods[-1])<=far and first is None and medium is None:
        return None
    obj=unpack_mesh(mesh,blob)
    authored=screens(mesh)
    low=mesh['min'][1]
    levels=[]
    for j,item in enumerate(old):
        cap=first if j==0 else far if j==len(old)-1 else medium
        screen=(1 if j==0 else authored[min(j-1,2)]) if name.startswith('character/accessory/') else item[0]
        if cap and triangles(lods[j])>cap:
            proxy=hat_silhouette(mesh,blob,screen) if name=='character/accessory/hat' and j==len(old)-1 else None
            levels.append(proxy or level_at(obj,cap,screen,low,skin))
        else:
            levels.append((screen,*item[1:]))
    data=obj.data
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(data)
    return levels


def build(directory, hat_only=False):
    packs=[]
    remove=[]
    for path,index,blob in load(directory):
        if hat_only and not any(m['name']=='character/accessory/hat' for m in index['meshes']):
            continue
        result=raw_pack(index,blob)
        touched=False
        for m in index['meshes']:
            levels=target_levels(m,blob) if not hat_only or m['name']=='character/accessory/hat' else None
            if not levels and '/wall-' in m['name'] and 'apartments-facade/' in m['name'] and triangles(m['lods'][0])>12:
                levels=simplify(m,blob) or recessed_windows(m,blob)
            meta={k:v for k,v in m.items() if k!='lods'}
            if levels:
                touched=True
                meta['min'],meta['max']=meta['min'][:],meta['max'][:]
                for _,vertices,*_ in levels:
                    for v in VERT.iter_unpack(vertices):
                        for k in range(3):
                            meta['min'][k]=min(v[k],meta['min'][k])
                            meta['max'][k]=max(v[k],meta['max'][k])
            result.mesh(meta,levels or [lod_stream(l,blob) for l in m['lods']])
        if touched:
            packs.append(result)
            remove.append(path.name)
    stage='round2-hat' if hat_only else 'round2-final-budget'
    if packs:
        publish(packs,directory,stage,CONTRACT,replace_files=tuple(remove))


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    build(Path(args[0]),hat_only='hat-only' in args[1:])
