"""Transfer the licensed old tyre scan to the sedan's existing wheel geometry."""
import math
from pathlib import Path
import sys

from PIL import Image, ImageDraw
from mathutils import Vector, geometry
from mathutils.bvhtree import BVHTree

from convert import CONTRACT, game, snorm
from kit import gltf
from lod_pass import lod_stream, raw_pack
from mips import ColourMips, MaterialMips, decode_bc7
from pack import VERT
from pack import publish, require
from neck_fit import TRIANGLE
from round2 import load
from round5_shirt import encode
from review import load_stage, reconstruct, street
from shapes import clear

REGION = (772, 876, 1016, 1016)
COVER = 'vehicle/1970s-sedan'


def scan_strip():
    """Sample the same tilted wear and shallow stamp gradients as the yard scan."""
    _, _, objects = gltf('old_tyre')
    obj = max(objects.values(), key=lambda item: len(item.data.vertices))
    obj.data.calc_loop_triangles()
    p = [Vector(game(obj.matrix_world @ v.co)) for v in obj.data.vertices]
    faces = obj.data.loop_triangles
    bvh = BVHTree.FromPolygons(p, [tuple(t.vertices) for t in faces], all_triangles=True)
    uv = obj.data.uv_layers.active.data
    center = Vector([.5*(min(v[i] for v in p)+max(v[i] for v in p)) for i in range(3)])
    r = max(math.hypot(v.x-center.x, v.y-center.y) for v in p)
    half = max(abs(v.z-center.z) for v in p)
    folder = Path('sources/polyhaven/old_tyre/textures')
    from convert import registered
    files = [next(folder.glob(f'*_{key}_1k.*')) for key in ('diff', 'arm')]
    for file in files:
        registered(str(file))
    rgb, orm = [Image.open(file).convert('RGB') for file in files]
    x0, y0, x1, y1 = REGION
    w, h = x1-x0, y1-y0
    diffuse, surface = Image.new('RGBA', (w,h)), Image.new('RGBA', (w,h))
    for y in range(h):
        v = y/(h-1)
        for x in range(w):
            angle = math.tau*x/(w-1)
            radial = Vector((math.cos(angle), math.sin(angle), 0))
            if .33 <= v <= .67:
                axial = (v-.5)/.17*half*.83
                origin = center + radial*(r + .03) + Vector((0, 0, axial))
                direction = -radial
            else:
                outer = v > .67
                t = (1-v)/.33 if outer else v/.33
                radius = r*(.67 + .31*t)
                direction = Vector((0, 0, -1 if outer else 1))
                origin = center + radial*radius - direction*(half + .02)
            hit, _, face_id, _ = bvh.ray_cast(origin, direction)
            if hit is None:
                hit, _, face_id, _ = bvh.find_nearest(origin + .03*direction)
            triangle = faces[face_id]
            corners = [p[i] for i in triangle.vertices]
            texcoords = [Vector((*uv[loop].uv, 0)) for loop in triangle.loops]
            texel = geometry.barycentric_transform(hit, *corners, *texcoords)
            sx = int((texel.x%1)*rgb.width)
            sy = min(rgb.height-1, int((1-texel.y%1)*rgb.height))
            sr, sg, sb = rgb.getpixel((sx, sy))
            _, roughness, _ = orm.getpixel((sx, sy))
            diffuse.putpixel((x, y), (round(sr*.90), round(sg*.90), round(sb*.90), 255))
            # Directional tread is shallow. The scan's roughness supplies the
            # visible scuffs while the cross grooves break thin highlights.
            tread = .33 <= v <= .67
            ridge = math.sin(angle*42 + abs(v-.5)*35) if tread else .18*math.sin(v*370)
            surface.putpixel((x, y), (round(128+23*ridge), 128,
                                      max(155,min(231,roughness)), 0))
    return diffuse, surface


def tyre_uv(row, centre):
    dx, y, z = (row[i]-centre[i] for i in range(3))
    radius = math.hypot(y,z)
    angle = math.atan2(z,y)
    normal = Vector(row[3:6]).normalized()
    tangent = Vector((0,-math.sin(angle),math.cos(angle)))
    tangent = (tangent - normal * tangent.dot(normal)).normalized()
    if radius > .311 and abs(normal.x) < .68:
        v = .5 + max(-1,min(1,dx/.105))*.16
        sign = -1
    else:
        span = max(0,min(1,(radius-.205)/.125))
        v = 1 - .33*span if dx > 0 else .33*span
        sign = 1
    return (angle/math.tau)%1, v, tangent, sign


