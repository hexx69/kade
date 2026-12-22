"""Stage scanned yard and street props at their placement dimensions."""
import itertools
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix
from PIL import Image, ImageDraw

from convert import CONTRACT, convert, game
from kit import gltf, surface_materials
from lod_pass import lod_stream
from lod_validate import Geometry, threshold
from pack import Pack, publish, require
from review import load_stage, preview_material, reconstruct, street, texture
from round2 import load
from round4_review import WALL, assets, place
from shapes import clear, mesh as surface_mesh

SPECS = {
    'street/water-manhole-cover/main': ('water_manhole_cover', (.66, .065, .66)),
    'prop/slatted-bench/main': ('modular_street_seating', (1.60, .80, .60)),
    'prop/metal-toolbox/main': ('metal_toolbox', (.49, .25, .25)),
    'prop/old-tyre/main': ('old_tyre', (.64, .64, .22)),
}


def select_objects(slug, objects):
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
    start = next(i for i in range(CONTRACT['MATERIAL_ASSET_BASE'], 253)
                 if not taken['materials'].intersection(range(i, i+4)))
    sid = next(i for i in range(300, 65536) if i not in taken['surfaces'])
    a = Image.new('RGBA', (1024, 1024), (42, 38, 33, 255))
    b = Image.new('RGBA', (1024, 1024), (128, 128, 180, 0))
    pack = Pack()
    for i, (name, (slug, size)) in enumerate(SPECS.items()):
        if selected and slug not in selected:
            continue
        source, doc, objects = gltf(slug)
        objects = select_objects(slug, objects)
        dimensions(objects, size)
        rect = ((i % 2)*512, (i // 2)*512, 512, 512)
        mid = start + i
        require(surface_materials(source, doc, objects, pack, mid, slug,
                                  shared=(sid, a, b, rect)) == mid+1,
                f'{slug}: multi-pass material requires its own slot range')
        for obj in objects:
            obj.data.calc_loop_triangles()
        triangles = sum(len(obj.data.loop_triangles) for obj in objects)
        limits = (4850, 1750, 480)
        ratios = tuple(min(1, target / triangles) for target in limits)
        origin = None
        if slug == 'water_manhole_cover':
            points = [game(obj.matrix_world @ p.co) for obj in objects for p in obj.data.vertices]
            origin = (0, max(p[1] for p in points), 0)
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
    catalog = json.loads((directory/'index.json').read_text())['catalog']
    names = {m['name'] for m in catalog} & SPECS.keys()
    # Load decoded textures before resetting the scene for each shot.
    init, preview = assets(directory)
    paving, metres = pavement(directory)
    packed = load_stage('round5-props', names, directory=directory)
    sheet = Image.new('RGB', (848, 250*len(names)), '#192026')
    label = ImageDraw.Draw(sheet)
    for i, (name, (slug, size)) in enumerate((item for item in SPECS.items() if item[0] in names)):
        clear()
        place(init, preview, WALL, -1.5, 0, 1.05)
        obj = reconstruct(*packed[name])
        y = -.002
        if slug == 'water_manhole_cover':
            # Open a square below the cast rim so its raised lettering stays visible.
            obj.location.z = .011
        plane = [(-5, y, -5), (-5, y, 5), (5, y, 5), (5, y, -5)]
        surface_mesh(plane, [(0, 1, 2, 3)], paving, smooth=False,
                     uv=[(x/metres, z/metres) for x, _, z in plane])
        target = (0, size[1]*.5, 0)
        eye = (.76, target[1] + .77, -math.sqrt(4 - .76**2 - .77**2))
        filename = f'{slug}-2m.png'
        street(target, eye, min(46, max(23, 30*max(size))), f'round5/{filename}', night=False,
               width=424, height=226, samples=8, match='late sun', dry_ground=True)
        with Image.open(output/filename) as render:
            sheet.paste(render, (0, i*250))
        ref = Path('work/round5-review') / (slug + '.jpg')
        if ref.exists():
            with Image.open(ref) as photo:
                photo.thumbnail((424, 226), Image.Resampling.LANCZOS)
                sheet.paste(photo, (424 + (424-photo.width)//2, i*250))
        label.text((10, i*250+230), f'{slug} / packed LOD0 / late sun / 2 m')
        label.text((435, i*250+230), 'Poly Haven source')
    sheet.save(output/'yard-and-street.jpg', quality=90)


if __name__ == '__main__':
    action, path, *selected = sys.argv[sys.argv.index('--') + 1:]
    if action == 'build':
        build(Path(path), selected)
    else:
        contact(Path(path))
