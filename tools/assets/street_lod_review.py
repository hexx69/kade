"""Compare packed LODs at matching switch-distance cameras and count crown coverage."""
from pathlib import Path
import sys

import bpy
import numpy as np
from PIL import Image, ImageDraw

import review
from convert import blender
from lod_pass import triangles
from round2 import load
from shapes import clear
from street_lods import SEDAN, TREE, TAN_HALF_FOV, atlas_image


def inputs(directory):
    models, materials, surfaces = {}, {}, {}
    wall_material = None
    for _, index, blob in load(directory):
        materials.update((m['id'],m) for m in index['materials'])
        surfaces.update((s['id'],(s,blob)) for s in index['surfaces'])
        for mesh in index['meshes']:
            if mesh['name'] in (TREE,SEDAN):
                models[mesh['name']] = (mesh,index,blob)
            if wall_material is None and mesh['name'].endswith('wall-standard-standard-01'):
                wall_material = mesh['lods'][0]['parts'][0]['material']
    surface, data = surfaces[materials[wall_material]['surface']]
    return models,atlas_image(surface,data,'a').convert('RGB')


def preview(model, level, distance, job_dir, key):
    mesh,index,blob = model
    clear()
    maps = {}
    surfaces = {s['id']:s for s in index['surfaces']}
    materials = {}
    for part in mesh['lods'][level]['parts']:
        mat = next(m for m in index['materials'] if m['id']==part['material'])
        sid = mat['surface']
        if sid not in maps:
            surface = surfaces[sid]
            maps[sid] = [review.texture(blob[m['offset']:m['offset']+m['bytes']],surface['size'],
                                        channel=='a',f'{key}-{sid}-{channel}')
                         for channel in ('a','b') if (m:=surface[channel][0])]
        preview = review.preview_material(mat,maps[sid],mat['kind'],parity=True)
        if mat['kind'] == 'masked':
            nodes,links = preview.node_tree.nodes,preview.node_tree.links
            alpha = nodes.get('Principled BSDF').inputs['Alpha']
            clip = nodes.new('ShaderNodeMath')
            clip.operation = 'GREATER_THAN'
            clip.inputs[1].default_value = .43
            links.new(alpha.links[0].from_socket,clip.inputs[0])
            links.new(clip.outputs[0],alpha)
        materials[mat['id']] = preview
    review.reconstruct(mesh,blob,materials,level,tint=0xffa9b78a if mesh['name']==SEDAN else 0xffffffff)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new('Neutral sky lighting')
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes['Background']
    background.inputs['Color'].default_value = (.59,.72,.9,1)
    background.inputs['Strength'].default_value = .55
    review.lamp('Daylight',(-4,7,-6),(0,1.7,0),1350,(1,.90,.75),5)
    data = bpy.data.cameras.new('Switch-distance camera')
    data.sensor_fit = 'VERTICAL'
    data.angle_y = 2*np.arctan(TAN_HALF_FOV)
    camera = bpy.data.objects.new('Switch-distance camera',data)
    bpy.context.collection.objects.link(camera)
    lo,hi = mesh['min'],mesh['max']
    aim = tuple((a+b)/2 for a,b in zip(lo,hi))
    angle = .41 if mesh['name']==TREE else .72
    camera.location = blender((distance*np.sin(angle),aim[1]+distance*.05,-distance*np.cos(angle)))
    review.aim(camera,aim)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.transparent_max_bounces = 32
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 560
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = 'RGBA'
    path = job_dir / (key+'.png')
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    with Image.open(path) as open_image:
        return open_image.convert('RGBA')


def make_sheet(baseline, updated, output):
    old,wall = inputs(baseline)
    new,_ = inputs(updated)
    job_dir = output.parent / (output.stem+'-renders')
    job_dir.mkdir(exist_ok=True)
    review.REVIEW = job_dir.resolve()
    comparisons = (
        (TREE,old[TREE],0,new[TREE],0,6,'Tree source / L0'),
        (TREE,new[TREE],0,new[TREE],1,8,'Tree L0 / L1'),
        (TREE,new[TREE],1,new[TREE],2,18,'Tree L1 / L2'),
        (TREE,new[TREE],2,new[TREE],3,40,'Tree L2 / L3'),
        (SEDAN,new[SEDAN],0,new[SEDAN],1,7,'Sedan L0 / L1'),
        (SEDAN,new[SEDAN],1,new[SEDAN],2,18,'Sedan L1 / L2'),
    )
    tile = 230
    sheet = Image.new('RGB',(4*(tile+4),len(comparisons)*(tile+26)),'#19222a')
    labels = ImageDraw.Draw(sheet)
    for row,(name,before,bi,after,ai,distance,label) in enumerate(comparisons):
        images = [preview(model,level,distance,job_dir,f'{row}-{j}')
                  for j,(model,level) in enumerate(((before,bi),(after,ai)))]
        bounds = [im.getbbox() for im in images]
        crop = tuple((min if i<2 else max)(box[i] for box in bounds)+(-6 if i<2 else 6) for i in range(4))
        geometry = []
        for im in images:
            pixels = np.asarray(im)
            visible = pixels[:,:,3] > 128
            if name == TREE:
                # Exclude the trunk so coverage reflects foliage density.
                visible[int(crop[1] + (crop[3]-crop[1])*.70):] = False
            geometry.append((visible,np.mean(pixels[visible,:3],axis=0)))
        (a, colour_a),(b,colour_b) = geometry
        count_a,count_b = [triangles(model[0]['lods'][level]) for model,level in ((before,bi),(after,ai))]
        cover = b.sum()/a.sum()
        iou = (a&b).sum()/(a|b).sum()
        print(f'{label} at {distance} m: {count_a:,}/{count_b:,} triangles, coverage {cover:.1%},'
              f' overlap {iou:.1%}, mean RGB difference {np.abs(colour_a-colour_b).mean():.1f}',flush=True)
        y = row*(tile+26)
        labels.text((7,y+5),f'{label} at {distance} m   |   {count_a:,} / {count_b:,} triangles   |   '
                              f'{cover:.0%} coverage, {iou:.0%} overlap',fill='white')
        for j,image in enumerate(images):
            foreground = image.crop(crop)
            foreground.thumbnail((tile-8,tile-8),Image.Resampling.LANCZOS)
            for bg in range(2):
                x = (bg*2+j)*(tile+4)
                background = (wall.resize((tile,tile),Image.Resampling.BILINEAR) if bg and wall and name==TREE
                              else Image.new('RGB',(tile,tile),'#a8c9db' if not bg else '#535453'))
                background.paste(foreground,((tile-foreground.width)//2,(tile-foreground.height)//2),foreground)
                sheet.paste(background,(x,y+23))
    sheet.save(output)


if __name__ == '__main__':
    make_sheet(*map(Path,sys.argv[sys.argv.index('--')+1:]))