def apply(level, name):
    screen, vertices, skin, faces, parts = level
    rows = list(VERT.iter_unpack(vertices))
    faces = list(TRIANGLE.iter_unpack(faces))
    baked = list(rows)
    seams = {}
    for i, face in enumerate(faces):
        samples = [rows[v] for v in face]
        if not all(abs(row[11]*1024-791) < .01 and abs(row[12]*1024-557) < .01
                   for row in samples):
            continue
        x, y, z = [sum(p[a] for p in samples)/3 for a in range(3)]
        if name == COVER:
            if abs(x) < .69 or y > .70 or abs(z) < 1:
                continue
            centre = (math.copysign(.82,x), .34, -1.713 if z < 0 else 1.367)
        else:
            centre = (0, .33, 0)
        uv = [tyre_uv(row, centre) for row in samples]
        crosses = max(v[0] for v in uv) - min(v[0] for v in uv) > .5
        edited = []
        for vertex, (u,v,tangent,sign) in zip(face, uv):
            # Keep the seam on the wrapped edge of the rubber chart.
            shift = crosses and u > .5
            key = vertex, shift
            if key not in seams:
                row = rows[vertex]
                if crosses:
                    u = 0 if shift else u
                x0,y0,x1,y1 = REGION
                packed = (*row[:7], *(snorm(c) for c in tangent), sign*127,
                          (x0+2+u*(x1-x0-4))/1024, (y0+2+v*(y1-y0-4))/1024, *row[13:])
                if not any(packed[7:10]):
                    packed = (*packed[:7], *row[7:11], *packed[11:])
                seams[key] = len(baked)
                baked.append(packed)
            edited.append(seams[key])
        faces[i] = edited
    remap = {old: new for new, old in enumerate(sorted({v for face in faces for v in face}))}
    return (screen, b''.join(VERT.pack(*baked[i]) for i in remap), skin,
            b''.join(TRIANGLE.pack(*(remap[i] for i in face)) for face in faces), parts)


def patch(directory):
    for path, index, blob in load(directory):
        if not any(m['name'] == COVER for m in index['meshes']):
            continue
        surface_id = 246
        surface = next(row for row in index['surfaces'] if row['id'] == surface_id)
        require(surface['size'] == 1024, 'sedan UV chart is not compatible')
        a, b = [decode_bc7(blob[m['offset']:m['offset']+m['bytes']], 1024)
                for key in ('a', 'b') if (m := surface[key][0])]
        for image, tile in zip((a,b),scan_strip()):
            image.paste(tile, REGION[:2])
        pack = raw_pack(dict(index, surfaces=[dict(row, a=[], b=[]) if row['id'] == surface_id else row
                                              for row in index['surfaces']]), blob)
        new = next(row for row in pack.index['surfaces'] if row['id'] == surface_id)
        new['a'] = encode(pack, a, ColourMips(a, ()))
        new['b'] = encode(pack, b, MaterialMips(b))
        for mesh in index['meshes']:
            levels = [lod_stream(level, blob) for level in mesh['lods']]
            if mesh['name'] == COVER or mesh['name'].startswith(COVER+'/wheel-'):
                levels = [apply(level,mesh['name']) if i<3 else level for i,level in enumerate(levels)]
            pack.mesh({k:v for k,v in mesh.items() if k!='lods'},levels)
        publish([pack],directory,'round5-tyres',CONTRACT,replace_files=[path.name])
        return
    raise ValueError('Sedan pack missing')


def contact(before, after):
    folder = Path('review/round5')
    folder.mkdir(exist_ok=True)
    names = (COVER, COVER+'/wheel-fl')
    w, h = 432, 315
    sheet = Image.new('RGB', (w*2, 2*(h+20)), '#192026')
    caption = ImageDraw.Draw(sheet)
    for column, directory in enumerate((before, after)):
        models = load_stage(None, set(names), directory=directory)
        for row, name in enumerate(names):
            clear()
            reconstruct(*models[name])
            standalone = name != COVER
            label = 'wheel' if standalone else 'parked sedan'
            target = (0,.33,0) if standalone else (.92,.35,-1.71)
            position = (.94,.66,-1.73) if standalone else (2.47,.60,-2.94)
            file = f'tyres-{column}-{row}.png'
            street(target,position,24,f'round5/{file}',night=False,width=w,height=h,
                   samples=13,match='late sun',dry_ground=True)
            x, y = column*w, row*(h+20)
            with Image.open(folder/file) as image:
                sheet.paste(image, (x,y))
            caption.text((x+7,y+h+4), f'{("Current", "Edited")[column]} / {label} / 2 m')
    sheet.save(folder/'sedan-tyres.jpg',quality=92)


if __name__ == '__main__':
    action, *paths = sys.argv[sys.argv.index('--') + 1:]
    (patch if action == 'patch' else contact)(*(Path(path) for path in paths))
