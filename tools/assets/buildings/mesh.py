"""Offline mesh assembly in Blender, with a small glTF writer for shared external maps."""
from array import array
from collections import defaultdict
from functools import lru_cache
import json
from math import cos, sin, sqrt, tau
from pathlib import Path
import shutil
import struct
import subprocess

import bpy

SOURCES = Path('../sources/polyhaven')
SURFACES = {
    'brick_red': ('red_brick_03', .975),
    'brick_cream': ('red_brick_03', .975),
    'stone': ('plastered_wall_04', 2.4),
    'roof': ('asphalt_02', 3.0),
    'metal_painted': ('rusty_painted_metal', 1.8),
}
MATERIALS = (*SURFACES, 'wood_painted', 'glass', 'room', 'interior', 'iron')
ATTRIBUTES = (('POSITION', 3, 5126), ('NORMAL', 3, 5126), ('TEXCOORD_0', 2, 5126),
              ('TEXCOORD_1', 2, 5126), ('COLOR_0', 4, 5121))


def maps(out):
    data = {'images': [], 'textures': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'materials': []}
    written = {}
    for name in MATERIALS:
        pbr = {'roughnessFactor': .8, 'metallicFactor': 0}
        mat = {'name': 'nyc_' + name, 'pbrMetallicRoughness': pbr}
        if name in SURFACES:
            asset, _ = SURFACES[name]
            (out / 'tex').mkdir(exist_ok=True)
            for channel, slot in [('diff', 'baseColorTexture'), ('nor_gl', 'normalTexture'), ('arm', 'metallicRoughnessTexture')]:
                original = SOURCES / asset / f'{asset}_{channel}_1k.jpg'
                cream = name == 'brick_cream' and channel == 'diff'
                uri = 'tex/red_brick_03_cream_diff_1k.jpg' if cream else f'tex/{original.name}'
                if uri not in written:
                    written[uri] = len(data['images'])
                    if cream:
                        subprocess.run(['convert',str(original),'-colorspace','Gray','-level',
                                        '13%,62%','-evaluate','Multiply','.47','-evaluate','Add','44%',
                                        '-colorspace','sRGB','-quality','90',str(out/uri)],check=True)
                    else:
                        shutil.copyfile(original,out/uri)
                    data['images'].append({'uri': uri})
                    data['textures'].append({'source': written[uri], 'sampler': 0})
                index = written[uri]
                target = mat if channel == 'nor_gl' else pbr
                target[slot] = {'index': index}
                if channel == 'nor_gl':
                    target[slot]['scale'] = .48
            if name == 'metal_painted':
                pbr['metallicFactor'] = .32
            pbr['roughnessFactor'] = 1
        if name == 'iron':
            pbr.update(roughnessFactor=.55, metallicFactor=.28)
        if name == 'glass':
            mat.update(alphaMode='BLEND', doubleSided=True)
            pbr.update(baseColorFactor=[.63, .76, .78, .23], roughnessFactor=.16)
        data['materials'].append(mat)
    return data


def norm(v):
    length = sqrt(sum(x*x for x in v))
    return tuple(x / length for x in v) if length else (0, 0, 1)


def cross(a, b, c):
    u = [q-p for p, q in zip(a, b)]
    v = [q-p for p, q in zip(a, c)]
    return norm((u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]))


@lru_cache(maxsize=None)
def source_asset(asset):
    previous = set(bpy.data.objects)
    original = SOURCES / asset / f'{asset}_1k.gltf'
    work = Path('models') / asset
    work.mkdir(parents=True, exist_ok=True)
    data = json.loads(original.read_text())
    # Geometry is re-skinned with the common palette. Never load the source's image atlases.
    for key in ('images', 'textures', 'samplers', 'extensionsUsed', 'extensionsRequired'):
        data.pop(key, None)
    data['materials'] = [{'name': m['name']} for m in data['materials']]
    for node in data['nodes']:
        if 'mesh' in node:
            node['name'] = f'{asset}:{node["name"]}'
    for entry in data['buffers']:
        local = work / entry['uri']
        if not local.exists():
            local.symlink_to((original.parent / entry['uri']).resolve(strict=True))
    clean = work / 'geometry.gltf'
    clean.write_text(json.dumps(data))
    bpy.ops.import_scene.gltf(filepath=str(clean.resolve()))
    return {o.name.split(':', 1)[1]: o for o in bpy.data.objects if o not in previous and o.type == 'MESH'}


