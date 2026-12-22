"""Rebuild the small street tree and assembled sedan from their packed source geometry."""
import math
from pathlib import Path
import struct
import sys

import bmesh
import bpy
import numpy as np
from PIL import Image

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack, shorten, unpack_mesh
from mips import decode_bc7
from pack import Pack, VERT, publish, require
from round2 import load
from round2_budgets import level_at

TREE = 'plant/tree-small-02/main'
SEDAN = 'vehicle/1970s-sedan'
TRIANGLE = struct.Struct('<3I')
TAN_HALF_FOV = math.tan(math.radians(25))
TILE = 120


def screen(mesh, distance):
    return math.dist(mesh['min'], mesh['max']) / (2*distance*TAN_HALF_FOV)


def groups(level):
    indices = np.frombuffer(level[3], dtype='<u4').reshape(-1, 3)
    return {p['material']: indices[p['firstIndex']//3:(p['firstIndex']+p['indexCount'])//3]
            for p in level[4]}


def split_clusters(centres, count):
    def split(indices, leaves):
        if leaves == 1:
            return [indices]
        points = centres[indices]
        axis = np.argmax(np.ptp(points, axis=0))
        order = indices[np.argsort(points[:,axis], kind='stable')]
        left = leaves//2
        cut = round(len(indices)*left/leaves)
        return split(order[:cut], left) + split(order[cut:], leaves-left)
    return split(np.arange(len(centres)), count)


def atlas_image(surface, blob, key):
    mip = surface[key][0]
    return decode_bc7(blob[mip['offset']:mip['offset']+mip['bytes']], surface['size'])


def twig_texture(faces, vertices, image):
    """Orthographically bake a twig's source leaf shapes into an RGBA swatch."""
    cloud = vertices[faces, :3]
    centre = cloud.reshape(-1,3).mean(axis=0)
    covariance = np.cov((cloud.reshape(-1,3)-centre).T)
    _, axes = np.linalg.eigh(covariance)
    points = (vertices[:,:3]-centre) @ axes[:,::-1]
    samples = points[faces].reshape(-1,3)
    low, high = samples.min(axis=0), samples.max(axis=0)
    xy = 2 + (points[:,:2]-low[:2])*(TILE-5)/np.maximum(.001, high[:2]-low[:2])
    output = np.zeros((TILE,TILE,4), dtype=np.uint8)
    for face in faces[np.argsort(points[faces,2].mean(axis=1))]:
        p, q, r = xy[face]
        u, v = q-p, r-p
        det = u[0]*v[1]-u[1]*v[0]
        if abs(det) < .001:
            continue
        x0,y0 = np.maximum(np.floor(xy[face].min(axis=0)).astype(int),0)
        x1,y1 = np.minimum(np.ceil(xy[face].max(axis=0)).astype(int)+1,TILE)
        x = np.arange(x0,x1)[None,:]+.5-p[0]
        y = np.arange(y0,y1)[:,None]+.5-p[1]
        b,c = (x*v[1]-y*v[0])/det, (y*u[0]-x*u[1])/det
        hits = (b >= 0) & (c >= 0) & (b+c <= 1)
        uv = vertices[face,11:13]
        texture = uv[0] + b[hits,None]*(uv[1]-uv[0]) + c[hits,None]*(uv[2]-uv[0])
        texel = np.clip((texture*image.shape[0]).astype(int),0,image.shape[0]-1)
        source = image[texel[:,1],texel[:,0],:]
        yy,xx = np.nonzero(hits)
        visible = source[:,3] >= 109
        output[y0+yy[visible],x0+xx[visible]] = source[visible]
    # Extend the edge colour into transparent pixels for filtered cutouts.
    opaque = output[:,:,3] >= 109
    if opaque.any():
        output[~opaque,:3] = np.median(output[opaque,:3],axis=0)
    return Image.fromarray(np.flip(output,axis=0)), float(opaque.mean())


def make_atlas(index, blob, vertices, foliage, centres):
    surface = index['surfaces'][0]
    colour, material = [atlas_image(surface,blob,key) for key in ('a','b')]
    source = np.asarray(colour)
    samples = split_clusters(centres, 128)
    sprites = []
    cutouts = [(0,0,512,512),(4,516,504,504),(516,516,504,504)]
    # Sample the whole crown and keep tiles with a useful balance of leaf and air.
    for group in samples:
        image, cover = twig_texture(foliage[group], vertices, source)
        if cover < .13:
            continue
        j = len(sprites)
        x,y = 516+(j%4)*126, 3+(j//4)*126
        colour.paste(image,(x,y))
        material.paste((128,128,224,0),(x,y,x+TILE,y+TILE))
        cutouts.append((x,y,TILE,TILE))
        sprites.append((x,y,cover))
        if len(sprites) == 16:
            break
    require(len(sprites) == 16, 'Could not build a varied source twig atlas')
    pack = Pack()
    pack.index['materials'] = index['materials']
    pack.surface(surface['id'], surface['name']+' with twig cards', surface['metres'],
                 colour, material, cutouts=cutouts, coverage_cutoff=.43)
    return pack, sprites


def retain_material(obj, material):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    slots = {i for i,m in enumerate(obj.data.materials) if m['kpk_id'] == material}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in slots], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    bpy.context.view_layer.update()


def prune_treetop(obj):
    # The 40 m crown covers the upper branches. Keep the visible bole and
    # its first forks so disconnected twigs do not exhaust the wood budget.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if min(v.co.z for v in f.verts) > 2.10],
                     context='FACES')
    remaining = {v for v in bm.verts if v.link_faces}
    while remaining:
        seed = remaining.pop()
        island = [seed]
        for vert in island:
            for edge in vert.link_edges:
                other = edge.other_vert(vert)
                if other in remaining:
                    remaining.remove(other)
                    island.append(other)
        if min(v.co.z for v in island) > .12:
            bmesh.ops.delete(bm, geom=island, context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    bpy.context.view_layer.update()


def drop_object(obj):
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(data)


def foliage_cards(base, vertices, foliage, centres, areas, material, sprites, count, crown_centre, density):
    screen_value, wood, _, wood_indices, parts = base
    baked = bytearray(wood)
    indices = bytearray(wood_indices)
    count_before = len(indices)//4
    for j, group in enumerate(split_clusters(centres,count)):
        rows = vertices[foliage[group]].reshape(-1,vertices.shape[1])
        centre = rows[:,:3].mean(axis=0)
        norm = centre-crown_centre
        norm[1] *= .75
        norm /= max(.001, np.linalg.norm(norm))
        # Two directions keep silhouette coverage as the camera circles a twig.
        phi = (j*.61803398875 % 1)*math.pi
        x,y,coverage = sprites[j % len(sprites)]
        for angle in (phi, phi+math.pi/2):
            right = np.array([math.cos(angle),0,math.sin(angle)])
            up = np.array([0,1,0])
            face_normal = np.cross(right,up)
            if np.dot(face_normal,norm) < 0:
                right = -right
                face_normal = -face_normal
            # The runtime flips normals on card backfaces. Align the
            # authored face with the crown before bending its normal.
            bent = .65*face_normal + .35*norm
            bent /= np.linalg.norm(bent)
            tangent = right - bent*np.dot(right,bent)
            tangent /= np.linalg.norm(tangent)
            px, py = ((rows[:,:3]-centre) @ np.array([right,up]).T).T
            dx,dy = max(.015,np.ptp(px)),max(.015,np.ptp(py))
            optical_area = areas[group].sum()*.40
            fit = density * min(1.18, max(.64, math.sqrt(optical_area/(dx*dy*coverage))))
            mid_x,mid_y = (px.min()+px.max())*.5,(py.min()+py.max())*.5
            vertex = len(baked)//VERT.size
            ao = round(np.mean(rows[:,-4]))
            for u,v in ((0,1),(1,1),(1,0),(0,0)):
                p = centre + right*(mid_x+(u-.5)*dx*fit) + up*(mid_y+(.5-v)*dy*fit)
                sway = round(np.percentile(rows[:,-1], 25 if v else 75))
                baked.extend(VERT.pack(*p, *np.rint(bent*127).astype(int), 0,
                                      *np.rint(tangent*127).astype(int), 127,
                                      (x+u*TILE)/1024,(y+v*TILE)/1024, ao,0,0,sway))
            indices.extend(TRIANGLE.pack(vertex,vertex+1,vertex+2))
            indices.extend(TRIANGLE.pack(vertex,vertex+2,vertex+3))
    return screen_value, baked, b'', indices, [
        *parts, dict(material=material,firstIndex=count_before,indexCount=len(indices)//4-count_before)]


def tree_levels(mesh, index, blob):
    old = [lod_stream(lod,blob) for lod in mesh['lods']]
    vertices = np.array(list(VERT.iter_unpack(old[0][1])))
    mid = next(m['id'] for m in index['materials'] if m['kind'] == 'masked')
    foliage = groups(old[0])[mid]
    points = vertices[foliage,:3]
    centres = points.mean(axis=1)
    areas = np.linalg.norm(np.cross(points[:,1]-points[:,0],points[:,2]-points[:,0]),axis=1)*.5
    pack,sprites = make_atlas(index,blob,vertices,foliage,centres)
    obj = unpack_mesh(mesh,blob)
    retain_material(obj,next(k for k in groups(old[0]) if k != mid))
    crown_centre = np.average(centres,weights=areas,axis=0)
    levels = []
    for total, branch, distance, density in ((14000,2800,0,.95),(6000,1250,8,.95),
                                               (1800,430,18,.92),(300,86,40,1.035)):
        if distance == 40:
            prune_treetop(obj)
        wood = level_at(obj,branch,min(.999,screen(mesh,distance)) if distance else 1,mesh["min"][1],False)
        wood_count = len(wood[3])//12
        print(f"Tree branches at {distance} m: {wood_count} triangles (asked for {branch})", flush=True)
        require(wood_count+4 < total, 'Tree branch geometry exceeds the level budget')
        levels.append(foliage_cards(wood,vertices,foliage,centres,areas,mid,sprites,
                                    (total-wood_count)//4,crown_centre,density))
    drop_object(obj)
    if CONTRACT['MAX_LODS'] >= 5:
        levels.append((screen(mesh,80), *old[-1][1:]))
    else:
        print('Four visual LOD slots available. Source crossed cards remain in the input tree pack.')
    return pack, levels


def sedan_levels(mesh, index, blob):
    old = [lod_stream(lod,blob) for lod in mesh['lods']]
    kinds = {m['id']: m['kind'] for m in index['materials']}
    materials = {}
    for mid in groups(old[0]):
        obj = unpack_mesh(mesh,blob)
        retain_material(obj,mid)
        materials[mid] = obj
    levels = [old[0]]
    for budgets,distance in (({'carpaint':1800,'opaque':6000,'glass':1200},7),
                             ({'carpaint':700,'opaque':1850,'glass':450},18)):
        threshold = screen(mesh,distance)
        vertices = bytearray()
        indices = bytearray()
        parts = []
        for mid,obj in materials.items():
            level = shorten(obj,budgets[kinds[mid]],threshold,mesh['min'][1])
            require(len(level[4]) == 1, 'Simplification lost a sedan material')
            parts.append(dict(material=mid,firstIndex=len(indices)//4,indexCount=len(level[3])//4))
            remapped = np.frombuffer(level[3],dtype='<u4') + len(vertices)//VERT.size
            indices.extend(remapped.astype('<u4',copy=False).tobytes())
            vertices.extend(level[1])
        levels.append((threshold,vertices,b'',indices,parts))
    for obj in materials.values():
        drop_object(obj)
    return [*levels, old[-1]]


def build(directory):
    packs, replacements = [], []
    for path, index, blob in load(directory):
        target = next((m for m in index['meshes'] if m['name'] in (TREE,SEDAN)),None)
        if target is None:
            continue
        if target['name'] == TREE:
            pack, updated = tree_levels(target,index,blob)
        else:
            pack, updated = raw_pack(index,blob), sedan_levels(target,index,blob)
        for mesh in index['meshes']:
            meta = {k:v for k,v in mesh.items() if k != 'lods'}
            levels = updated if mesh is target else [lod_stream(lod,blob) for lod in mesh['lods']]
            if mesh is target:
                points = np.array([row[:3] for level in levels for row in VERT.iter_unpack(level[1])])
                meta['min'] = np.minimum(mesh['min'],np.min(points,axis=0)).tolist()
                meta['max'] = np.maximum(mesh['max'],np.max(points,axis=0)).tolist()
            pack.mesh(meta,levels)
        packs.append(pack)
        replacements.append(path.name)
    require(len(packs) == 2, 'Expected both street models in the release')
    publish(packs,directory,'street-lods',CONTRACT,replace_files=replacements)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--')+1]))
