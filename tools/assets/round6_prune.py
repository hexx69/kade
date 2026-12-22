"""Remove the retired Kade head and materials made unreachable by that removal."""
import json
from pathlib import Path
import sys

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from pack import publish, require
from round2 import load

RETIRED = {'character/kade/head', 'character/kade/hair'}


def prune(directory):
    manifest = json.loads((directory / 'index.json').read_text())
    assigned = {part['mesh'] for look in manifest['looks'] for part in look['parts']}
    packs, replaced = [], []
    for path, index, blob in load(directory):
        removed = [mesh for mesh in index['meshes'] if mesh['name'] in RETIRED]
        if not removed:
            continue
        require(all(mesh['id'] not in assigned for mesh in removed), 'Retired head still in use')
        kept = [mesh for mesh in index['meshes'] if mesh['name'] not in RETIRED]
        def materials(meshes):
            return {part['material'] for mesh in meshes for lod in mesh['lods'] for part in lod['parts']}
        retired = materials(removed) - materials(kept)
        rows = [mat for mat in index['materials'] if mat['id'] not in retired]
        remaining = {mat['surface'] for mat in rows}
        unused = {mat['surface'] for mat in index['materials'] if mat['id'] in retired} - remaining
        if kept or rows:
            pack = raw_pack(dict(index, materials=rows,
                                 surfaces=[s for s in index['surfaces'] if s['id'] not in unused]), blob)
            for mesh in kept:
                pack.mesh({k: v for k, v in mesh.items() if k != 'lods'},
                          [lod_stream(lod, blob) for lod in mesh['lods']])
            packs.append(pack)
        replaced.append(path.name)
        print('Retired:', *(mesh['name'] for mesh in removed), 'surfaces:', *unused)
    publish(packs, directory, 'round6-pruned', CONTRACT, replace_files=replaced)


if __name__ == '__main__':
    prune(Path(sys.argv[sys.argv.index('--') + 1]))
