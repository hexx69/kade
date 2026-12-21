"""Add the street and yard dressing named in the approval-block layout."""
import itertools
import json
from pathlib import Path
import sys

import bpy
from PIL import Image
from convert import BASE,CONTRACT,convert
from kit import author_sway,gltf,select,stage,surface_materials
from pack import Pack,publish,require
from planned import clean

CLUSTERS=[
    {'boombox':['main'],'old_tyre':['main']},
    {'water_manhole_cover':['main'],'concrete_road_barrier':['main'],'concrete_road_barrier_02':['main']},
    {'modular_metal_gutter':['modular-metal-gutter','modular-metal-gutter-section','modular-metal-gutter-bend',
                            'modular-metal-gutter-corner','modular-metal-gutter-outlet'],
     'modular_pipes':['pipe-100cm-metal','pipe-200cm-metal','pipe-junction-t-metal','pipe-thin-200cm-metal']},
    {'potted_plant_02':['main'],'weed_plant_02':['main']},
]


def build(out):
    planned=json.loads((out/'planned.json').read_text())
    manifest=json.loads((out/'index.json').read_text())
    existing={row['name']:row['id'] for row in manifest['catalog']}
    next_id=CONTRACT['MESH_ASSET_BASE']+400
    mid=BASE+132
    packs=[]
    for source_group in CLUSTERS:
        pack=Pack()
        a=Image.new('RGBA',(1024,1024),(70,60,48,255))
        b=Image.new('RGBA',(1024,1024),(128,128,172,0))
        sid=mid
        for i,(slug,desired) in enumerate(source_group.items()):
            directory,doc,objects=gltf(slug)
            rows=[r for r in planned if '/'+clean(slug)+'/' in r['name'] and r['name'].rsplit('/',1)[1] in desired]
            require(len(rows)==len(desired),f'unmeasured dressing pieces: {slug}')
            pieces=[(row,select(row['name'].rsplit('/',1)[1],objects,slug)) for row in rows]
            used=list(dict.fromkeys(itertools.chain.from_iterable(meshes for _,meshes in pieces)))
            author_sway(used,slug)
            h=1024//len(source_group)
            mid=surface_materials(directory,doc,used,pack,mid,slug,(sid,a,b,(0,i*h,1024,h)))
            require(mid<BASE+160,'dressing material slots exhausted')
            for row,mesh in pieces:
                name=row['name']
                convert(pack,name,existing.get(name,next_id),[mesh],origin=row['pivot'])
                next_id+=1
        pack.surface(sid,'Approval-block street and yard dressing',1,a,b)
        packs.append(pack)
    publish(packs,out,'polyhaven-dressing',CONTRACT)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    if args==['stage']:
        stage(list(itertools.chain.from_iterable(CLUSTERS)))
    else:
        build(Path('out'))
