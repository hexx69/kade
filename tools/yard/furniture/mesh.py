"""Blender source reduction and a Y-up GLB writer for the shared material library."""
from array import array
from collections import defaultdict
from functools import lru_cache
import json
from math import cos, sin, tau
from pathlib import Path
import shutil
import struct
import subprocess

import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

SOURCE = Path('../sources/polyhaven')
NAMES = ('painted_metal', 'street_surface', 'glazing', 'lens_red', 'lens_amber', 'lens_green')
MAPS = {'painted_metal': ('rusty_painted_metal', 1.8), 'street_surface': ('plastered_wall_04', 2.4)}
LODS = ('near', 'mid', 'far')
LIMITS = {'small': (1500, 400, 80), 'medium': (5000, 1200, 200), 'large': (12000, 3000, 400)}


def library(out, wear_pass):
    manifest = {}
    (out / 'tex').mkdir(exist_ok=True)
    for name, (surface, repeat) in MAPS.items():
        entry = {'source': f'https://polyhaven.com/a/{surface}', 'license': 'CC0', 'size': [1024, 1024],
                 'metresPerRepeat': repeat}
        for channel in ('diff', 'nor_gl', 'arm'):
            filename = f'{surface}_{channel}_1k.jpg'
            original = SOURCE / surface / filename
            if name=='painted_metal' and channel=='diff' and wear_pass>=2:
                filename='weathered_steel_diff_1k.jpg'
                subprocess.run(['convert',str(original),'-colorspace','Gray','-level','0%,98%,1.2',
                                '-evaluate','Multiply','.43','-evaluate','Add','50%',
                                '-colorspace','sRGB','-quality','93',str(out/'tex'/filename)],check=True)
            else:
                shutil.copyfile(original,out/'tex'/filename)
            entry[channel] = f'tex/{filename}'
        manifest[name] = entry
    images, textures, materials = [], [], []
    for name in NAMES:
        pbr = {'roughnessFactor': .48 if name == 'painted_metal' else .73, 'metallicFactor': .25 if name == 'painted_metal' else 0}
        material = {'name': name, 'pbrMetallicRoughness': pbr}
        if name in manifest:
            entry = manifest[name]
            for key, slot in [('diff', 'baseColorTexture'), ('nor_gl', 'normalTexture'), ('arm', 'metallicRoughnessTexture')]:
                index = len(images)
                images.append({'uri': entry[key]})
                textures.append({'source': index, 'sampler': 0})
                binding = {'index': index}
                if key == 'nor_gl':
                    binding['scale'] = .36
                    material[slot] = binding
                else:
                    pbr[slot] = binding
            material['occlusionTexture'] = {'index': len(images)-1, 'strength': .32}
            pbr['roughnessFactor'] = 1
        elif name == 'glazing':
            material.update(alphaMode='BLEND', doubleSided=True)
            pbr.update(baseColorFactor=[.82,.92,.95,.26], roughnessFactor=.22)
            manifest[name] = {'baseColorFactor': pbr['baseColorFactor'], 'roughness': .22, 'alphaMode': 'BLEND'}
        else:
            tint = {'lens_red': [.95,.045,.025], 'lens_amber': [1,.47,.055], 'lens_green': [.055,.8,.27]}[name]
            pbr.update(baseColorFactor=[*tint,1], roughnessFactor=.29)
            material['emissiveFactor'] = [v*.024 for v in tint]
            manifest[name] = {'baseColorFactor': pbr['baseColorFactor'], 'roughness': .29, 'emissiveFactor': material['emissiveFactor']}
        materials.append(material)
    (out / 'materials.json').write_text(json.dumps(manifest, indent=2) + '\n')
    return dict(images=images, textures=textures, materials=materials, samplers=[dict(magFilter=9729,minFilter=9987)])