@lru_cache(maxsize=None)
def source(asset, node, budget, omit_glass):
    obj = source_asset(asset)[node]
    mesh = obj.data.copy()
    if omit_glass:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if 'glass' in mesh.materials[f.material_index].name], context='FACES')
        bm.to_mesh(mesh)
        bm.free()
    copy = bpy.data.objects.new('study', mesh)
    bpy.context.collection.objects.link(copy)
    mesh.calc_loop_triangles()
    if len(mesh.loop_triangles) > budget:
        modifier = copy.modifiers.new('LOD budget', 'DECIMATE')
        modifier.ratio = budget / len(mesh.loop_triangles)
        bpy.context.view_layer.objects.active = copy
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        mesh = copy.data
    mesh.calc_loop_triangles()
    # Blender's glTF importer places the incoming Y-up data in Z-up local coordinates.
    pos = [(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices]
    triangles = [(tuple(t.vertices), mesh.materials[t.material_index].name) for t in mesh.loop_triangles]
    bpy.data.objects.remove(copy, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    return pos, triangles


class Geometry:
    def __init__(self):
        self.parts = defaultdict(dict)
        self.indices = defaultdict(list)
        self.side = None

    def transform(self, p):
        return (self.side + p[2], p[1], self.side_z - p[0]) if self.side is not None else p

    def face(self, material, points, color, ao=1, room=(0, 0), normal=None, shade=None):
        points = [self.transform(p) for p in points]
        n = normal or cross(*points[:3])
        if normal and self.side is not None:
            n = (n[2], n[1], -n[0])
        axis = max(range(3), key=lambda i: abs(n[i]))
        scale = SURFACES.get(material, (None, 1))[1]
        table = self.parts[material]
        corners = []
        for i, p in enumerate(points):
            u, v = ((p[2], p[1]), (p[0], p[2]), (p[0], p[1]))[axis]
            ambient = shade(p) if shade else ao
            rgba = tuple(round(max(0, min(1, x))*255) for x in (*color, ambient))
            row = (*[round(x, 5) for x in (*p, *n, u/scale, -v/scale, *room)], *rgba)
            corners.append(table.setdefault(row, len(table)))
        for j in range(1, len(corners)-1):
            self.indices[material].extend((corners[0], corners[j], corners[j+1]))

    def panel(self, material, x0, y0, x1, y1, z, color, ao=1, room=(0, 0), shade=None):
        self.face(material, [(x0,y0,z), (x1,y0,z), (x1,y1,z), (x0,y1,z)], color, ao, room, shade=shade)

    def box(self, material, at, size, color, ao=1):
        x, y, z = at
        a, b, c = (s*.5 for s in size)
        p = [(x+i*a, y+j*b, z+k*c) for i,j,k in ((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
                                                  (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1))]
        for f in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(7,6,2,3),(0,4,7,3),(5,1,2,6)):
            self.face(material, [p[i] for i in f], color, ao)

    def turned(self, material, x, z, profile, color, sides=12):
        rings = []
        for y, radius in profile:
            rings.append([(x+radius*cos(tau*j/sides),y,z+radius*sin(tau*j/sides)) for j in range(sides)])
        self.face(material, rings[0], color, .88)
        for bottom, top in zip(rings,rings[1:]):
            for i in range(sides):
                j = (i+1)%sides
                self.face(material, [bottom[j],bottom[i],top[i],top[j]], color)
        self.face(material, rings[-1][::-1], color)

    def part(self, asset, node, at, size, material, color, budget, omit_glass=False, reverse=False, tint=None):
        vertices, tris = source(asset, node, budget, omit_glass)
        used = {i for t,_ in tris for i in t}
        low = [min(vertices[j][i] for j in used) for i in range(3)]
        high = [max(vertices[j][i] for j in used) for i in range(3)]
        def fit(v):
            position = [(x - (a+b)*.5)/max(.00001,b-a)*s for x,a,b,s in zip(v,low,high,size)]
            if reverse:
                position[2] *= -1
            return [a+b for a,b in zip(at, position)]
        fitted = [fit(v) for v in vertices]
        for tri, original in tris:
            dest, rgb = tint(original) if tint else (material, color)
            q = [fitted[i] for i in (tri[::-1] if reverse else tri)]
            if len({tuple(p) for p in q}) == 3:
                self.face(dest, q, rgb)


def write_glb(path, geometry, signs, library):
    gltf = {**library, 'asset': {'version': '2.0', 'generator': 'Kade Blender building yard'},
            'scene': 0, 'scenes': [{'nodes': [0, 1, 2]}], 'nodes': [], 'meshes': [],
            'bufferViews': [], 'accessors': []}
    binary = bytearray()
    totals = {}
    def append(values, component, dims, minimum=None, maximum=None):
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(array({5121: 'B', 5125: 'I', 5126: 'f'}[component], values).tobytes())
        view = len(gltf['bufferViews'])
        gltf['bufferViews'].append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(binary)-offset})
        accessor = {'bufferView': view, 'componentType': component, 'count': len(values)//dims,
                    'type': 'SCALAR' if dims == 1 else f'VEC{dims}'}
        if component == 5121:
            accessor['normalized'] = True
        if minimum is not None:
            accessor.update(min=minimum, max=maximum)
        result = len(gltf['accessors'])
        gltf['accessors'].append(accessor)
        return result

    for lod, geo in geometry.items():
        primitives = []
        totals[lod] = 0
        gltf['nodes'].append({'name': lod, 'mesh': len(gltf['meshes'])})
        gltf['meshes'].append({'primitives': primitives})
        for name, table in geo.parts.items():
            attrs = {}
            start = 0
            for attribute, count, component in ATTRIBUTES:
                end = start + count
                lo = [min(r[i] for r in table) for i in range(3)] if start == 0 else None
                hi = [max(r[i] for r in table) for i in range(3)] if start == 0 else None
                attrs[attribute] = append([v for r in table for v in r[start:end]], component, count, lo, hi)
                start = end
            indexes = geo.indices[name]
            totals[lod] += len(indexes)//3
            primitives.append({'attributes': attrs, 'indices': append(indexes, 5125, 1), 'material': MATERIALS.index(name)})
    for sign in signs:
        gltf['nodes'][0].setdefault('children', []).append(len(gltf['nodes']))
        marker = {'name': sign['name'], 'translation': sign['position'], 'extras': {'size': sign['size']}}
        if sign.get('normal') == [1,0,0]:
            marker['rotation'] = [0,sqrt(.5),0,sqrt(.5)]
        gltf['nodes'].append(marker)
    gltf['buffers'] = [{'byteLength': len(binary)}]
    j = json.dumps(gltf, separators=(',', ':')).encode()
    j += b' ' * (-len(j)%4)
    payload = struct.pack('<4sII', b'glTF', 2, 28+len(j)+len(binary))
    payload += struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(binary), b'BIN\0')
    path.write_bytes(payload+binary)
    return totals
