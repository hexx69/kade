"""Fit packed Rocketbox neck openings while preserving the release's textures and LODs."""
import math
from pathlib import Path
import struct
import sys

from convert import BONE, CONTRACT
from mips import ColourMips, decode_bc7
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7
from lod_pass import lod_stream, raw_pack
from pack import SKIN, VERT, publish, require
from round2 import load

# Positive Z is the back. The collar rim is a little higher at the nape.
SEGMENTS = 24
TURN = 2 * math.pi
CENTRE_Z = .004
DEPTH = .047
TRIANGLE = struct.Struct('<3I')


def angle(point):
    return math.atan2(point[2] - CENTRE_Z, point[0]) % TURN


def rim(body_type, theta, drop=0, inset=0):
    rx, rz = (.048, .043) if body_type == 'f-average' else (.055, .050)
    # Sample by polar angle so the same correspondence is used at every LOD.
    radius = 1 / math.hypot(math.cos(theta) / rx, math.sin(theta) / rz) - inset
    z = radius * math.sin(theta)
    return radius * math.cos(theta), 1.530 + .24 * z - drop, CENTRE_Z + z


def skin(head):
    head = round(head * 255)
    return (BONE['HEAD'], BONE['TORSO'], 0, 0, head, 255-head, 0, 0)


