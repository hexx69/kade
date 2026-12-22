"""Stage scanned yard and street props at their placement dimensions."""
import itertools
from io import BytesIO
import json
import math
from pathlib import Path
import sys
import struct

import bpy
from mathutils import Matrix
from PIL import Image, ImageDraw

from convert import CONTRACT, convert, game, mesh_import, registered
from kit import gltf, surface_materials
from diner import selected as select_faces
from glb_atlas import islands
from lod_pass import lod_stream
from lod_validate import Geometry, threshold
from pack import Pack, publish, require
from review import load_stage, preview_material, reconstruct, street, texture
from round2 import load
from round4_review import WALL, assets, place
from shapes import clear, mesh as surface_mesh

GRAB_MODELS = {'storm-drain', 'mailbox', 'newspaper-box', 'kettle-grill'}

SPECS = {
    'street/water-manhole-cover/main': ('water_manhole_cover', (.66, .065, .66)),
    'prop/slatted-bench/main': ('modular_street_seating', (1.60, .80, .60)),
    'prop/metal-toolbox/main': ('metal_toolbox', (.49, .25, .25)),
    'prop/old-tyre/main': ('old_tyre', (.64, .64, .22)),
    'street/kerb-inlet/main': ('storm-drain', (.45, .28, .28)),
    'prop/diner-coffee-cup/main': ('CoffeeCart_01', (.10, .09, .08)),
    'street/mailbox/main': ('mailbox', (.53, 1.23, .61)),
    'street/utility-box-02/main': ('utility_box_02', (.92, 1.12, .432)),
    'prop/diner-coffee-machine/main': ('CoffeeCart_01', (.48, .44, .42)),
}


def import_glb(slug, path=None, reset=True):
    if path is None:
        path = Path('sources/grab3d') / slug / (slug + '.glb')
    registered(str(path))
    with path.open('rb') as source:
        header = source.read(20)
        require(header[:4] == b'glTF' and header[16:] == b'JSON', 'invalid GLB header')
        length = struct.unpack_from('<I', header, 12)[0]
        require(0 < length < 8_000_000, 'invalid GLB metadata length')
        document = json.loads(source.read(length))
        require(source.read(8)[4:] == b'BIN\0', 'missing GLB binary chunk')
        payload = source.read()
    import_path = path
    if any(not material.get('name') for material in document['materials']):
        # Make unnamed glTF material indices explicit before Blender assigns
        # its own labels. The original embedded buffers remain byte-identical.
        require(all('uri' not in item for item in document.get('images',[])+document.get('buffers',[])),
                'Unnamed materials require a self-contained GLB')
        for i,material in enumerate(document['materials']):
            material['name'] = f'KPK source material {i}'
        import_path = Path('work/round6-glb')/path.name
        import_path.parent.mkdir(parents=True,exist_ok=True)
        header = json.dumps(document,separators=(',',':')).encode()
        header += b' ' * (-len(header)%4)
        import_path.write_bytes(struct.pack('<4sIII',b'glTF',2,28+len(header)+len(payload),len(header)) + b'JSON' + header
                                + struct.pack('<I4s',len(payload),b'BIN\0') + payload)
    material_ids = {entry['name']: 0 for entry in document['materials']}
    objects = mesh_import(import_path, str(path), material_ids,reset=reset)

    def embedded(entry):
        view = document['bufferViews'][entry['bufferView']]
        offset = view.get('byteOffset', 0)
        return BytesIO(payload[offset:offset+view['byteLength']])

    return document, objects, embedded


def select_objects(name, slug, objects):
    if slug == 'CoffeeCart_01':
        if name.endswith('coffee-cup/main'):
            obj = objects['coffeecart-01-mugs']
            groups = sorted(islands(obj),key=min)
            return [select_faces(obj,set(groups[2]) | set(groups[7]))]
        obj = objects['coffeecart-01-props']
        keep = set()
        for group in islands(obj):
            points = [game(obj.matrix_world @ obj.data.vertices[v].co)
                      for face in group for v in obj.data.polygons[face].vertices]
            if all(.257 < x < .614 and y > 1.05 for x,y,z in points):
                keep.update(group)
        return [select_faces(obj,keep)]
    if slug == 'modular_street_seating':
        names = ('crossbar', 'legs-double', 'legs-single', 'back-support-r',
                 'back-support-l', 'seat', 'seat-back', 'arm-rest-01', 'arm-rest-02')
        return [objects[name] for name in names]
    return list(objects.values())


def dimensions(objects, size):
    points = [game(obj.matrix_world @ p.co) for obj in objects for p in obj.data.vertices]
    spans = [max(p[i] for p in points) - min(p[i] for p in points) for i in range(3)]
    x, y, z = (target / span for target, span in zip(size, spans))
    scale = Matrix.Diagonal((x, z, y, 1))
    for obj in objects:
        obj.matrix_world = scale @ obj.matrix_world
    bpy.context.view_layer.update()


