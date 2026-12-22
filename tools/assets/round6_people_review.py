"""Matched late-sun comparisons, with the camera two metres from each model."""
import math
import json
from pathlib import Path
import sys

import bpy
from PIL import Image, ImageDraw, ImageOps

from people_kit import source_actor
from review import load_stage, parity_materials, reconstruct, street
from rocketbox import AVATARS, CROWD
from round6_outfits import OUTFITS

OLD = {2:'mira',3:'ada',4:'bea',5:'cleo',6:'dara',7:'edy'}
WIDTH, HEIGHT = 218, 298


def contact(directory, group):
    report = Path('review/round6')
    report.mkdir(parents=True,exist_ok=True)
    manifest = json.loads((directory/'index.json').read_text())
    catalog = {row['id']:row for row in manifest['catalog']}
    sources = {short:source for source,_,short in AVATARS+CROWD}
    ids = OUTFITS if group == 'outfits' else OLD
    looks = {r['look']:r for r in manifest['looks']}
    cols = 3
    sheet = Image.new('RGB',(2*WIDTH*cols,(HEIGHT+24)*math.ceil(len(ids)/cols)),'#222933')
    draw = ImageDraw.Draw(sheet)
    for i,look_id in enumerate(ids):
        look = looks[look_id]
        rows = [(part,catalog[part['mesh']]) for part in look['parts']]
        rows = [(part,m) for part,m in rows if m['slot'] != 'accessory']
        source_name = OUTFITS[look_id][0] if group=='outfits' else sources[OLD[look_id]]
        source,textures = source_actor(source_name)
        for obj in bpy.context.scene.objects:
            obj.hide_render = obj != source
        prefix = next(textures.glob('*_body_color.tga')).name.split('_')[0]
        picture = Path('work/round6-avatars')/f'{source_name}.png'
        use_picture = any(not (textures / f'{prefix}_{mat.name.rsplit("_",1)[-1]}_color.tga').exists()
                          for mat in source.data.materials)
        if not use_picture:
            parity_materials(source,textures,prefix)
        packed = load_stage(None,{m['name'] for _,m in rows},directory=directory)
        meshes = [reconstruct(*packed[m['name']],tint=part['tint']) for part,m in rows]
        for mesh in meshes:
            mesh.hide_render = True
        y, fov = (.90, 49) if group=='outfits' else (1.44, 21)
        angle = math.radians(13)
        location = (2*math.sin(angle), y+.045, -2*math.cos(angle))
        name = f'{group}-{look_id:02d}'
        if use_picture:
            with Image.open(picture) as image:
                photo = ImageOps.contain(image.convert('RGB'),(WIDTH,HEIGHT))
                tile = Image.new('RGB',(WIDTH,HEIGHT),'#222933')
                tile.paste(photo,((WIDTH-photo.width)//2,(HEIGHT-photo.height)//2))
                tile.save(report/f'{name}-source.png')
            source.hide_render = True
            for mesh in meshes:
                mesh.hide_render = False
        street((0,y,0), location, fov, f'round6/{name}-{"pack" if use_picture else "source"}.png',
               night=False,width=WIDTH,height=HEIGHT,samples=6,match='late sun',
               dry_ground=True,readable_fill=True)
        source.hide_render = True
        for mesh in meshes:
            mesh.hide_render = False
        if not use_picture:
            bpy.context.scene.render.filepath = str(report/f'{name}-pack.png')
            bpy.ops.render.render(write_still=True)
        x,y = i%cols*2*WIDTH,i//cols*(HEIGHT+24)
        for j, side in enumerate(('source','pack')):
            with Image.open(report/f'{name}-{side}.png') as image:
                sheet.paste(image,(x+j*WIDTH,y))
        draw.text((x+5,y+HEIGHT+3),f'{look_id:02d} SOURCE / PACK   {look["name"]}',fill='white')
    sheet.save(report/f'{group}.jpg',quality=92)


if __name__ == '__main__':
    directory, group = sys.argv[sys.argv.index('--')+1:]
    contact(Path(directory),group)
