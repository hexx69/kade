"""Retarget the approval block's most expensive static draw buckets."""
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack, shorten, triangles, unpack_mesh
from pack import VERT, publish, require
from round2 import load
from round2_budgets import level_at

WINDOWS = {'window-centered-large-01': 300, 'window-centered-small-01': 220}
PROPS = {
    'street/street-lamp-01/main': (8000, 4400, 1800),
    'street/fire-hydrant/main': (10000, 4800, 1700),
    'street/fire-hydrant/main@dirty': (10000, 4200),
    'street/modular-electricity-poles/main': (6000, 2400),
    'street/modular-electricity-poles/connection-small-01': (6000, 1900),
    'animal/city-pigeon/main': (5000, 1600),
    'prop/cardboard-box-01/main': (1500, 600, 180),
}


def face_groups(level):
    vertices = [Vector(row[:3]) for row in VERT.iter_unpack(level[1])]
    return vertices, {
        p['material']: list(struct.iter_unpack('<3I', level[3][
            p['firstIndex'] * 4:(p['firstIndex'] + p['indexCount']) * 4]))
        for p in level[4]
    }


def sampled_error(a, b, spacing=.01):
    """Measure nearest surface distance in both directions at fixed spacing."""
    def directed(source, target):
        v, faces = source
        w, other = target
        if faces.keys() != other.keys():
            return math.inf
        error = 0.
        for mat, group in faces.items():
            tree = BVHTree.FromPolygons(w, other[mat], all_triangles=True)
            for i, j, k in group:
                p, q, r = v[i], v[j], v[k]
                n = max(1, math.ceil(max((p-q).length, (p-r).length, (q-r).length) / spacing))
                for u in range(n + 1):
                    for t in range(n - u + 1):
                        sample = p + (q-p)*(u/n) + (r-p)*(t/n)
                        error = max(error, tree.find_nearest(sample)[3])
        return error

    a, b = face_groups(a), face_groups(b)
    return max(directed(a, b), directed(b, a))


def reduced(mesh, blob, window, prop):
    old = [lod_stream(level, blob) for level in mesh['lods']]
    low = mesh['min'][1]
    if window:
        # Cull projects the LOD0 bounding sphere from the placement origin.
        threshold = math.dist(mesh['min'], mesh['max']) / (2 * 14 * math.tan(math.radians(25)))
        if len(old)==4 and math.isclose(old[1][0], threshold, rel_tol=.001):
            return old
    if prop and all(triangles(lod) <= cap for lod, cap in zip(mesh['lods'], prop)):
        return old
    obj = unpack_mesh(mesh, blob)
    if window:
        # Match the silhouette before trading away triangles. Weld only
        # connected edges so neighboring glass and sash islands stay separate.
        weld = obj.modifiers.new('Weld close frame edges', 'WELD')
        weld.merge_threshold = .004
        weld.mode = 'CONNECTED'
        dissolve = obj.modifiers.new('Dissolve coplanar frame spans', 'DECIMATE')
        dissolve.decimate_type = 'DISSOLVE'
        dissolve.angle_limit = math.radians(8)
        dissolve.delimit = {'MATERIAL'}
        for ratio in (1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.8):
            level = shorten(obj, round(window*ratio), threshold, low)
            error = sampled_error(old[0], level)
            print(f"{mesh['name']} {len(level[3])//12} triangles, {error*1000:.2f} mm sampled", flush=True)
            if error <= .01:
                break
        obj.modifiers.remove(dissolve)
        obj.modifiers.remove(weld)
        require(error <= .01, 'Window detail level exceeds 1 cm')
        updated = [old[0], level, *old[1:]]
    else:
        updated = old[:]
        for i, cap in enumerate(prop):
            if triangles(mesh['lods'][i]) <= cap:
                continue
            level = level_at(obj, cap-2, old[i][0], low, False)
            require(len(level[3])//12 <= cap, f"{mesh['name']} exceeds {cap}")
            updated[i] = level
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(data)
    return updated


def build(directory):
    packs, replacements = [], []
    for path, index, blob in load(directory):
        result = None
        meshes = []
        for mesh in index['meshes']:
            name = mesh['name']
            window = WINDOWS.get(name.rsplit('/', 1)[-1]) if '/modular-urban-apartments-facade/' in name else None
            prop = PROPS.get(name)
            if not (window or prop):
                meshes.append((mesh, [lod_stream(level, blob) for level in mesh['lods']]))
                continue
            result = result or raw_pack(index, blob)
            levels = reduced(mesh, blob, window, prop)
            meshes.append((mesh, levels))
        if result is None:
            continue
        for definition, levels in meshes:
            meta = {key: value for key, value in definition.items() if key != 'lods'}
            for _, vertices, *_ in levels:
                for v in VERT.iter_unpack(vertices):
                    for i in range(3):
                        meta['min'][i] = min(meta['min'][i], v[i])
                        meta['max'][i] = max(meta['max'][i], v[i])
            result.mesh(meta, levels)
        packs.append(result)
        replacements.append(path.name)
    require(packs, 'No matching meshes')
    publish(packs, directory, 'round4-geometry', CONTRACT, replace_files=replacements)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--') + 1]))
