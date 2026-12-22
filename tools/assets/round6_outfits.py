"""Convert additional Rocketbox everyday outfits into the current shared kit."""
import itertools
import json
from pathlib import Path
import sys

import bpy

from convert import CONTRACT, ERA, convert
from lod_pass import lod_stream
from neck_fit import patch
from pack import Pack, VERT
from pack import publish, require
from people_kit import atlas_layers, cut, source_actor
from round2 import load
from round5_cast import appearance
from round6_collars import available, head_colour, insert

# The female matching-source choices keep their original complexion on hands.
OUTFITS = {
    13: ('Male_Adult_14', 'Grey overshirt and khakis'),
    14: ('Female_Adult_13', 'Grey fitted work shirt'),
    15: ('Female_Adult_01', 'Pink short-sleeve blouse'),
    16: ('Female_Adult_02', 'Cream cardigan and skirt'),
    17: ('Female_Adult_03', 'Purple sleeveless shirt'),
    18: ('Female_Adult_05', 'Pink blazer and jeans'),
    19: ('Female_Adult_12', 'Dark zip hoodie and shorts'),
    20: ('Female_Adult_15', 'Slate top and long skirt'),
    21: ('Delivery_Male_01', 'Delivery work flannel'),
    22: ('Male_Adult_08', 'Blue work shirt'),
    23: ('Male_Adult_09', 'Dark tee and work jeans'),
    24: ('Male_Adult_11', 'Charcoal button-up and jeans'),
}


def build(directory):
    manifest = json.loads((directory/'index.json').read_text())
    previous = list(load(directory))
    mats = available(previous,'materials',CONTRACT['MATERIAL_ASSET_BASE'],256)
    surfaces = available(previous,'surfaces',400,65536)
    by_id = {mesh['id']:(entry, mesh) for entry in previous for mesh in entry[1]['meshes']}
    ids = itertools.count(max(by_id)+1)
    packs = []
    planned = []
    looks = {row['look']:row for row in manifest['looks']}
    items = list(OUTFITS.items())
    for start in range(0,len(items),4):
        pack, atlas, sid = Pack(), atlas_layers(), next(surfaces)
        skin_mid = next(mats)
        pack.material(skin_mid,sid,kind='skin')
        for i,(look_id,(source,label)) in enumerate(items[start:start+4]):
            obj, textures = source_actor(source)
            look = looks[look_id]
            parts = [(p,by_id[p['mesh']]) for p in look['parts']]
            outfit = next(p for p,(_,m) in parts if m['slot']=='outfit')
            head = next(entry for _,entry in parts if entry[1]['slot']=='head')
            frame = head[1]['bodyType']
            body = cut(obj,'body',frame)
            require(body,source+' missing body')
            prefix = next(textures.glob('*_body_color.tga')).name.split('_')[0]
            cloth_mid = next(mats)
            pack.material(cloth_mid,sid,kind='cloth',tintable=True)
            x,y = (i%2)*512,(i//2)*512
            appearance(pack,body,atlas,cloth_mid,(x+4,y+4,504,461),textures,prefix,'body')
            atlas[0].paste((*head_colour(*head),255),(x,y+472,x+512,y+512))
            atlas[1].paste((128,128,147,0),(x,y+472,x+512,y+512))
            name = 'character/outfit-' + source.lower().replace('_adult','').replace('_','-')
            mesh_id = next(ids)
            temp = Pack()
            bpy.context.view_layer.update()
            convert(temp,name,mesh_id,[[body]],ERA['PRESENT'],origin=(0,0,0),
                    ratios=(1,.54,.24),metadata=dict(slot='outfit',bodyType=frame))
            mesh = temp.index['meshes'][0]
            levels = []
            for lod in mesh.pop('lods'):
                raw = lod_stream(lod,temp.blob)
                try:
                    level = patch(raw,frame,False,False,min_area=.0025)
                    if frame == 'f-average':
                        level = insert(level,frame,skin_mid,((x+32)/1024,(y+480)/1024,448/1024,24/1024))
                except ValueError as error:
                    if str(error) not in ('Missing collar boundary','Collar boundary is too small'):
                        raise ValueError(f'{source}: {error}') from error
                    print(source, raw[0], 'has no open collar ring', flush=True)
                    level = (raw[0],*levels[-1][1:]) if levels else raw
                levels.append(level)
            points = [row[:3] for level in levels for row in VERT.iter_unpack(level[1])]
            mesh['min'] = [min(p[a] for p in points) for a in range(3)]
            mesh['max'] = [max(p[a] for p in points) for a in range(3)]
            pack.mesh(mesh,levels)
            outfit.update(mesh=mesh_id,tint=0xffffffff)
            look['name'] = label
            planned.append(dict(name=name,category='character',min=mesh['min'],max=mesh['max'],
                                pivot=[0,0,0],status='planned'))
            print(look_id, name, mesh_id, flush=True)
        pack.surface(sid,'Rocketbox everyday garments',1,*atlas)
        packs.append(pack)
    plan_path = directory/'planned.json'
    existing = json.loads(plan_path.read_text())
    require(not {m['name'] for m in existing}.intersection(m['name'] for m in planned),
            'Clothing names already in the plan')
    plan_path.write_text(json.dumps(existing+planned,indent=2)+'\n')
    publish(packs,directory,'round6-outfits',CONTRACT,looks=list(looks.values()))


if __name__ == '__main__':
    build(Path(sys.argv[sys.argv.index('--')+1]))
