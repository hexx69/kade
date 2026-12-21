"""Run inside background Blender. Asset coordinates are already metre, Y up, -Z forward."""
import json
import math
import os
from pathlib import Path
import re
import sys
import struct
from urllib.parse import unquote, urlsplit

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HOME = Path(__file__).resolve().parent
sys.path.insert(0, str(HOME))
from pack import Pack, VERT, SKIN, WORD, publish, require
from PIL import Image, ImageDraw

CONTRACT = json.loads(Path(os.environ['KADE_CONTRACT']).read_text())
REGISTER = Path(os.environ['KADE_REGISTER']).read_text().split('## Register', 1)[1]
assert VERT.size == CONTRACT['VERTEX_BYTES'] and SKIN.size == CONTRACT['SKIN_BYTES']
GAME = CONTRACT['MATERIAL']
BASE = CONTRACT['MATERIAL_ASSET_BASE']
BONE = CONTRACT['BONE']
ERA = CONTRACT['ERA']


def registered(name):
    require(any(len(fields) == 5 and fields[0] == name and fields[3] in ('CC0', 'CC-BY', 'MIT', 'Original') and
                fields[1] and fields[2] and re.fullmatch(r'\d{4}-\d\d-\d\d', fields[4])
                for line in REGISTER.splitlines()
                if (fields := [field.strip().strip('`') for field in line.strip('|').split('|')])),
            f'unregistered input: {name}')


def mesh_import(path, entry, material_map):
    registered(entry)
    require(path.name == Path(entry).name, 'registered filename differs')
    ext = path.suffix.lower()
    if ext in ('.gltf', '.glb'):
        if ext == '.gltf':
            gltf = json.loads(path.read_text())
        else:
            with path.open('rb') as source:
                magic, version, total, length, kind = struct.unpack('<4sIII4s', source.read(20))
                require(magic == b'glTF' and version == 2 and total == path.stat().st_size and
                        kind == b'JSON' and 0 < length <= min(8_000_000, total-20), 'malformed GLB header')
                gltf = json.loads(source.read(length))
        for item in gltf.get('buffers', []) + gltf.get('images', []):
            uri = item.get('uri', '')
            if uri and not uri.startswith('data:'):
                url = urlsplit(uri)
                local = Path(unquote(url.path))
                require(not url.scheme and not url.netloc and not local.is_absolute() and '..' not in local.parts,
                        'external glTF resource must stay beside its model')
                registered(str(Path(entry).parent / local))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ext in ('.gltf', '.glb'):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=str(path), use_image_search=False)
    elif ext == '.blend':
        bpy.ops.wm.open_mainfile(filepath=str(path), use_scripts=False)
    else:
        raise ValueError(f'unsupported input {ext}')
    objects = []
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            require(all(m and m.name in material_map for m in obj.data.materials), 'material map is incomplete')
            for m in obj.data.materials:
                m['kpk_id'] = material_map[m.name]
            objects.append(obj)
    require(objects, 'no mesh objects')
    return objects


def byte(x):
    return round(max(0, min(1, x)) * 255)


def snorm(x):
    return round(max(-1, min(1, x)) * 127)


def game(v):
    return (v.x, v.z, -v.y)


def blender(v):
    return Vector((v[0], -v[2], v[1]))


def weights(mesh, index, names):
    source = [(BONE[names[g.group]], g.weight) for g in mesh.vertices[index].groups
              if g.group in names and g.weight > 0]
    strongest = sorted(source, key=lambda item: -item[1])[:4]
    require(strongest, 'unweighted character vertex')
    total = sum(w for _, w in strongest)
    exact = [255 * w / total for _, w in strongest]
    quantized = [math.floor(w) for w in exact]
    for j in sorted(range(len(exact)), key=lambda j: quantized[j] - exact[j])[:255 - sum(quantized)]:
        quantized[j] += 1
    indices = [j for j, _ in strongest]
    return SKIN.pack(*(indices + [0] * (4-len(indices))), *(quantized + [0] * (4-len(quantized))))


