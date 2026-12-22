"""Keep the source garment and shade its exposed neckline insert as skin."""
import json
from pathlib import Path
from statistics import median
import sys

from PIL import Image

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from mips import decode_bc7
from neck_fit import CENTRE_Z, SEGMENTS, TRIANGLE, TURN, rim
from pack import VERT, SKIN, publish, require
from round2 import load


def available(packs, key, start, end):
    taken = {entry['id'] for _, index, _ in packs for entry in index[key]}
    return (i for i in range(start, end) if i not in taken)


def head_colour(entry, mesh):
    _, index, blob = entry
    level = lod_stream(mesh['lods'][0], blob)
    mid = level[4][0]['material']
    sid = next(m['surface'] for m in index['materials'] if m['id'] == mid)
    surface = next(s for s in index['surfaces'] if s['id'] == sid)
    mip = surface['a'][0]
    size = surface['size']
    image = decode_bc7(blob[mip['offset']:mip['offset']+mip['bytes']], size)
    samples = []
    for row in VERT.iter_unpack(level[1]):
        x, y, z = row[:3]
        if abs(x) < .05 and 1.557 < y < 1.610 and -.075 < z < -.022:
            u,v = row[11:13]
            samples.append(image.getpixel((min(size-1, int(u*size)), min(size-1, int(v*size)))))
    require(samples, mesh['name'] + ': missing frontal neck samples')
    return tuple(round(median(channel)) for channel in zip(*samples))[:3]


def insert(level, body_type, mid, region):
    screen, verts, skin, index, parts = level
    vertices = list(VERT.iter_unpack(verts))
    weights = list(SKIN.iter_unpack(skin))
    faces = list(TRIANGLE.iter_unpack(index))
    shared = {tuple(round(v, 5) for v in rim(body_type, i*TURN/SEGMENTS)) for i in range(SEGMENTS)}
    rim_vertices = {i for i,row in enumerate(vertices) if tuple(round(v, 5) for v in row[:3]) in shared}
    require(rim_vertices, 'Missing shared neckline')
    lining = 6*SEGMENTS
    bridge_end = len(faces)-lining
    first = next(i for i, face in enumerate(faces[:bridge_end]) if rim_vertices.intersection(face))
    cloth = faces[:first]
    chest = []
    duplicates = {}
    x0,y0,w,h = region
    for face in faces[first:]:
        new_face = []
        for i in face:
            if i not in duplicates:
                duplicates[i] = len(vertices)
                row = vertices[i]
                x,y,z = row[:3]
                u = x0 + w*(.5 + .4*max(-1, min(1, x/.13)))
                v = y0 + h*(.5 + .4*max(-1, min(1, (1.52-y)/.10)))
                # A flat tangent-space skin tile keeps the fitted vertex normals.
                vertices.append((*row[:11], u, v, *row[13:15], 0, 0))
                weights.append(weights[i])
            new_face.append(duplicates[i])
        chest.append(new_face)
    return (screen, b''.join(VERT.pack(*r) for r in vertices),
            b''.join(SKIN.pack(*r) for r in weights),
            b''.join(TRIANGLE.pack(*face) for face in cloth+chest),
            [dict(parts[0], indexCount=3*len(cloth)),
             dict(material=mid, firstIndex=3*len(cloth), indexCount=3*len(chest))])


def patch(directory):
    packs = list(load(directory))
    manifest = json.loads((directory/'index.json').read_text())
    materials = available(packs, 'materials', CONTRACT['MATERIAL_ASSET_BASE'], 256)
    surfaces = available(packs, 'surfaces', 400, 65536)
    entries = {mesh['id']:(entry, mesh) for entry in packs for mesh in entry[1]['meshes']}
    sampled = {}
    for look in sorted(manifest['looks'], key=lambda l:l['look']):
        parts = [entries[p['mesh']] for p in look['parts']]
        _, outfit = next(p for p in parts if p[1]['slot'] == 'outfit')
        if outfit['bodyType'] == 'f-average' and outfit['id'] not in sampled:
            sampled[outfit['id']] = head_colour(*next(p for p in parts if p[1]['slot'] == 'head'))
    results, replaced = [], []
    for path, index, blob in packs:
        targets = [m for m in index['meshes'] if m['id'] in sampled]
        if not targets:
            continue
        for original in index['surfaces']:
            sid = original['id']
            initial_mats = [m for m in index['materials'] if m['surface'] == sid]
            mids = {m['id'] for m in initial_mats}
            meshes = [m for m in index['meshes'] if m['lods'][0]['parts'][0]['material'] in mids]
            require(all(part['material'] in mids for m in meshes for lod in m['lods']
                        for part in lod['parts']), 'A character spans multiple packed surfaces')
            result = raw_pack(dict(index, materials=initial_mats, surfaces=[original]), blob)
            targets = [m for m in meshes if m['id'] in sampled]
            regions = {}
            if targets:
                skin_sid, mid = next(surfaces), next(materials)
                albedo = Image.new('RGBA', (1024,1024), (145,105,90,255))
                normals = Image.new('RGBA', (1024,1024), (128,128,147,0))
                for i,m in enumerate(targets):
                    x,y = (i%4)*256,(i//4)*256
                    albedo.paste((*sampled[m['id']],255), (x,y,x+256,y+256))
                    regions[m['id']] = (x/1024,y/1024,.25,.25)
                result.surface(skin_sid,'Rocketbox neckline skin',1,albedo,normals)
                result.material(mid,skin_sid,kind='skin')
            for m in meshes:
                levels = [lod_stream(lod,blob) for lod in m['lods']]
                if m['id'] in regions:
                    levels = [insert(level,m['bodyType'],mid,regions[m['id']]) for level in levels]
                result.mesh({k:v for k,v in m.items() if k!='lods'},levels)
            results.append(result)
        replaced.append(path.name)
    publish(results,directory,'round6-collars',CONTRACT,replace_files=replaced)


if __name__ == '__main__':
    patch(Path(sys.argv[sys.argv.index('--')+1]))
