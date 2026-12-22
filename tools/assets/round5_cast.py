"""Extend the compatible Rocketbox cast and preserve all existing look IDs."""
import itertools
import json
import sys
from pathlib import Path

import bpy

from convert import CONTRACT, ERA, convert
from lod_pass import lod_stream
from neck_fit import patch
from pack import Pack, VERT, publish, require
from people_kit import atlas_layers, cut, source_actor
from rocketbox import source_tile
from round2 import load

SOURCES = {
    'm-average': (1, 6, 7, 8, 9, 11),
    'f-average': (1, 2, 3, 5, 12, 15),
}
WHITE = 0xffffffff


def appearance(pack, obj, maps, material_id, rect, texture_directory, prefix, label):
    x, y, w, h = rect
    for atlas, tile in zip(maps, source_tile(texture_directory, prefix, label, (w, h))):
        atlas.paste(tile, (x, y))
    material = next(m for m in obj.data.materials if m.name.endswith('_' + label))
    material['kpk_id'] = material_id
    for loop in obj.data.uv_layers.active.data:
        u, v = (max(0, min(1, c)) for c in loop.uv)
        loop.uv = ((x + w*u)/1024, (y + h*(1-v))/1024)


def actor(pack, frame, source, atlas, chart, mesh_ids, materials):
    print(source, flush=True)
    obj, textures = source_actor(source)
    prefix = next(textures.glob('*_head_color.tga')).name.split('_')[0]
    base_name = 'character/crowd-' + source.lower().replace('_adult_', '-')
    parts, cutouts = [], []
    for label, slot, mid in zip(('head', 'opacity'), ('head', 'hair'), materials):
        part = cut(obj, label, frame, seam=1.548)
        if part is None:
            require(slot == 'hair', source + ': missing head')
            continue
        rect = chart[slot]
        appearance(pack, part, atlas, mid, rect, textures, prefix, label)
        if slot == 'hair':
            cutouts.append(rect)
            part['keep_lod'] = True
        mesh_id = next(mesh_ids)
        temp = Pack()
        bpy.context.view_layer.update()
        # Keep the original card coverage for hair. Fit every retained skin LOD.
        ratios = (1, .46, .19) if slot == 'head' else (1, .6, .3)
        convert(temp, base_name + '/' + slot, mesh_id, [[part]], ERA['PRESENT'],
                origin=(0, 0, 0), ratios=ratios, metadata=dict(slot=slot, bodyType=frame))
        mesh = temp.index['meshes'][0]
        levels = [lod_stream(level, temp.blob) for level in mesh.pop('lods')]
        if slot == 'head':
            fitted = []
            for level in levels:
                try:
                    fitted.append(patch(level, frame, True, False, min_area=.0025))
                except ValueError as error:
                    if not fitted or str(error) not in ('Missing collar boundary', 'Collar boundary is too small'):
                        raise
                    fitted.append((level[0], *fitted[-1][1:]))
            # This coarse chart introduces a one-pixel opening in right profile.
            if source == 'Female_Adult_01':
                fitted[-1] = (fitted[-1][0], *fitted[-2][1:])
            levels = fitted
            points = [v[:3] for level in levels for v in VERT.iter_unpack(level[1])]
            mesh['min'] = [min(p[i] for p in points) for i in range(3)]
            mesh['max'] = [max(p[i] for p in points) for i in range(3)]
        pack.mesh(mesh, levels)
        parts.append(dict(mesh=mesh_id, tint=WHITE))
    return parts, cutouts


def write_cast(directory):
    manifest = json.loads((directory/'index.json').read_text())
    meshes = {mesh['id']:mesh for mesh in manifest['catalog']}
    used = {key: set() for key in ('materials', 'surfaces')}
    for _, index, _ in load(directory):
        for key in used:
            used[key].update(row['id'] for row in index[key])
    slots = (i for i in range(200, 256) if i not in used['materials'])
    surface_ids = (i for i in range(310, 65536) if i not in used['surfaces'])
    mesh_ids = (i for i in itertools.count(1200) if i not in meshes)
    pack = Pack()
    sid = next(surface_ids)
    skin, hair = next(slots), next(slots)
    pack.material(skin, sid, kind='skin')
    pack.material(hair, sid, kind='hair')
    atlas = atlas_layers()
    additions, cutouts = {}, []
    i = 0
    for frame, numbers in SOURCES.items():
        replacement = []
        for number in numbers:
            source = f'{"Female" if frame == "f-average" else "Male"}_Adult_{number:02d}'
            x, y = (i % 4)*256 + 2, (i // 4)*340 + 2
            chart = {'head': (x, y, 252, 210), 'hair': (x, y + 214, 252, 122)}
            parts, masks = actor(pack, frame, source, atlas, chart, mesh_ids, (skin, hair))
            replacement.append(parts)
            cutouts.extend(masks)
            i += 1
        additions[frame] = iter(replacement)
    pack.surface(sid, 'Rocketbox crowd heads and hair', 1, *atlas,
                 cutouts=cutouts, coverage_cutoff=.43)

    seen, replaced = set(), {}
    finn = [dict(mesh=m['id'], tint=WHITE) for m in meshes.values()
            if m['name'] in ('character/finn/head', 'character/finn/hair')]
    for look in sorted(manifest['looks'], key=lambda row: row['look']):
        head = next(meshes[p['mesh']] for p in look['parts'] if meshes[p['mesh']].get('slot') == 'head')
        afro = head['name'] == 'character/kade/head'
        head_id = head['id']
        if look['look'] <= 24 and (afro or head_id in seen):
            parts = next(additions[head['bodyType']])
            replaced.setdefault(head_id, parts)
        elif afro:
            parts = finn if 'kade' in look['tags'] else replaced[head_id]
        else:
            parts = None
        if parts:
            look['parts'] = parts + [p for p in look['parts']
                                    if meshes[p['mesh']].get('slot') not in ('head', 'hair')]
        else:
            if look['look'] <= 24:
                seen.add(head_id)
    first = [next(p['mesh'] for p in look['parts'] if p['mesh'] not in meshes
                  or meshes[p['mesh']].get('slot') == 'head')
             for look in manifest['looks'] if look['look'] <= 24]
    require(len(first) == len(set(first)) == 24, 'first 24 looks need distinct heads')
    publish([pack], directory, 'round5-cast', CONTRACT, looks=manifest['looks'])


if __name__ == '__main__':
    write_cast(Path(sys.argv[sys.argv.index('--') + 1]))
