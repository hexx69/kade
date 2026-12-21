"""Write the in-game credit list for the assets in the active manifest."""
import json
import os
from pathlib import Path

out=Path('out')
register=Path(os.environ['KADE_REGISTER']).read_text().split('## Register',1)[1]
manifest=json.loads((out/'index.json').read_text())
slugs={m['name'].split('/')[1] for m in manifest['catalog'] if m['category']!='character'}
slugs.update(('asphalt-02','pavement-04','brick-wall-04','concrete','worn-plaster-wall','fishermans-hat','digital-wrist-watch'))
if any(m['name'].startswith('decal/') for m in manifest['catalog']):
    slugs.update(('cracked-concrete','leaf-scattered-gravel'))
rows={}
for line in register.splitlines():
    if not line.startswith('| sources/'):
        continue
    _,file,src,author,license,date,_=(x.strip() for x in line.split('|'))
    if 'sources/rocketbox/' in file:
        if not any('/rocketbox-' in p['url'] for p in manifest['packs']):
            continue
        name='Microsoft Rocketbox avatars, animal and motion capture'
        src='https://github.com/microsoft/Microsoft-Rocketbox'
        notice='/packs/ROCKETBOX-LICENSE.md'
    else:
        name=Path(file).parts[2]
        if name.replace('_','-') not in slugs and not (
                '/ambientcg/' in file and any(m['name'].startswith('decal/') for m in manifest['catalog'])):
            continue
        notice=None
    label=name.replace('_',' ')
    item=dict(name=label,author=author,license=license,source=src)
    if notice:
        item['notice']=notice
    rows[label]=item
pending=out/'credits.tmp'
pending.write_text(json.dumps({'items':sorted(rows.values(),key=lambda row:row['name'].lower())},indent=2)+'\n')
pending.replace(out/'credits.json')
print(f'{len(rows)} credits for in-game display')
