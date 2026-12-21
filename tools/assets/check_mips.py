"""Check every decoded KPK mip and PBR channel independently of renderer loading."""
import json
from pathlib import Path
import sys

import numpy as np
from convert import CONTRACT
from pack import decode_bc7, mip_sizes, read

directory=Path(sys.argv[sys.argv.index('--')+1] if '--' in sys.argv and sys.argv.index('--')+1<len(sys.argv) else 'out')
manifest=json.loads((directory/'index.json').read_text())
failures=[]
total=0
surfaces=0
for p in manifest['packs']:
    path=directory/Path(p['url']).name
    index,blob=read(path.read_bytes(),CONTRACT)
    for surface in index['surfaces']:
        surfaces+=1
        for which in ('a','b'):
            for i,(entry,w) in enumerate(zip(surface[which],mip_sizes(surface['size']))):
                total+=1
                start=entry['offset']
                pixels=np.asarray(decode_bc7(blob[start:start+entry['bytes']],w))
                average=pixels.mean((0,1))
                if i==0:
                    base=average
                delta=average-base
                limit=np.array([16,16,16,24] if which=='a' else [14,14,60,14])
                if np.any(np.abs(delta)>limit) or which=='b' and delta[2]<-15:
                    failures.append((surface['name'],which,i,'mean drift',delta.round(1).tolist()))
                if which=='b':
                    counts=((pixels[:,:,2]<5)&(pixels[:,:,3]<128)).mean()
                    if counts>.01:
                        failures.append((surface['name'],which,i,'zero-roughness nonmetal',round(float(counts),4)))
print(f'{len(manifest["packs"])} packs, {surfaces} surfaces, {total} decoded mips, {len(failures)} failures')
for failure in failures:
    print(*failure)
if failures:
    raise SystemExit(1)
