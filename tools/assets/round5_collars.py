"""Retain source silhouette detail where a coarse neck level opens under motion."""
import sys
from pathlib import Path

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from pack import publish
from round2 import load

COLLARS = {'character/ada', 'character/bea/head'}


def repair(directory):
    packs, replaced = [], []
    for path, index, blob in load(directory):
        if not any(mesh['name'] in COLLARS for mesh in index['meshes']):
            continue
        pack = raw_pack(index, blob)
        for mesh in index['meshes']:
            levels = [lod_stream(level, blob) for level in mesh['lods']]
            if mesh['name'] in COLLARS:
                # These source charts have very small overlapping pieces beside
                # the seam. Stop simplification at the last intact level.
                levels[-1] = (levels[-1][0], *levels[-2][1:])
            pack.mesh({key: value for key, value in mesh.items() if key != 'lods'}, levels)
        packs.append(pack)
        replaced.append(path.name)
    publish(packs, directory, 'round5-collars', CONTRACT, replace_files=replaced)


if __name__ == '__main__':
    repair(Path(sys.argv[sys.argv.index('--') + 1]))
