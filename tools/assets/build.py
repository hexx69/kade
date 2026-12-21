import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))

from convert import CONTRACT, convert, mesh_import, publish
from pack import Pack

stage, *args = sys.argv[sys.argv.index('--') + 1:]
out = Path('out')
if stage in ('surfaces','surfaces-block'):
    from surfaces import build
    build(out,block=stage=='surfaces-block')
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
elif stage == 'match':
    from review import matched_faces
    matched_faces(*args)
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
