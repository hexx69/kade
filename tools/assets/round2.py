"""Build approval-block revisions in isolated copies of the previous manifest."""
import json
from pathlib import Path
import sys

from convert import CONTRACT
from pack import read


def load(directory):
    manifest = json.loads((directory/'index.json').read_text())
    for entry in manifest['packs']:
        path = directory/Path(entry['url']).name
        index, blob = read(path.read_bytes(), CONTRACT)
        yield path, index, blob


def hero(directory):
    from people_kit import build
    accessories = {
        'hat': next(m['id'] for m in catalog(directory) if m['name']=='character/accessory/hat'),
        'watch': next(m['id'] for m in catalog(directory) if m['name']=='character/accessory/watch'),
    }
    build(directory, accessories)


def catalog(directory):
    return json.loads((directory/'index.json').read_text())['catalog']


if __name__ == '__main__':
    action, directory = sys.argv[sys.argv.index('--')+1:]
    if action == 'hero':
        hero(Path(directory))
    elif action == "lod":
        from lod_pass import build
        build(Path(directory))
    elif action == "compact":
        from compact_atlases import build
        build(Path(directory))
    elif action in ("facades", "priority"):
        from facades import build
        build(Path(directory),priority=action=="priority")
    elif action == "diner":
        from diner import build
        build(Path(directory))
    elif action == "sedan":
        from sedan import assemble
        assemble(Path(directory))
    elif action == "street":
        from street_round2 import build
        build(Path(directory))
    elif action == "marks":
        from street_marks import build
        build(Path(directory))
