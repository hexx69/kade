"""Regenerate static detail levels from KPK LOD0 without recompressing textures."""
import math
import struct

import bmesh
import bpy
from convert import CONTRACT, bake, blender
from pack import Pack, SKIN, VERT, require


def triangles(level):
    return sum(p['indexCount'] for p in level['parts'])//3


def lod_stream(lod, blob, screen=None):
    vo, vc, io = lod['vertexOffset'], lod['vertexCount'], lod['indexOffset']
    so = lod.get('skinOffset')
    return (lod['screen'] if screen is None else screen,
            blob[vo:vo+vc*VERT.size],
            blob[so:so+vc*SKIN.size] if so is not None else b'',
            blob[io:io+triangles(lod)*12], lod['parts'])


def raw_pack(index, blob):
    result = Pack()
    result.index['materials'] = index['materials']
    for source in index['surfaces']:
        surface = dict(source)
        for field in ('a','b'):
            surface[field] = [dict(offset=result.add(blob[m['offset']:m['offset']+m['bytes']],256),
                                   bytes=m['bytes']) for m in source[field]]
        result.index['surfaces'].append(surface)
    return result


def unpack_mesh(definition, blob, material_override=None):
    level = definition['lods'][0]
    _, vertex_data, skin, indices, parts = lod_stream(level,blob)
    vertices = list(VERT.iter_unpack(vertex_data))
    mesh = bpy.data.meshes.new(definition['name'])
    faces = list(struct.iter_unpack('<3I',indices))
    mesh.from_pydata([blender(row[:3]) for row in vertices],[],faces)
    obj = bpy.data.objects.new(definition['name'],mesh)
    bpy.context.collection.objects.link(obj)
    uv = mesh.uv_layers.new(name='Packed UV')
    sway = obj.vertex_groups.new(name='KADE_SWAY')
    tint = obj.vertex_groups.new(name='KADE_TINT')
    if skin:
        groups={i:obj.vertex_groups.new(name=name) for name,i in CONTRACT['BONE'].items() if name!='COUNT'}
        for j,record in enumerate(SKIN.iter_unpack(skin)):
            for bone,weight in zip(record[:4],record[4:]):
                if weight:
                    groups[bone].add([j],weight/255,'REPLACE')
    for j,row in enumerate(vertices):
        if row[-1]:
            sway.add([j],row[-1]/255,'REPLACE')
        if row[-2]:
            tint.add([j],row[-2]/255,'REPLACE')
    for j,part in enumerate(parts):
        mid = part['material'] if material_override is None else material_override
        mat = bpy.data.materials.get(f'Packed {mid}') or bpy.data.materials.new(f'Packed {mid}')
        mat['kpk_id'] = mid
        mesh.materials.append(mat)
        first = part['firstIndex']//3
        for poly in mesh.polygons[first:first+part['indexCount']//3]:
            poly.use_smooth = True
            poly.material_index = j
            for loop in poly.loop_indices:
                uv.data[loop].uv = vertices[mesh.loops[loop].vertex_index][11:13]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00005)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    bpy.context.view_layer.update()
    return obj


def screens(definition):
    # Match the renderer's 50° vertical FOV and the sphere it uses for LOD.
    diameter = math.dist(definition['min'],definition['max'])
    return [min(.99, diameter/(2*distance*math.tan(math.radians(25))))
            for distance in (3,9,22)]


def shorten(obj, target, threshold, minimum, skin=False):
    modifier = obj.modifiers.new('Triangulate before collapse','TRIANGULATE')
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    count = len(obj.evaluated_get(graph).data.polygons)
    limit = obj.modifiers.new('Quadric collapse','DECIMATE')
    limit.ratio = min(1, target/max(1,count))
    limit.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    level, _ = bake([obj],skin,1,threshold,1,(0,0,0),minimum)
    obj.modifiers.remove(limit)
    obj.modifiers.remove(modifier)
    return level


def reduce_mesh(definition, blob):
    lods = definition['lods']
    name = definition['name']
    screen = screens(definition)
    level0 = lod_stream(lods[0], blob)
    size = triangles(lods[0])
    last = triangles(lods[-1])
    if size <= 300 or 'decal/' in name or definition['category']=='character':
        return [level0]+[lod_stream(lod,blob,screen[i]) for i,lod in enumerate(lods[1:])]
    obj = unpack_mesh(definition,blob)
    minimum = definition['min'][1]
    cap = 48 if '/wall-standard-' in name else 260
    # Spend a fourth hardware draw bucket only where the regular middle
    # geometry is still too heavy to be the final silhouette.
    four = name in {
        'plant/tree-small-02/main', 'street/street-lamp-01/main',
        'street/fire-hydrant/main',
    }
    ratios = [(max(1,round(size*.40)),screen[0])]
    if four:
        ratios.append((round(size*.12),screen[1]))
    ratios.append((min(cap,max(2,round(size*.12))),screen[2] if four else screen[1]))
    levels = [level0]+[shorten(obj,target,threshold,minimum) for target,threshold in ratios]
    data = obj.data
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(data)
    return levels


def build(directory):
    from round2 import load
    from pack import publish
    packs=[]
    replacements=[]
    for path,index,blob in load(directory):
        if not path.name.startswith('polyhaven-block-'):
            continue
        replacements.append('polyhaven-block')
        tree = any(m['name']=='plant/tree-small-02/main' for m in index['meshes'])
        result = raw_pack(index,blob) if not tree else Pack()
        if tree:
            result.index['materials'] = index['materials']
        for definition in index['meshes']:
            levels = reduce_mesh(definition,blob)
            meta = {k:v for k,v in definition.items() if k!='lods'}
            if tree:
                from tree_cards import bake_cards, half_uv
                card,_ = bake_cards(definition,index,blob,result)
                levels = [half_uv(level) for level in levels[:-1]] + [card]
            # The decimator can move a vertex past the original extent.
            # Expand the culling box only when it is actually necessary.
            meta['min'],meta['max'] = definition['min'][:], definition['max'][:]
            for _, vertices, *_ in levels[1:]:
                for row in VERT.iter_unpack(vertices):
                    for axis in range(3):
                        meta['min'][axis] = min(meta['min'][axis],row[axis])
                        meta['max'][axis] = max(meta['max'][axis],row[axis])
            result.mesh(meta,levels)
        packs.append(result)
        print(f'LOD pass processed {path.name}',flush=True)
    require(packs,'missing Poly Haven packs')
    publish(packs,directory,'block-lods',CONTRACT,replace=tuple(set(replacements)))
