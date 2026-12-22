"""Set the sequential download order from the opening corner's dependencies."""
import json
from pathlib import Path
import sys

from pack import require
from round2 import load

# Pack installation is sequential. Reserve its first 60 MB for the surfaces,
# player and large silhouettes visible from the initial corner camera.
PLAYER = {'character/kade','character/finn/head','character/finn/hair'}
TERRAIN = {'asphalt_02','pavement_04','red_brick_03','plastered_wall_04'}
DINER = {f'prop/diner-{name}/main' for name in ('counter','stool','booth','pendant')}
APARTMENTS = 'facade/modular-urban-apartments-facade/'


def order(directory):
    path = directory/'index.json'
    manifest = json.loads(path.read_text())
    priority = {}
    for source, index, _ in load(directory):
        names = {mesh['name'] for mesh in index['meshes']}
        surfaces = {row['name'] for row in index['surfaces']}
        if PLAYER & names or TERRAIN & surfaces:
            rank = 0
        elif DINER & names or any(name.startswith(('facade/second-shift/',APARTMENTS+'window-centered-'))
                                  for name in names):
            rank = 1
        elif any(name.startswith((APARTMENTS,'vehicle/','plant/tree-small-02/'))
                 for name in names):
            rank = 2
        elif any(name.startswith(('street/street-lamp-01/','facade/modular-fire-escape/')) for name in names):
            rank = 3
        else:
            rank = 4
        priority[source.name] = rank

    first, later = [], []
    size = 0
    for pack in sorted(manifest['packs'],key=lambda pack:priority[Path(pack['url']).name]):
        rank = priority[Path(pack['url']).name]
        if rank < 4 and size + pack['bytes'] <= 60_000_000:
            first.append(pack)
            size += pack['bytes']
        else:
            require(rank != 0, 'opening player or terrain pack exceeds the startup budget')
            later.append(pack)
    manifest['packs'] = first + later
    total = sum(pack['bytes'] for pack in manifest['packs'])
    require(total <= 210_000_000,'round 6 total budget')
    tmp = path.with_suffix('.round6.tmp')
    tmp.write_text(json.dumps(manifest,indent=2)+'\n')
    tmp.replace(path)
    print(f'Opening {len(first)} packs, {size:,} bytes. Total {total:,} bytes.')


if __name__ == '__main__':
    order(Path(sys.argv[sys.argv.index('--')+1]))