def smoothstep(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def openings(vertices, faces):
    """Trace oriented boundaries across packed UV and normal splits."""
    keys = [tuple(round(v, 5) for v in row[:3]) for row in vertices]
    positions = {}
    edges = {}
    for face in faces:
        for a, b in zip(face, (*face[1:], face[0])):
            start, end = keys[a], keys[b]
            positions.setdefault(start, vertices[a][:3])
            if start == end:
                continue
            if (end, start) in edges:
                del edges[end, start]
            else:
                edges[start, end] = (a, b)
    links = {}
    for (a, b), pair in edges.items():
        if all(abs(x) < .15 and abs(z) < .17 and 1.395 <= y < 1.59 for x, y, z in (a, b)):
            links.setdefault(a, {})[b] = pair
    loops = []
    while links:
        start = current = next(iter(links))
        loop = []
        while current in links:
            choices = links[current]
            successor = next(iter(choices))
            loop.append(choices.pop(successor))
            if not choices:
                del links[current]
            current = successor
            if current == start:
                loops.append(loop)
                break
    return loops, keys, positions


def neck_loop(loops, vertices, min_area=.007):
    # Buttons and trim can have their own tiny openings within this region.
    def area(loop):
        points = [vertices[a] for a, _ in loop]
        return sum(a[0]*b[2] - b[0]*a[2] for a, b in zip(points, points[1:] + points[:1]))
    require(loops, 'Missing collar boundary')
    loop = max(loops, key=lambda item: abs(area(item)))
    require(abs(area(loop)) > min_area, 'Collar boundary is too small')
    direction = 1 if area(loop) > 0 else -1
    start = min(range(len(loop)), key=lambda i: abs(math.remainder(angle(vertices[loop[i][0]]), TURN)))
    return loop[start:] + loop[:start], direction


def patch(level, body_type, head, crew, cloth_uv=None, min_area=.007):
    screen, vertex_data, skin_data, index_data, parts = level
    require(len(parts) == 1, 'Expected a single material for the kit part')
    vertices = list(VERT.iter_unpack(vertex_data))
    weights = list(SKIN.iter_unpack(skin_data))
    faces = list(TRIANGLE.iter_unpack(index_data))
    loops, keys, positions = openings(vertices, faces)
    loop, direction = neck_loop(loops, vertices, min_area)
    # Remove separated scraps below the main neckline (e.g. the hood's
    # source skin islands). They are neither part of the face nor the neck.
    if head:
        # The source can contain detached neck slivers left by its material
        # split. Retain the neck component and all features above the neck.
        connected = {keys[a] for a, _ in loop}
        nearby = [f for f in faces if min(vertices[i][1] for i in f) < 1.577]
        while nearby:
            pending = [f for f in nearby if all(keys[i] not in connected for i in f)]
            if len(pending) == len(nearby):
                break
            for face in nearby:
                if any(keys[i] in connected for i in face):
                    connected.update(keys[i] for i in face)
            nearby = pending
        faces = [f for f in faces if max(vertices[i][1] for i in f) >= 1.577
                 or any(keys[i] in connected for i in f)]
    samples = [vertices[a][:3] for a, _ in loop]
    theta0 = angle(samples[0])
    angular = sorted((angle(p), p) for p in samples)
    angular = [(angular[-1][0]-TURN, angular[-1][1]), *angular,
               (angular[0][0]+TURN, angular[0][1])]

    def source_at(theta):
        for (a, p), (b, q) in zip(angular, angular[1:]):
            if a <= theta <= b:
                t = (theta-a) / (b-a) if a != b else 0
                return tuple(x+(y-x)*t for x,y in zip(p,q))
        raise ValueError('Angle outside collar contour')

    collar_keys = {keys[a] for a, _ in loop}
    for i, key in enumerate(keys):
        if key in collar_keys:
            vertices[i] = (*positions[key], *vertices[i][3:])
        x, y, z = vertices[i][:3]
        if not head:
            if not (1.39 < y < 1.61 and abs(x) < .15 and abs(z) < .17):
                continue
            theta = angle((x,y,z))
            outer = rim(body_type, theta, inset=-.010)
            source = source_at(theta)
            margin = math.hypot(outer[0], outer[2]-CENTRE_Z) - math.hypot(source[0], source[2]-CENTRE_Z)
            if margin > 0:
                blend = 1 if key in collar_keys else 1-smoothstep(math.dist((x,y,z), source)/.055)
                vertices[i] = (x+margin*blend*math.cos(theta), y, z+margin*blend*math.sin(theta), *vertices[i][3:])
            continue
        if y > 1.625 or abs(x) > .15 or abs(z) > .15:
            continue
        theta = angle((x,y,z))
        closest = source_at(theta)
        target = rim(body_type, theta, drop=-.005, inset=.001)
        blend = 1. if key in collar_keys else 1 - smoothstep(math.dist((x,y,z), closest) / .058)
        point = tuple(a + (b-c)*blend for a,b,c in zip((x,y,z), target, closest))
        if key in collar_keys:
            point = rim(body_type, angle(positions[key]), drop=-.005, inset=.001)
        elif key in connected:
            plane_y = 1.530 + .24*(point[2] - CENTRE_Z)
            point = (point[0], max(point[1], plane_y + .004), point[2])
        vertices[i] = (*point, *vertices[i][3:])
        amount = smoothstep((point[1] - 1.530 - .24*(point[2] - CENTRE_Z)) / .075)
        weights[i] = skin(amount)

    def add_ring(angles, drop, inset, source, binding=False):
        result = []
        for theta, original in zip(angles, source):
            point = rim(body_type, theta, drop, inset)
            # Reuse the parent chart at the edge, including its packed tangent basis.
            row = vertices[original]
            result.append(len(vertices))
            u, v = row[11:13]
            if cloth_uv:
                u = cloth_uv[0] + .016*math.cos(theta)
                v = cloth_uv[1] + .012*math.sin(theta) + drop*.25
            if crew:
                u = .5 - point[0]*.62
                v = .445 + (.045 if binding else 0) - .021*math.sin(theta)
            vertices.append((*point, *row[3:11], u, v, *row[13:-1], 0))
            weights.append(skin(0))
        return result

    ordered = [direction * math.remainder(angle(p) - theta0, TURN) for p in samples]
    ordered = [p if p >= -.00001 else p + TURN for p in ordered]
    ordered[0] = 0.
    for i in range(1, len(ordered)):
        ordered[i] = min(TURN - .00001, max(ordered[i], ordered[i-1] + .00001))
    # The shared edge itself uses absolute angles. Rotate its index order to
    # start next to each source loop without changing the seam's positions.
    step = TURN / SEGMENTS
    start = round(theta0 / step)
    uniform = [((start + direction*i) % SEGMENTS) * step for i in range(SEGMENTS)]
    source = [min(range(len(samples)), key=lambda i: abs(math.remainder(angle(samples[i])-theta, TURN)))
              for theta in uniform]
    templates = [loop[i][0] for i in source]

    def bridge(outer, inner, outer_steps, inner_steps):
        i = j = 0
        while i < len(outer) or j < len(inner):
            a, b = outer[i % len(outer)], inner[j % len(inner)]
            if j == len(inner) or (i < len(outer) and outer_steps[i+1] <= inner_steps[j+1]):
                faces.append((outer[(i+1) % len(outer)], a, b))
                i += 1
            else:
                faces.append((a, b, inner[(j+1) % len(inner)]))
                j += 1

    uniform_steps = [i*step for i in range(SEGMENTS+1)]
    if cloth_uv:
        # Give the insert its own UV corners while leaving the original
        # garment's atlas coordinates at the welded edge.
        for j, (a, b) in enumerate(loop):
            theta = angle(samples[j])
            row = vertices[a]
            loop[j] = len(vertices), b
            vertices.append((*row[:11], cloth_uv[0]+.023*math.cos(theta),
                             cloth_uv[1]+.019*math.sin(theta), *row[13:]))
            weights.append(weights[a])
    shared = add_ring(uniform, 0, 0, templates, binding=True)
    if crew:
        binding = add_ring(uniform, .005, -.004, templates)
        bridge([a for a, _ in loop], binding, ordered + [TURN], uniform_steps)
        bridge(binding, shared, uniform_steps, uniform_steps)
    else:
        bridge([a for a, _ in loop], shared, ordered + [TURN], uniform_steps)
    if head:
        # The covered skin tapers inwards and ends on the torso. Match the
        # seam weights exactly so the join holds when the head rotates.
        tucked = add_ring(uniform, .001, .030, templates)
        bottom = add_ring(uniform, DEPTH, .032, templates)
        bridge(shared, tucked, uniform_steps, uniform_steps)
        bridge(tucked, bottom, uniform_steps, uniform_steps)
        faces.extend((bottom[0], bottom[i+1], bottom[i]) for i in range(1, SEGMENTS-1))
    else:
        # Turn the fabric edge down into the garment. This lining stays just
        # outside the tapered neck so the only shared edge is the opening.
        inside = add_ring(uniform, .018, .004, templates)
        outside = add_ring(uniform, .018, -.003, templates)
        bridge(shared, inside, uniform_steps, uniform_steps)
        bridge(inside, outside, uniform_steps, uniform_steps)
        bridge(outside, shared, uniform_steps, uniform_steps)
    # Recompute normals at the moved edge and its new faces. UV splits share
    # the same normal contribution, while the rest keeps the source shading.
    edited = {vertices[i][:3] for i, key in enumerate(keys) if head and key in collar_keys}
    edited.update(row[:3] for row in vertices[len(keys):])
    normals = dict.fromkeys(edited, (0., 0., 0.))
    for face in faces:
        p, q, r = (vertices[i][:3] for i in face)
        if not any(point in edited for point in (p,q,r)):
            continue
        u = tuple(b-a for a,b in zip(p,q))
        v = tuple(b-a for a,b in zip(p,r))
        n = (u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0])
        for point in (p,q,r):
            if point in edited:
                normals[point] = tuple(a+b for a,b in zip(normals[point], n))
    for i, row in enumerate(vertices):
        n = normals.get(row[:3])
        if n and (length := math.hypot(*n)) > 1e-8:
            vertices[i] = (*row[:3], *(round(component*127/length) for component in n), *row[6:])
    used = sorted({i for face in faces for i in face})
    ids = {old: new for new, old in enumerate(used)}
    return (screen, b''.join(VERT.pack(*vertices[i]) for i in used),
            b''.join(SKIN.pack(*weights[i]) for i in used),
            b''.join(TRIANGLE.pack(*(ids[i] for i in face)) for face in faces),
            [dict(parts[0], indexCount=3*len(faces))])


