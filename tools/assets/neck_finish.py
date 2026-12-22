"""Blend the fitted Rocketbox neck into the exposed upper chest in packed LODs."""
import hashlib
import json
import math
from pathlib import Path
import sys

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from neck_appearance import add_masks, bake_finish
from neck_fit import CENTRE_Z, SEGMENTS, TRIANGLE, TURN, angle, rim, smoothstep
from pack import SKIN, VERT, publish, require
from round2 import load


def neck_normal(row, body_type, blend):
    theta = angle(row)
    rx, rz = (.048, .043) if body_type == 'f-average' else (.055, .050)
    x, z = math.cos(theta)/rx, math.sin(theta)/rz
    outward = (x, .18*math.hypot(x, z), z)
    length = math.hypot(*outward)
    normal = tuple((1-blend)*v/127 + blend*n/length for v, n in zip(row[3:6], outward))
    length = math.hypot(*normal)
    if length < .01:
        return row
    normal = tuple(n/length for n in normal)
    # Keep the UV handedness and put the tangent back in the edited plane.
    tangent = row[7:10]
    dot = sum(t*n for t, n in zip(tangent, normal))
    tangent = tuple(t-dot*n for t, n in zip(tangent, normal))
    length = math.hypot(*tangent)
    if length < .01:
        tangent = (normal[2], 0, -normal[0])
        length = math.hypot(*tangent)
    return (*row[:3], *(round(n*127) for n in normal), row[6],
            *(round(t*127/length) for t in tangent), *row[10:])


def round_bridge(faces, rows, weights, rim_vertices, body_type):
    """Give the upper chest a short tangent section before it flares."""
    split = {}

    def steep(a, b):
        if a not in rim_vertices:
            a, b = b, a
        x,y,z = rows[b][:3]
        ax,ay,az = rows[a][:3]
        flare = z-az
        return abs(x) < .050 and z > .095 and flare > .045 and ay-y < .35*flare

    def between(a, b):
        key = (a, b) if a in rim_vertices else (b, a)
        if key in split:
            return split[key]
        a, b = key
        source, target = rows[a],rows[b]
        t = .22
        x,y,z = (u+(v-u)*t for u,v in zip(source[:3],target[:3]))
        # Slow the flare where a shallow back collar runs into the nape.
        # Keep the outer garment edge on its original UV-split positions.
        theta = angle((x,y,z))
        drop = max(.003,1.530+.24*(z-CENTRE_Z)-y)
        x,y,z = rim(body_type,theta,drop=drop,inset=-.20*drop)
        uv = tuple(u+(v-u)*t for u,v in zip(source[11:13],target[11:13]))
        i = len(rows)
        rows.append(neck_normal((x,y,z,*source[3:11],*uv,*source[13:]),body_type,1))
        weights.append(weights[a])
        split[key] = i
        return i

    result = []
    for face in faces:
        on_edge = sum(i in rim_vertices for i in face)
        if not 0 < on_edge < 3:
            result.append(face)
            continue
        a,b,c = next(face[i:]+face[:i] for i in range(3)
                     if (face[i] in rim_vertices) == (on_edge==1))
        first,second = steep(a,b),steep(a,c)
        if first and second:
            p,q = between(a,b),between(a,c)
            result.extend(((a,p,q),(p,b,c),(p,c,q)))
        elif first:
            p = between(a,b)
            result.extend(((a,p,c),(p,b,c)))
        elif second:
            q = between(a,c)
            result.extend(((a,b,q),(b,c,q)))
        else:
            result.append(face)
    return result