class Palette:
    def __init__(self, pack, first, label):
        self.pack, self.first = pack, first
        self.a = Image.new('RGBA', (1024, 1024), (74, 74, 74, 255))
        self.b = Image.new('RGBA', (1024, 1024), (128, 128, 170, 0))
        self.count = 0
        self.label = label

    def add(self, name, rgb, rough=.5, metal=0, kind='opaque', emit=0, holes=False):
        cell = self.count
        require(cell < 64, 'palette contains more than 64 materials')
        self.count += 1
        x, y = (cell % 8) * 128, (cell // 8) * 128
        a, b = ImageDraw.Draw(self.a), ImageDraw.Draw(self.b)
        for j in range(128):
            for i in range(128):
                grain = (i*163 + j*179 + (i*j)*11) % 19 / 19
                stain = math.sin(i*.13 + math.sin(j*.1)) * math.sin(j*.081)
                dist = math.hypot((i - 64)/11, (j - 64)/13)
                opacity = 0 if holes and dist < 1 else 255
                bump = max(0, 1 - abs(dist - 1.18) * 3.5) if holes else 0
                color = tuple(max(0, min(255, round(c * (0.95 + grain*.07 + stain*.025)))) for c in rgb)
                a.point((x+i, y+j), fill=(*color, opacity))
                b.point((x+i, y+j), fill=(byte(.5 + (grain-.5)*.05 + bump*(i-64)*.019),
                                           byte(.5 + (grain-.5)*.035 + bump*(j-64)*.019),
                                           byte(rough + (grain-.5)*.12 + stain*.025), byte(metal)))
        material = bpy.data.materials.new(name)
        mid = self.first + cell
        material['kpk_id'] = mid
        material['tile'] = (x, y)
        material['holes'] = holes
        color = tuple(c/255/12.92 if c < 10.32 else ((c/255+.055)/1.055)**2.4 for c in rgb)
        material.diffuse_color = (*color, 1)
        material.roughness = rough
        material.metallic = metal
        self.pack.material(mid, self.first, kind=kind, emissive=emit)
        return material

    def finish(self):
        self.pack.surface(self.first, self.label, 1, self.a, self.b)


def local_uv(mesh):
    if mesh.uv_layers:
        return
    layer = mesh.uv_layers.new(name='Local')
    for polygon in mesh.polygons:
        axis = max(range(3), key=lambda j: abs(polygon.normal[j]))
        u, v = [j for j in range(3) if j != axis]
        for idx in polygon.loop_indices:
            p = mesh.vertices[mesh.loops[idx].vertex_index].co
            layer.data[idx].uv = p[u], p[v]


def bake(objects, skin, ratio, level, scale, origin, low):
    buckets = {}
    vertices, bone_stream = bytearray(), bytearray()
    position_list = []
    seen = {}
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        bevels = [m for m in obj.modifiers if m.type == 'BEVEL']
        if ratio < .8:
            for bevel in bevels:
                bevel.show_viewport = False
        raw = obj.evaluated_get(graph)
        # Linked preview metadata is ignored at LOD0. At distance a mask can replace perforated topology.
        modifier = None
        if ratio != 1 and not obj.get('keep_lod'):
            modifier = obj.modifiers.new('KPK Simplify', 'DECIMATE')
            modifier.ratio = max(ratio, 16 / max(16, 2 * len(obj.data.polygons)))
            bpy.context.view_layer.update()
            raw = obj.evaluated_get(graph)
        triangulate = obj.modifiers.new('KPK Triangulate', 'TRIANGULATE')
        triangulate.keep_custom_normals = True
        bpy.context.view_layer.update()
        raw = obj.evaluated_get(graph)
        mesh = raw.to_mesh(preserve_all_data_layers=True, depsgraph=graph)
        matrix = obj.matrix_world
        mesh.transform(matrix)
        mesh.update()
        local_uv(mesh)
        mesh.calc_loop_triangles()
        mesh.calc_tangents()
        positions = [v.co.copy() for v in mesh.vertices]
        faces = [tuple(t.vertices) for t in mesh.loop_triangles]
        bvh = BVHTree.FromPolygons(positions, faces, all_triangles=True) if faces else None
        vertex_ao = []
        vertex_wear = []
        sway_group = obj.vertex_groups.get('KADE_SWAY')
        tint_group = obj.vertex_groups.get('KADE_TINT')
        sway_weights = []
        tint_weights = []
        names = {g.index: g.name for g in obj.vertex_groups if g.name in BONE and g.name != 'COUNT'}
        if skin:
            bone_records = [weights(mesh, i, names) for i in range(len(positions))]
        for i, vertex in enumerate(mesh.vertices):
            p, n = positions[i], vertex.normal.normalized()
            axis = Vector((0, 0, 1)) if abs(n.z) < .85 else Vector((1, 0, 0))
            tx = n.cross(axis).normalized()
            ty = n.cross(tx)
            occluded = 0
            for direction in (n, n + tx*.7, n - tx*.7, n + ty*.7, n - ty*.7):
                if bvh and bvh.ray_cast(p + n*.0005, direction.normalized(), .12 / scale)[0] is not None:
                    occluded += 1
            vertex_ao.append(byte(.98 - occluded*.085 - .13*math.exp(-max(0, p.z-low)*8)))
            sway_weights.append(byte(next((g.weight for g in vertex.groups if sway_group is not None and
                                          g.group == sway_group.index),0)))
            tint_weights.append(byte(next((g.weight for g in vertex.groups if tint_group is not None and
                                          g.group == tint_group.index),0)))
            vertex_wear.append(byte(.15 + .12*math.sin(p.x*37 + p.y*29 + p.z*17) + abs(n.z)*.09))

        for tri in mesh.loop_triangles:
            if tri.area < 1e-12:
                continue
            evaluated_material = mesh.materials[tri.material_index]
            material = evaluated_material.original
            require('kpk_id' in material, f'unmapped material: {material.name}')
            mid = int(material['kpk_id'])
            bucket = buckets.setdefault(mid, bytearray())
            ordered = tri.loops if matrix.determinant() >= 0 else (tri.loops[0], tri.loops[2], tri.loops[1])
            for li in ordered:
                loop = mesh.loops[li]
                vi = loop.vertex_index
                p = tuple((x-o)*scale for x, o in zip(game(positions[vi]), origin))
                n = mesh.corner_normals[li].vector.normalized()
                if not n.length:
                    n = tri.normal
                tangent = loop.tangent - n * n.dot(loop.tangent)
                if tangent.length < 1e-5:
                    tangent = n.cross(Vector((0, 0, 1) if abs(n.z)<.9 else (1, 0, 0)))
                u, v = mesh.uv_layers.active.data[li].uv
                if 'tile' in material:
                    x, y = material['tile']
                    u = (x + 5 + (u if material['holes'] else u*.63 % 1) * 118) / 1024
                    v = (y + 5 + (v if material['holes'] else v*.63 % 1) * 118) / 1024
                data = VERT.pack(*p, *map(snorm, game(n)), 0, *map(snorm, game(tangent.normalized())),
                                 127 if loop.bitangent_sign >= 0 else -127, u, v,
                                 vertex_ao[vi], vertex_wear[vi], tint_weights[vi], sway_weights[vi])
                sk = bone_records[vi] if skin else b''
                key = data + sk
                idx = seen.get(key)
                if idx is None:
                    idx = len(position_list)
                    position_list.append(p)
                    seen[key] = idx
                    vertices.extend(data)
                    bone_stream.extend(sk)
                bucket.extend(WORD.pack(idx))
        raw.to_mesh_clear()
        obj.modifiers.remove(triangulate)
        if modifier:
            obj.modifiers.remove(modifier)
        for bevel in bevels:
            bevel.show_viewport = True
    indices, parts = bytearray(), []
    for mid, bucket in sorted(buckets.items()):
        if bucket:
            parts.append(dict(material=mid, firstIndex=len(indices)//4, indexCount=len(bucket)//4))
            indices.extend(bucket)
    require(position_list, 'empty level')
    return (level, bytes(vertices), bytes(bone_stream), bytes(indices), parts), position_list


def convert(pack, name, mesh_id, groups, era=None, metres=1, origin=None, ratios=(1,.53,.23), metadata=None):
    group = name.split('/')[0]
    category = {'facade':'building','street':'prop','plant':'prop','decal':'prop','animal':'prop'}.get(group,group)
    objects = groups[0]
    points = [game(obj.matrix_world @ v.co) for obj in objects for v in obj.data.vertices]
    minimum = [min(p[j] for p in points) for j in range(3)]
    maximum = [max(p[j] for p in points) for j in range(3)]
    require(.005 < max(b-a for a, b in zip(minimum, maximum)) * metres <= 80, name + ' metre scale')
    if origin is None:
        origin = ((minimum[0]+maximum[0])/2, minimum[1], (minimum[2]+maximum[2])/2)
    levels, all_points = [], []
    for i, (ratio, screen) in enumerate(zip(ratios, (1, .26, .085))):
        group = groups[min(i, len(groups)-1)]
        level, points = bake(group, category == 'character' and (metadata or {}).get('slot') != 'accessory', ratio, screen, metres, origin, minimum[1])
        levels.append(level)
        all_points.extend(points)
    definition = dict(id=mesh_id, name=name, category=category,
                      min=[min(p[j] for p in all_points) for j in range(3)],
                      max=[max(p[j] for p in all_points) for j in range(3)])
    if era is not None:
        definition['eraMask'] = era
    if metadata:
        definition.update(metadata)
    pack.mesh(definition, levels)
