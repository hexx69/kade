import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
from convert import BASE, CONTRACT, Palette, convert, mesh_import, publish, registered
from pack import Pack
from shapes import box

stage, *args = sys.argv[sys.argv.index('--') + 1:]
out = Path('out')
if stage == 'converter':
    registered('tools/assets/build.py')
    pack = Pack()
    palette = Palette(pack, BASE, 'Converter sample ceramic')
    porcelain = palette.add('Glazed ochre', (167, 112, 58), .32)
    sample = box((0, .135, 0), (.29, .27, .16), porcelain, .022)
    convert(pack, 'prop/converter-sample', CONTRACT['MESH_ASSET_BASE'], [[sample]])
    palette.finish()
    publish([pack], out, stage, CONTRACT)
elif stage in ('surfaces','surfaces-block'):
    from surfaces import build
    build(out,block=stage=='surfaces-block')
elif stage == 'props':
    from props import build
    build(out)
elif stage in ('kade', 'people'):
    from characters import build
    build(out, hero=stage == 'kade')
elif stage in ('northbank', 'bracken'):
    from cars import build
    build(out, second=stage == 'bracken')
elif stage in ('rocketbox','rocketbox-crowd'):
    from rocketbox import build
    build(out,crowd=stage=='rocketbox-crowd')
elif stage == 'people-kit':
    from accessories import build as accessories
    from people_kit import build
    build(out,accessories(out))
elif stage == 'review':
    from review import view
    view(*args)
elif stage == 'look-review':
    from review import lineup
    lineup(*args)
elif stage == 'yard-review':
    from review import yard_review
    yard_review()
elif stage == 'motion-review':
    from review import motion_strip
    motion_strip(*args)
elif stage == 'poses':
    from review import poses
    poses(*args)
elif stage == 'import':
    file, registration, definition = args
    definition = json.loads(Path(definition).read_text())
    pack = Pack()
    objects = mesh_import(Path(file), registration, definition['materials'])
    convert(pack, definition['name'], definition['id'], [objects], definition.get('eraMask'),
            definition.get('metres', 1), definition.get('origin'))
    publish([pack], out, 'import', CONTRACT)
else:
    raise ValueError(f'unknown stage {stage}')