def fabric_chart(index, blob, level):
    mid = level[4][0]['material']
    sid = next(m['surface'] for m in index['materials'] if m['id'] == mid)
    surface = next(s for s in index['surfaces'] if s['id'] == sid)
    mip = surface['a'][0]
    size = surface['size']
    image = decode_bc7(blob[mip['offset']:mip['offset']+mip['bytes']], size)
    pixels = image.load()
    candidates = []
    for row in VERT.iter_unpack(level[1]):
        x,y,z = row[:3]
        if not (.085 < abs(x) < .17 and 1.34 < y < 1.51 and z < -.045):
            continue
        u,v = row[11:13]
        if not (.03 < u < .97 and .03 < v < .97):
            continue
        colours = [pixels[round((u+du)*size), round((v+dv)*size)]
                   for du in (-.022, 0, .022) for dv in (-.019, 0, .019)]
        ranges = [max(channel)-min(channel) for channel in zip(*colours)]
        r,g,b,a = colours[4]
        if a > 175 and 19 < max(r,g,b) < 185 and not (r > 110 and r > 1.14*g and g > 1.09*b):
            candidates.append((sum(ranges[:3]) + abs(y-1.41)*120, u, v))
    require(candidates, 'Missing cloth UV chart near the collar')
    return min(candidates)[1:]


