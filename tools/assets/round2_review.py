"""Neutral-light comparisons of revisions at a fixed camera and pose."""
import json
import math
from pathlib import Path
import sys

import bpy
from PIL import Image, ImageDraw
from convert import blender
from review import REVIEW, aim, comparison_setup, load_stage, reconstruct
from shapes import clear


def camera_scene(location, target, angle, width=560, height=480):
    scene, camera = comparison_setup()
    scene.cycles.samples = 8
    scene.render.resolution_x, scene.render.resolution_y = width,height
    camera.location = blender(location)
    camera.data.angle_y = math.radians(angle)
    aim(camera,target)
    return scene


def save(scene, name):
    scene.render.filepath = str(REVIEW/f'{name}.png')
    bpy.ops.render.render(write_still=True)
    with Image.open(scene.render.filepath) as image:
        return image.convert('RGB')


def sheet(columns, name):
    width,height = columns[0][1].size
    image = Image.new('RGB',(len(columns)*width,height+25),(25,25,25))
    draw = ImageDraw.Draw(image)
    for i,(label,view) in enumerate(columns):
        image.paste(view,(width*i,0))
        draw.text((width*i+8,height+6),label,fill=(243,237,226))
    image.save(REVIEW/f'{name}.png')


def hero(before, after):
    columns = []
    for stage,label in ((before,'Previous Kade'),(after,'Finn head, refinished Kade clothing')):
        clear()
        manifest = json.loads((stage/'index.json').read_text())
        look = next(recipe for recipe in manifest['looks'] if recipe['look']==1)
        ids = {item['mesh'] for item in look['parts']}
        names = {item['name'] for item in manifest['catalog'] if item['id'] in ids}
        assets = load_stage('rocketbox-kit', names, parity=True, directory=stage)
        for entry in assets.values():
            reconstruct(*entry)
        scene = camera_scene((.35,1.48,-1.56),(0,1.40,0),26)
        columns.append((label,save(scene, f'round2-hero-{len(columns)}')))
    sheet(columns, 'round2-kade-before-after')

def facade(before,after):
    from facades import PREFIX
    from pack import read
    from review import preview_material, texture
    name=PREFIX+'wall-window-centered-large-01'
    window=PREFIX+'window-centered-large-01'
    columns=[]
    for directory,suffix,label in [
        (before,'','Licensed source finish'),
        (after,'','Scanned red brick'),
        (after,'@cream-brick','Peeling cream brick'),
        (after,'@stained-plaster','Stained plaster'),
    ]:
        clear()
        stage='polyhaven-block' if directory==before else None
        assets=load_stage(stage,{name+suffix,window},directory=directory)
        definition,blob,materials=assets[name+suffix]
        material_slots=dict(materials)
        metres={}
        manifest=json.loads((directory/'index.json').read_text())
        for entry in manifest['packs']:
            if not Path(entry['url']).name.startswith(('surfaces-','round2-facades-')):
                continue
            file=directory/Path(entry['url']).name
            index,data=read(file.read_bytes(),__import__('convert').CONTRACT)
            for mat in index['materials']:
                if mat['mapping']!='world':
                    continue
                surface=next(s for s in index['surfaces'] if s['id']==mat['surface'])
                maps=[texture(data[m['offset']:m['offset']+m['bytes']],surface['size'],key=='a',
                              f'{file.stem}-{surface["id"]}-{key}')
                      for key in ('a','b') if (m:=surface[key][0])]
                material_slots[mat['id']]=preview_material(mat,maps,mat['name'] if 'name' in mat else surface['name'])
                metres[mat['id']]=surface['metres']
        wall=reconstruct(definition,blob,material_slots)
        mid=definition['lods'][0]['parts'][0]['material']
        if mid in metres:
            for loop in wall.data.loops:
                p=wall.data.vertices[loop.vertex_index].co
                wall.data.uv_layers.active.data[loop.index].uv=(p.x/metres[mid],p.z/metres[mid])
        reconstruct(*assets[window])
        scene=camera_scene((2.10,1.43,-4.0),(1.50,1.45,0.0),49,width=420,height=460)
        columns.append((label,save(scene,f'round2-facade-{len(columns)}')))
    sheet(columns,'round2-facade-source-and-finishes')