@lru_cache(maxsize=None)
def load_source(asset):
    path = SOURCE / asset / f'{asset}_1k.gltf'
    data = json.loads(path.read_text())
    for key in ('images', 'textures', 'samplers', 'extensionsUsed', 'extensionsRequired'):
        data.pop(key, None)
    data['materials'] = [{'name': m['name']} for m in data['materials']]
    for buffer in data['buffers']:
        buffer['uri'] = str((path.parent / buffer['uri']).resolve(strict=True))
    work = Path('imports') / f'{asset}.gltf'
    work.parent.mkdir(exist_ok=True)
    work.write_text(json.dumps(data))
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(work.resolve()))
    return {o.name: o for o in bpy.data.objects if o not in old and o.type == 'MESH'}


@lru_cache(maxsize=None)
def reduced(asset, include, budget):
    tokens = include.split('!')
    originals = [obj for key, obj in load_source(asset).items()
                 if tokens[0] in key and all(token not in key for token in tokens[1:])]
    assert originals, (asset, include)
    result = []
    for obj in originals:
        mesh = obj.data.copy()
        copy = bpy.data.objects.new('reduction', mesh)
        bpy.context.collection.objects.link(copy)
        mesh.calc_loop_triangles()
        quota = max(10,budget // len(originals))
        if asset=='fire_hydrant' and len(originals)==4:
            quota = int(budget*.72) if 'cap' not in obj.name else int(budget*.09)
        if len(mesh.loop_triangles) > quota:
            d = copy.modifiers.new('LOD', 'DECIMATE')
            d.ratio = quota / len(mesh.loop_triangles)
            bpy.context.view_layer.objects.active = copy
            bpy.ops.object.modifier_apply(modifier=d.name)
        mesh = copy.data
        mesh.calc_loop_triangles()
        coords = [obj.matrix_world @ v.co for v in mesh.vertices]
        normals = obj.matrix_world.to_3x3().inverted().transposed()
        def y_up(v):
            return (v.x, v.z, -v.y)
        for tri in mesh.loop_triangles:
            material = mesh.materials[tri.material_index].name
            result.append((tuple(y_up(coords[i]) for i in tri.vertices),
                           tuple(y_up((normals @ mesh.corner_normals[i].vector).normalized()) for i in tri.loops),
                           material))
        bpy.data.objects.remove(copy, do_unlink=True)
        bpy.data.meshes.remove(mesh)
    return result


class Geometry:
    def __init__(self, lod, wear_pass):
        self.lod = lod
        self.wear_pass = wear_pass
        self.vertices = defaultdict(dict)
        self.indices = defaultdict(list)

    def face(self, points, color, material=NAMES[0], node=None, ao=1, normals=None):
        points = [Vector(p) for p in points]
        normal = (points[1]-points[0]).cross(points[2]-points[0]).normalized()
        if normal.length_squared == 0:
            return
        dims = max(range(3), key=lambda i: abs(normal[i]))
        u, v = ((2,1),(0,2),(0,1))[dims]
        scale = MAPS.get(material, (None, 1))[1]
        key = (node, material)
        entries = self.vertices[key]
        ordered = []
        for i, p in enumerate(points):
            grain = noise.noise(p * 24 + Vector((1.7, 2.2, 9.4)))
            stains = noise.noise(p * 4 + Vector((11.3, 8.7, 3.1)))
            soil = max(0, 1-p.y*4) * (.08 + .10*stains) if self.wear_pass >= 2 else .04
            strength = 1 + .12*grain + .21*stains - soil
            floor_ao = .83 + .17*min(1, max(0, p.y)*8)
            if self.wear_pass >= 3:
                strength -= .14 * max(0, -float(normal.y)) + .09 * max(0, stains)
                floor_ao *= .93 + .07*normal.y if normal.y < 0 else 1
            if material.startswith('lens_') or material == 'glazing':
                strength, floor_ao = 1, 1
            rgba = [*map(lambda c: c*strength, color), ao*floor_ao]
            n = normals[i] if normals else normal
            row = (*[round(x,6) for x in (*p,*n,p[u]/scale,-p[v]/scale)],
                   *(round(255*max(0,min(1,c))) for c in rgba))
            ordered.append(entries.setdefault(row, len(entries)))
        for i in range(1,len(ordered)-1):
            self.indices[key].extend((ordered[0], ordered[i], ordered[i+1]))

    def box(self, at, size, color, material=NAMES[0], node=None, edge=0, ao=1):
        x,y,z = at
        a,b,c = [n*.5 for n in size]
        if edge and self.lod == 0:
            r = min(edge,a*.45,b*.45,c*.45)
            corners = [(-a+r,-c),(a-r,-c),(a,-c+r),(a,c-r),(a-r,c),(-a+r,c),(-a,c-r),(-a,-c+r)]
            strip = [[(x+u*(1-r/a if j in (0,3) else 1),y+h,z+w*(1-r/c if j in (0,3) else 1))
                      for u,w in corners] for j,h in enumerate((-b,-b+r,b-r,b))]
            self.rings(strip,color,material,node,ao)
            return
        points = [(x+i*a,y+j*b,z+k*c) for i,j,k in ((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
                                                    (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1))]
        for side in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(7,6,2,3),(0,4,7,3),(5,1,2,6)):
            self.face([points[i] for i in side],color,material,node,ao)

    def rings(self, rings, color, material, node=None, ao=1, caps=True, radial=None):
        if caps:
            self.face(rings[0],color,material,node,ao)
        for a,b in zip(rings,rings[1:]):
            for i in range(len(a)):
                j = (i+1) % len(a)
                smooth = [radial[j],radial[i],radial[i],radial[j]] if radial else None
                self.face([a[j],a[i],b[i],b[j]],color,material,node,ao,smooth)
        if caps:
            self.face(rings[-1][::-1],color,material,node,ao)

    def tube(self, start, end, profile, color, material=NAMES[0], node=None, sides=None):
        start,end = Vector(start),Vector(end)
        axis = (end-start).normalized()
        u = axis.cross(Vector((0,0,1)) if abs(axis.z)<.9 else Vector((0,1,0))).normalized()
        v = u.cross(axis)
        count = sides or (20,10,6)[self.lod]
        radial = [u*cos(tau*i/count) + v*sin(tau*i/count) for i in range(count)]
        rings = [[start.lerp(end,t) + direction*r for direction in radial] for t,r in profile]
        self.rings(rings,color,material,node,radial=radial)

    def bar(self, start,end,r,color,material=NAMES[0],sides=None,node=None):
        self.tube(start,end,[(0,r),(1,r)],color,material,node=node,sides=sides)

    def source(self, asset, include, at, size, color, budget, material=NAMES[0],
               angle=0, finish=None, flush=False):
        tris = reduced(asset,include,budget)
        def rotate(p):
            x,y,z = p
            return x*cos(angle)+z*sin(angle),y,-x*sin(angle)+z*cos(angle)
        bounds = list(zip(*(rotate(p) for tri,_,_ in tris for p in tri)))
        lo, hi = [min(axis) for axis in bounds], [max(axis) for axis in bounds]
        center = [(a+b)*.5 for a,b in zip(lo,hi)]
        k = [s/max(b-a,1e-5) for a,b,s in zip(lo,hi,size)]
        for tri, normals, original in tris:
            group, mat, tint = finish(original) if finish else (None,material,color)
            points = [[q+(v-c)*s for q,v,c,s in zip(at,rotate(p),center,k)] for p in tri]
            if flush:
                for p in points:
                    p[1] = min(0, p[1])
            fitted = [Vector([a/b for a,b in zip(rotate(n),k)]).normalized() for n in normals]
            self.face(points,tint,mat,group,normals=fitted)

    def bounds(self):
        rows = [row for table in self.vertices.values() for row in table]
        return [[min(r[i] for r in rows) for i in range(3)], [max(r[i] for r in rows) for i in range(3)]]


def occlusion(geo):
    """Bake short-range contact occlusion into each vertex alpha."""
    coords, triangles = [], []
    for key, table in geo.vertices.items():
        if key[1] not in MAPS:
            continue
        offset = len(coords)
        coords.extend(row[:3] for row in table)
        indices = geo.indices[key]
        triangles.extend(tuple(i+offset for i in indices[j:j+3]) for j in range(0,len(indices),3))
    tree = BVHTree.FromPolygons(coords,triangles,all_triangles=True)
    cache = {}

    def sample(row):
        if row[:6] not in cache:
            point, normal = Vector(row[:3]),Vector(row[3:6])
            tangent = normal.orthogonal().normalized()
            across = normal.cross(tangent)
            origin = point + normal * .003
            rays = [normal]
            rays.extend((normal*.58 + a*.81).normalized() for a in (tangent,-tangent,across,-across))
            weight=0
            for ray in rays:
                _,_,_,distance=tree.ray_cast(origin,ray,.23)
                if distance is not None and distance>.001:
                    weight += 1-distance/.23
            cache[row[:6]]=1-.27*weight/len(rays)
        return round(row[-1]*cache[row[:6]])
    return sample


def write(path, geometry, common):
    gltf = {**common, 'asset': {'version':'2.0', 'generator':'Kade Blender street furniture'},
            'scene':0, 'scenes':[{'nodes':[0,1,2]}], 'nodes':[{'name':name} for name in LODS],
            'meshes':[], 'bufferViews':[], 'accessors':[]}
    binary = bytearray()
    totals = {}
    draw_nodes = {}
    def accessor(values, component, dims, target, **extra):
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(array({5121:'B', 5125:'I', 5126:'f'}[component],values).tobytes())
        views, accessors = gltf['bufferViews'], gltf['accessors']
        views.append(dict(buffer=0,byteOffset=offset,byteLength=len(binary)-offset,target=target))
        accessors.append(dict(bufferView=len(views)-1,componentType=component,count=len(values)//dims,
                              type='SCALAR' if dims==1 else f'VEC{dims}', **extra))
        return len(accessors)-1
    for idx,(lod,geo) in enumerate(geometry.items()):
        groups = defaultdict(list)
        shade=occlusion(geo) if geo.wear_pass>=3 and lod=='near' else None
        totals[lod] = 0
        draw_nodes[lod] = {}
        for (group,material),table in geo.vertices.items():
            attrs = {}
            offset = 0
            for name,dims,component in [('POSITION',3,5126),('NORMAL',3,5126),('TEXCOORD_0',2,5126),('COLOR_0',4,5121)]:
                extra = {}
                if name == 'POSITION':
                    extra = {f.__name__: [f(row[i] for row in table) for i in range(dims)] for f in (min,max)}
                if name == 'COLOR_0':
                    extra['normalized'] = True
                if shade and name=='COLOR_0' and material in MAPS:
                    values=[v for row in table for v in (*row[-4:-1],shade(row))]
                else:
                    values=[v for row in table for v in row[offset:offset+dims]]
                attrs[name] = accessor(values,component,dims,34962,**extra)
                offset += dims
            indices = geo.indices[group,material]
            totals[lod] += len(indices)//3
            groups[group].append(dict(attributes=attrs,indices=accessor(indices,5125,1,34963),material=NAMES.index(material)))
        for name,primitives in groups.items():
            if name is None:
                node = gltf['nodes'][idx]
            else:
                index = len(gltf['nodes'])
                parent = idx
                leaf = name
                if '/' in name:
                    head, leaf = name.split('/')
                    children = gltf['nodes'][idx].setdefault('children',[])
                    parent = next((j for j in children if gltf['nodes'][j]['name']==head),None)
                    if parent is None:
                        parent=len(gltf['nodes'])
                        children.append(parent)
                        gltf['nodes'].append(dict(name=head))
                    index=len(gltf['nodes'])
                draw_nodes[lod][name] = index
                gltf['nodes'][parent].setdefault('children',[]).append(index)
                node = dict(name=leaf)
                gltf['nodes'].append(node)
            node['mesh'] = len(gltf['meshes'])
            gltf['meshes'].append(dict(primitives=primitives))
    gltf['buffers'] = [dict(byteLength=len(binary))]
    chunk = json.dumps(gltf,separators=(',',':')).encode()
    chunk += b' ' * (-len(chunk)%4)
    path.write_bytes(struct.pack('<4sII I4s',b'glTF',2,28+len(chunk)+len(binary),len(chunk),b'JSON')
                     + chunk + struct.pack('<I4s',len(binary),b'BIN\0') + binary)
    return totals,draw_nodes