def plain_shirt(pack, index, blob, mesh):
    material_id = mesh['lods'][0]['parts'][0]['material']
    surface_id = next(m['surface'] for m in index['materials'] if m['id'] == material_id)
    original = next(s for s in index['surfaces'] if s['id'] == surface_id)
    output = next(s for s in pack.index['surfaces'] if s['id'] == surface_id)
    size = original['size']
    base = original['a'][0]
    image = decode_bc7(blob[base['offset']:base['offset']+base['bytes']], size)
    pixels = image.load()
    for y in range(round(.414*size), round(.476*size)):
        for x in range(round(.458*size), round(.542*size)):
            r, g, b, a = pixels[x,y]
            if g > r*1.09 and b > r*1.09:
                shade = min(52, round(26+.24*r))
                pixels[x,y] = (shade, shade+1, shade+2, a)
    mips = ColourMips(image, ())
    output['a'] = []
    settings = BC7EncSettings.from_profile('alpha_basic')
    for width in (size >> i for i in range(size.bit_length())):
        mip = mips.at(width)
        if width < 4:
            mip = mip.resize((4,4))
        data = compress_blocks_bc7(RGBASurface(mip.tobytes(), mip.width, mip.height), settings)
        output['a'].append(dict(offset=pack.add(data, 256), bytes=len(data)))


def build(directory):
    packs, replaced = [], []
    for path, index, blob in load(directory):
        if not any(m.get('slot') in ('head', 'outfit') for m in index['meshes']):
            continue
        crew = next((m for m in index['meshes'] if m['name'] == 'character/kade'), None)
        if crew:
            material_id = crew['lods'][0]['parts'][0]['material']
            surface_id = next(m['surface'] for m in index['materials'] if m['id'] == material_id)
            source = dict(index, surfaces=[dict(s, a=[]) if s['id'] == surface_id else s
                                           for s in index['surfaces']])
            pack = raw_pack(source, blob)
            plain_shirt(pack, index, blob, crew)
        else:
            pack = raw_pack(index, blob)
        for mesh in index['meshes']:
            meta = {key: value for key, value in mesh.items() if key != 'lods'}
            levels = [lod_stream(level, blob) for level in mesh['lods']]
            if mesh.get('slot') in ('head', 'outfit'):
                print(mesh['name'], flush=True)
                head = mesh['slot'] == 'head'
                cloth_uv = fabric_chart(index, blob, levels[0]) if not head and mesh['bodyType'] == 'f-average' else None
                levels = [patch(level, mesh['bodyType'], head, mesh['name'] == 'character/kade',
                                cloth_uv) for level in levels]
                points = [row[:3] for level in levels for row in VERT.iter_unpack(level[1])]
                meta['min'] = [min(mesh['min'][a], min(p[a] for p in points)) for a in range(3)]
                meta['max'] = [max(mesh['max'][a], max(p[a] for p in points)) for a in range(3)]
            pack.mesh(meta, levels)
        packs.append(pack)
        replaced.append(path.name)
    publish(packs, directory, 'neck-fit', CONTRACT, replace_files=replaced)


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--') + 1]))