def diner(before,after):
    from glb_atlas import source
    entries=[
        ('diner-counter','prop/diner-counter/main',(1.9,1.63,-3.7),(0,.57,0),38),
        ('diner-booth','prop/diner-booth/main',(1.5,1.67,-3.2),(0,.65,0),36),
    ]
    for slug,name,location,target,fov in entries:
        source(slug)
        scene=camera_scene(location,target,fov,width=455,height=360)
        raw=save(scene,f'round2-{slug}-source')
        clear()
        actual=load_stage(None,{name},directory=after)[name]
        reconstruct(*actual)
        scene=camera_scene(location,target,fov,width=455,height=360)
        packed=save(scene,f'round2-{slug}-packed')
        sheet([('Licensed source',raw),('Second Shift KPK',packed)],f'round2-{slug}-comparison')
    clear()
    names={'facade/second-shift/'+name for name in ('awning','corner-entry','second-shift-sign','window-bay')}
    names|={'prop/diner-'+name+'/main' for name in ('booth','counter','pendant','stool')}
    assets=load_stage(None,names,directory=after)
    modules={
        'facade/second-shift/window-bay':(-1.61,.45,0),
        'facade/second-shift/corner-entry':(.44,0,0),
        'facade/second-shift/awning':(-.6,2.8,0),
        'facade/second-shift/second-shift-sign':(-.67,3.09,0),
        'prop/diner-booth/main':(-1.60,0,.95),
        'prop/diner-counter/main':(1.64,0,1.90),
        'prop/diner-stool/main':(1.50,0,1.25),
        'prop/diner-pendant/main':(-1.54,1.70,.90),
    }
    for name,placement in modules.items():
        reconstruct(*assets[name]).location=blender(placement)
    scene=camera_scene((2.30,2.17,-7.78),(-.6,1.7,.25),39,width=850,height=570)
    save(scene,'round2-second-shift-kit')


def sedan(before,after):
    from glb_atlas import source
    from mathutils import Matrix
    objects=source('1970s-sedan')
    rot=Matrix.Rotation(math.pi,4,'Z')
    transforms={o:o.matrix_world.copy() for o in objects}
    for obj,mat in transforms.items():
        obj.matrix_world=rot@mat
    location=(3.65,1.85,-5.35)
    target=(0,.72,0)
    scene=camera_scene(location,target,44,width=760,height=480)
    raw=save(scene,'round2-sedan-source')
    clear()
    asset=load_stage('round2-sedan',{'vehicle/1970s-sedan'},directory=after)
    reconstruct(*asset['vehicle/1970s-sedan'])
    scene=camera_scene(location,target,44,width=760,height=480)
    packed=save(scene,'round2-sedan-packed')
    sheet([('Grab3D GLB',raw),('KPK finish',packed)],'round2-sedan-comparison')


def recovery(before,after):
    from motion import BY_ID,load
    from review import captured_pose
    takes=load(before.read_bytes())
    asset_names={'character/kade','character/finn/head','character/finn/hair'}
    assets=load_stage(None,asset_names,directory=after)
    cells=[]
    for clip,_,_,_,frames in takes:
        label=BY_ID[clip]
        if label not in ('GET_UP_FRONT','GET_UP_BACK','LEAN'):
            continue
        row=[]
        for n in (0,10,23,40,len(frames)-1):
            clear()
            for entry in assets.values():
                reconstruct(*entry,pose=captured_pose(frames[n]))
            scene=camera_scene((2.25,1.28,-2.09),(0,.76,0),44,width=210,height=200)
            row.append(save(scene,f'round2-motion-{label.lower()}-{n}'))
        cells.append((label,row))
    result=Image.new('RGB',(1050,225*len(cells)),(30,30,30))
    draw=ImageDraw.Draw(result)
    for i,(title,pictures) in enumerate(cells):
        for j,picture in enumerate(pictures):
            result.paste(picture,(210*j,225*i))
        draw.text((8,225*i+204),title,fill=(238,234,224))
    result.save(REVIEW/'round2-recovery-strip.png')


if __name__ == '__main__':
    action,before,after = sys.argv[sys.argv.index('--')+1:]
    if action == 'hero':
        hero(Path(before),Path(after))
    elif action == 'facades':
        facade(Path(before),Path(after))
    elif action == 'diner':
        diner(Path(before),Path(after))
    elif action == 'sedan':
        sedan(Path(before),Path(after))
    elif action == 'recovery':
        recovery(Path(before),Path(after))