def build(directory, selected):
    manifest = json.loads((directory/'index.json').read_text())
    known = {m['name']: m['id'] for m in manifest['catalog']}
    ids = itertools.count(max(known.values()) + 1)
    taken = {k: set() for k in ('surfaces', 'materials')}
    for _, index, _ in load(directory):
        for k in taken:
            taken[k].update(entry['id'] for entry in index[k])
    start = next(i for i in range(CONTRACT['MATERIAL_ASSET_BASE'], 245)
                 if not taken['materials'].intersection(range(i, i+11)))
    sid = next(i for i in range(300, 65536) if i not in taken['surfaces'])
    a = Image.new('RGBA', (1024, 1024), (42, 38, 33, 255))
    b = Image.new('RGBA', (1024, 1024), (128, 128, 180, 0))
    pack = Pack()
    for i, (name, (slug, size)) in enumerate(SPECS.items()):
        if selected and slug not in selected:
            continue
        embedded = None
        if slug in GRAB_MODELS:
            source = None
            doc, objects, embedded = import_glb(slug)
            if slug in ('mailbox', 'kettle-grill'):
                rotation = Matrix.Rotation(math.pi, 4, 'Z')
                for obj in objects:
                    obj.matrix_world = rotation @ obj.matrix_world
                bpy.context.view_layer.update()
        else:
            source, doc, imported = gltf(slug)
            objects = select_objects(name, slug, imported)
        dimensions(objects, size)
        rect = ((i % 3)*340, (i // 3)*340, 340, 340)
        start = surface_materials(source, doc, objects, pack, start, slug,
                                  shared=(sid, a, b, rect), embedded=embedded)
        for obj in objects:
            obj.data.calc_loop_triangles()
        triangles = sum(len(obj.data.loop_triangles) for obj in objects)
        limits = (4250, 1300, 380)
        ratios = tuple(min(1, target / triangles) for target in limits)
        origin = None
        if slug in ('water_manhole_cover', 'storm-drain'):
            points = [game(obj.matrix_world @ p.co) for obj in objects for p in obj.data.vertices]
            lift = .014 if slug == 'water_manhole_cover' else .004
            origin = (0, max(p[1] for p in points) - lift, 0)
        convert(pack, name, known[name] if name in known else next(ids), [objects],
                ratios=ratios, origin=origin)
        mesh = pack.index['meshes'][-1]
        levels = mesh['lods']
        require(sum(p['indexCount'] for p in levels[0]['parts']) <= 15000, name + ' exceeds LOD0 cap')
        geom = [Geometry(lod_stream(level, pack.blob)) for level in levels]
        for j, level in enumerate(levels[1:], 1):
            level['screen'], error = threshold(mesh, geom[0], geom[j-1], geom[j], levels[j-1]['screen'])
            print(name, j, level['screen'], error, flush=True)
    pack.surface(sid, 'Scanned street and yard props', 1, a, b)
    publish([pack], directory, 'round5-props', CONTRACT)


def pavement(directory):
    mid = CONTRACT['MATERIAL']['PAVEMENT']
    for path, index, blob in load(directory):
        for entry in index['materials']:
            if entry['id'] != mid:
                continue
            surface = next(s for s in index['surfaces'] if s['id'] == entry['surface'])
            layers = []
            for key in ('a', 'b'):
                mip = surface[key][0]
                layers.append(texture(blob[mip['offset']:mip['offset']+mip['bytes']],
                                      surface['size'], key == 'a', f'round5/{path.stem}-{key}'))
            return preview_material(entry, layers, 'Round 5 project pavement'), surface['metres']
    raise ValueError('Pavement surface missing')


def contact(directory):
    output = Path('review/round5')
    output.mkdir(exist_ok=True)
    # Load decoded textures before resetting the scene for each shot.
    init, preview = assets(directory)
    paving, metres = pavement(directory)
    packed = load_stage('round5-props', SPECS.keys(), directory=directory)
    names = packed.keys()
    sheet = Image.new('RGB', (848, 250*len(names)), '#192026')
    label = ImageDraw.Draw(sheet)
    for i, (name, (slug, size)) in enumerate((item for item in SPECS.items() if item[0] in names)):
        clear()
        place(init, preview, WALL, -1.5, 0, 1.05)
        obj = reconstruct(*packed[name])
        y = -.002
        if slug == 'storm-drain':
            obj.location.z = .018
        plane = [(-5, y, -5), (-5, y, 5), (5, y, 5), (5, y, -5)]
        surface_mesh(plane, [(0, 1, 2, 3)], paving, smooth=False,
                     uv=[(x/metres, z/metres) for x, _, z in plane])
        if name.startswith('prop/diner-coffee'):
            obj.location.z = .90
            counter = [(-.44,.897,-.26),(-.44,.897,.39),(.44,.897,.39),(.44,.897,-.26)]
            surface_mesh(counter, [(0,1,2,3)], paving, smooth=False,
                         uv=[(x/metres,z/metres) for x,_,z in counter])
        target = (0, obj.location.z+size[1]*.5, 0)
        eye = (.76, target[1] + .77, -math.sqrt(4 - .76**2 - .77**2))
        filename = f'{name.split(chr(47))[1]}-2m.png'
        street(target, eye, min(46, max(23, 30*max(size))), f'round5/{filename}', night=False,
               width=424, height=226, samples=8, match='late sun', dry_ground=True)
        with Image.open(output/filename) as render:
            sheet.paste(render, (0, i*250))
        ref = Path('work/round5-review') / (slug + '.jpg')
        if ref.exists():
            with Image.open(ref) as photo:
                photo.thumbnail((424, 226), Image.Resampling.LANCZOS)
                sheet.paste(photo, (424 + (424-photo.width)//2, i*250))
        label.text((10, i*250+230), f'{name.split(chr(47))[1]} / packed LOD0 / late sun / 2 m')
        label.text((435, i*250+230), ('Grab3D' if slug in GRAB_MODELS else 'Poly Haven') + ' source')
    sheet.save(output/'yard-and-street.jpg', quality=90)


if __name__ == '__main__':
    action, path, *selected = sys.argv[sys.argv.index('--') + 1:]
    if action == 'build':
        build(Path(path), selected)
    else:
        contact(Path(path))