def finish(level, body_type, head, materials):
    screen, verts, skin_data, indices, parts = level
    rows = list(VERT.iter_unpack(verts))
    weights = list(SKIN.iter_unpack(skin_data))
    faces = list(TRIANGLE.iter_unpack(indices))
    rings = [{tuple(round(v, 5) for v in rim(body_type, i*TURN/SEGMENTS, drop, inset))
              for i in range(SEGMENTS)} for drop, inset in
             ((0, 0), (.018, .004), (.018, -.003))]
    keys = [tuple(round(v, 5) for v in row[:3]) for row in rows]
    rim_vertices = {i for i,key in enumerate(keys) if key in rings[0]}
    if not rim_vertices:
        return level
    output = []
    out_parts = []
    for p in parts:
        start = p['firstIndex']//3
        subset = faces[start:start+p['indexCount']//3]
        exposed_skin = not head and materials[p['material']]['kind'] == 'skin'
        if exposed_skin:
            # The return strip folds back onto the seam and can render over
            # the head in motion. Only the chest-facing bridge is exposed.
            buried = rings[1] | rings[2]
            subset = [f for f in subset if all(keys[i] not in buried for i in f)]
            subset = round_bridge(subset,rows,weights,rim_vertices,body_type)
        if subset:
            out_parts.append(dict(p, firstIndex=3*len(output), indexCount=3*len(subset)))
            output.extend(subset)
    region = {i for f in output for i in f} if head else {
        i for f in output if any(j in rim_vertices for j in f) for i in f if i < len(keys)}
    for i in region:
        row = rows[i]
        x, y, z = row[:3]
        height = y - 1.530 - .24*(z-CENTRE_Z)
        if i in rim_vertices:
            rows[i] = neck_normal(row, body_type, 1)
        elif head and 0 < height < .031 and math.hypot(x,z-CENTRE_Z) < .075:
            theta = angle(row)
            edge = rim(body_type, theta)
            # The short section directly above the join follows the seam's
            # cross section. Fade back to the source neck before the jaw.
            blend = 1-smoothstep((height-.006)/.025)
            # A slight taper keeps the silhouette moving in the same
            # direction as the transition into the upper chest.
            target = rim(body_type, theta, inset=.20*height)
            x += (target[0]-x)*blend
            z += (target[2]-z)*blend
            y = edge[1] + height + .24*(z-edge[2])
            rows[i] = neck_normal((x,y,z,*row[3:]), body_type, blend)
        elif not head and len(parts) > 1 and -.050 < height < .012:
            radius = math.hypot(x,z-CENTRE_Z)
            edge = rim(body_type, angle(row))
            distance = math.hypot(max(0, radius-math.hypot(edge[0], edge[2]-CENTRE_Z)), height)
            rows[i] = neck_normal(row, body_type, .70*(1-smoothstep(distance/.052)))
    used = sorted({i for face in output for i in face})
    remap = {i: j for j, i in enumerate(used)}
    return (screen, b''.join(VERT.pack(*rows[i]) for i in used),
            b''.join(SKIN.pack(*weights[i]) for i in used),
            b''.join(TRIANGLE.pack(*(remap[i] for i in face)) for face in output), out_parts)


def build(directory):
    path = directory/'index.json'
    previous = json.loads(path.read_text())
    packs, replacements = [], {}
    for source, index, blob in load(directory):
        if not any(m.get('bodyType') == 'f-average' and m.get('slot') in ('head','outfit')
                   for m in index['meshes']):
            continue
        materials = {m['id']:m for m in index['materials']}
        sizes = {s['id']:s['size'] for s in index['surfaces']}
        masks = {}
        pending_meshes = []
        for mesh in index['meshes']:
            levels = [lod_stream(lod,blob) for lod in mesh['lods']]
            meta = {k:v for k,v in mesh.items() if k != 'lods'}
            if mesh.get('bodyType') == 'f-average' and mesh.get('slot') in ('head','outfit'):
                is_head = mesh['slot']=='head'
                levels = [finish(level,mesh['bodyType'],is_head,materials) for level in levels]
                for level in levels:
                    add_masks(masks,level,materials,sizes,is_head)
                positions = [row[:3] for level in levels for row in VERT.iter_unpack(level[1])]
                meta.update(min=[min(p[i] for p in positions) for i in range(3)],
                            max=[max(p[i] for p in positions) for i in range(3)])
            pending_meshes.append((meta,levels))
        pack = raw_pack(dict(index,surfaces=[dict(s,a=[],b=[]) if s['id'] in masks else s
                                             for s in index['surfaces']]),blob)
        bake_finish(pack,index,blob,masks)
        for meta,levels in pending_meshes:
            pack.mesh(meta,levels)
        data = pack.bytes()
        packs.append(data)
        replacements[source.name] = f'neck-finish-{hashlib.sha256(data).hexdigest()[:16]}.kpk'
    require(packs, 'Female neck kit missing')
    publish(packs, directory, 'neck-finish', CONTRACT, replace_files=replacements)
    result = json.loads(path.read_text())
    sizes = {Path(p['url']).name:p for p in result['packs']}
    result['packs'] = [sizes[replacements.get(name,name)] for p in previous['packs']
                       for name in [Path(p['url']).name]]
    result['first'] = previous['first']
    pending = path.with_suffix('.tmp')
    pending.write_text(json.dumps(result, separators=(',', ':')))
    pending.replace(path)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--')+1]))
