"""Hold new assets back after review without renumbering any retained item."""
import json
from pathlib import Path
import sys

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from pack import publish, require
from round2 import load
from round6_order import order


def hold(directory, baseline, names):
    manifest=json.loads((directory/'index.json').read_text())
    prior=json.loads((baseline/'index.json').read_text())
    retired={m['id'] for m in manifest['catalog'] if m['name'] in names}
    require(len(retired)==len(names),'Missing hold-back candidate')
    replacements={look['look']:look for look in prior['looks']}
    looks=[replacements[look['look']] if any(p['mesh'] in retired for p in look['parts']) else look
           for look in manifest['looks']]
    packs,replaced=[],[]
    for path,index,blob in load(directory):
        matches=[mesh for mesh in index['meshes'] if mesh['id'] in retired]
        if not matches:
            continue
        remaining=[m for m in index['meshes'] if m['id'] not in retired]
        if remaining:
            mats={p['material'] for m in remaining for lod in m['lods'] for p in lod['parts']}
            materials=[m for m in index['materials'] if m['id'] in mats]
            surfaces={m['surface'] for m in materials}
            pack=raw_pack(dict(index,materials=materials,
                               surfaces=[s for s in index['surfaces'] if s['id'] in surfaces]),blob)
            for mesh in remaining:
                pack.mesh({k:v for k,v in mesh.items() if k!='lods'},
                          [lod_stream(lod,blob) for lod in mesh['lods']])
            packs.append(pack)
        replaced.append(path.name)
    stage='round6-held-'+'-'.join(str(i) for i in sorted(retired))
    publish(packs,directory,stage,CONTRACT,looks=looks,replace_files=replaced)
    plan_path=directory/'planned.json'
    if plan_path.exists():
        original_plan=baseline/'planned.json'
        keep={row['name'] for row in json.loads(original_plan.read_text())} if original_plan.exists() else set()
        planned=[row for row in json.loads(plan_path.read_text()) if row['name'] not in names or row['name'] in keep]
        tmp=plan_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(planned,indent=2)+'\n')
        tmp.replace(plan_path)
    order(directory)


if __name__ == '__main__':
    directory,baseline,*names=sys.argv[sys.argv.index('--')+1:]
    hold(Path(directory),Path(baseline),set(names))
