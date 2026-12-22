"""Split the assembled parked sedan from movable parts for the opening."""
import hashlib
import json
from pathlib import Path
import sys

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from pack import publish, require
from round2 import load
from round5_tyres import COVER

BUDGET = 5_000_000


def add_mesh(pack, mesh, blob, replacements=None):
    levels = []
    for lod in mesh['lods']:
        level = lod_stream(lod, blob)
        if replacements:
            level = (*level[:4], [dict(p, material=replacements[p['material']]) for p in level[4]])
        levels.append(level)
    pack.mesh({k: v for k, v in mesh.items() if k != 'lods'}, levels)


def split(directory):
    manifest_path = directory / 'index.json'
    manifest = json.loads(manifest_path.read_text())
    first = [Path(p['url']).name for p in manifest['packs'][:manifest['first']]]
    used_materials, used_surfaces = set(), set()
    sedan = None
    for path, index, blob in load(directory):
        used_materials.update(m['id'] for m in index['materials'])
        used_surfaces.update(s['id'] for s in index['surfaces'])
        if any(m['name'] == COVER for m in index['meshes']):
            sedan = (path.name, index, blob)
    require(sedan is not None, 'Parked sedan missing')
    old, index, blob = sedan
    require(old not in first, 'Expected a late sedan donor pack')
    mesh = next(m for m in index['meshes'] if m['name'] == COVER)
    ids = {p['material'] for lod in mesh['lods'] for p in lod['parts']}
    materials = [m for m in index['materials'] if m['id'] in ids]
    surfaces = {m['surface'] for m in materials}
    opening = raw_pack(dict(index, surfaces=[s for s in index['surfaces'] if s['id'] in surfaces],
                            materials=materials), blob)
    add_mesh(opening, mesh, blob)
    early = opening.bytes()
    require(len(early) <= BUDGET, f'Sedan exceeds opening allowance: {len(early)} bytes')
    early_name = f'opening-sedan-{hashlib.sha256(early).hexdigest()[:16]}.kpk'

    # A KPK is self-contained. Leave the original atlas and material IDs with
    # the parked mesh and give the late movable parts a local copy.
    late_meshes = [m for m in index['meshes'] if m['name'] != COVER]
    late_ids = {p['material'] for m in late_meshes for lod in m['lods'] for p in lod['parts']}
    available = (i for i in range(CONTRACT['MATERIAL_ASSET_BASE'], 256) if i not in used_materials)
    material_map = {i: next(available) if i in ids else i for i in sorted(late_ids)}
    late_materials = [m for m in index['materials'] if m['id'] in late_ids]
    available = (i for i in range(400, 65536) if i not in used_surfaces)
    surface_map = {i: next(available) if i in surfaces else i
                   for i in sorted({m['surface'] for m in late_materials})}
    late = raw_pack(dict(index,
                         surfaces=[dict(s, id=surface_map[s['id']]) for s in index['surfaces']
                                   if s['id'] in surface_map],
                         materials=[dict(m, id=material_map[m['id']], surface=surface_map[m['surface']])
                                    for m in late_materials]), blob)
    for m in late_meshes:
        add_mesh(late, m, blob, material_map)
    publish([early, late], directory, 'opening-sedan', CONTRACT, replace_files=[old])
    result = json.loads(manifest_path.read_text())
    priority = dict(zip(first + [early_name], range(len(first)+1)))
    result['packs'].sort(key=lambda p: priority.get(Path(p['url']).name, len(priority)))
    result['first'] = len(priority)
    pending = manifest_path.with_suffix('.tmp')
    pending.write_text(json.dumps(result, separators=(',', ':')))
    pending.replace(manifest_path)
    print(f'Opening sedan {len(early):,} bytes, first group '
          f'{sum(p["bytes"] for p in result["packs"][:result["first"]]):,} bytes', flush=True)


if __name__ == '__main__':
    split(Path(sys.argv[sys.argv.index('--')+1]))
