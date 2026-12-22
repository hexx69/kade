"""Render the packed four-storey facade in Blender at fixed review distances."""
import math
from pathlib import Path
import sys

import bpy
from PIL import Image, ImageDraw

from convert import blender
from facades import PREFIX
from review import reconstruct, street, texture, preview_material
from round2 import load
from shapes import clear

SKINS = {'dark-red': '', 'orange-brown': '@red-brick-variation',
         'cream': '@cream-brick', 'plaster': '@stained-plaster'}
WALL = PREFIX + 'wall-window-centered-large-01'
WINDOW = PREFIX + 'window-centered-large-01'
CORNICE = PREFIX + 'cornice-standard-standard-01'
MARKS = ('masonry-grime-large', 'masonry-leak-large', 'masonry-repair-large',
         'masonry-rust-run', 'masonry-tag', 'fly-poster', 'masonry-plaster-crack')


def assets(directory):
    meshes, materials, surfaces = {}, {}, {}
    names = {WALL+suffix for suffix in SKINS.values()} | {WINDOW, CORNICE}
    names.update('decal/'+mark for mark in MARKS)
    for path,index,blob in load(directory):
        for m in index['meshes']:
            if m['name'] in names:
                meshes[m['name']] = m,blob
        materials.update((m['id'],m) for m in index['materials'])
        surfaces.update((s['id'],(path,s,blob)) for s in index['surfaces'])
    used = {p['material'] for mesh,_ in meshes.values() for lod in mesh['lods'] for p in lod['parts']}
    preview = {}
    for mid in used:
        m = materials[mid]
        if m['surface'] not in surfaces:
            preview[mid] = bpy.data.materials.new(f'Untextured {mid}')
            continue
        path,s,blob = surfaces[m['surface']]
        maps = [texture(blob[k['offset']:k['offset']+k['bytes']], s['size'], key=='a',
                        f'round4/{path.stem}-{s["id"]}-{key}') for key in ('a','b') if (k := s[key][0])]
        preview[mid] = preview_material(m,maps,str(mid))
        if m['mapping']=='world':
            preview[mid]['repeat_metres'] = s['metres']
        if m['kind']=='glass':
            p = preview[mid].node_tree.nodes.get('Principled BSDF')
            p.inputs['Transmission Weight'].default_value = .24
            p.inputs['Coat Weight'].default_value = .63
            p.inputs['Coat Roughness'].default_value = .23
            p.inputs['Roughness'].default_value = .32
    return meshes,preview


def place(meshes, preview, name, x, y, z, level=0):
    if name not in meshes:
        return
    obj = reconstruct(*meshes[name],preview,level=level)
    obj.location = blender((x,y,z))
    for face in obj.data.polygons:
        material = obj.data.materials[face.material_index]
        metres = material.get('repeat_metres')
        if metres is None:
            continue
        nx, _, nz = face.normal.x, face.normal.z, -face.normal.y
        width = math.hypot(nx, nz)
        layer = obj.data.uv_layers.active.data
        for loop in face.loop_indices:
            p = obj.data.vertices[obj.data.loops[loop].vertex_index].co + obj.location
            u = (p.x*nz + p.y*nx)/width if width > .7 else p.x
            v = p.z if width > .7 else -p.y
            layer[loop].uv = (u/metres, 1-v/metres)


def build(directory, label, distances, skins):
    meshes, preview = assets(directory)
    for skin in skins:
        for distance in distances:
            clear()
            for row in range(4):
                for bay in range(3):
                    x,y = 3*bay-4.5,3*row
                    place(meshes,preview,WALL+SKINS[skin],x,y,0)
                    level = 1 if distance >= 15 and len(meshes[WINDOW][0]['lods'])==4 else 0
                    place(meshes,preview,WINDOW,x,y,0,level)
            for bay in range(3):
                place(meshes,preview,CORNICE,3*bay-4.5,12,0)
            front=meshes[WALL+SKINS[skin]][0]['min'][2]-.004
            for mark,x,y in (
                ('masonry-grime-large',0,10.65),('masonry-leak-large',1.50,4.25),
                ('masonry-repair-large',-1.50,2.37),('masonry-rust-run',1.48,1.32),
                ('masonry-tag',-1.50,.78),('fly-poster',-1.48,1.33),
                ('masonry-plaster-crack',-.40,2.37)
            ):
                if mark=='masonry-repair-large' and skin not in ('orange-brown','dark-red'):
                    continue
                if mark=='masonry-plaster-crack' and skin!='plaster':
                    continue
                place(meshes,preview,'decal/'+mark,x,y,front)
            y = 2.15 if distance < 10 else 6
            sight = .19
            camera=(distance*math.sin(sight),y,-distance*math.cos(sight))
            street((0,y,0),camera,50,f'round4/{label}-{skin}-{distance}m.png',
                   night=False,width=440,height=600,samples=8,match='late sun',
                   dry_ground=label=='final')
    sheet = Image.new('RGB',(len(distances)*440,len(skins)*625),(24,24,23))
    draw = ImageDraw.Draw(sheet)
    for i,skin in enumerate(skins):
        for j,distance in enumerate(distances):
            with Image.open(Path('review/round4')/f'{label}-{skin}-{distance}m.png') as render:
                sheet.paste(render,(j*440,i*625))
            draw.text((j*440+10,i*625+605),f'{skin} / {distance} m / late sun')
    sheet.save(Path('review/round4')/f'{label}-facades.jpg',quality=88)


if __name__ == '__main__':
    directory,label,distances,*skins = sys.argv[sys.argv.index('--')+1:]
    build(Path(directory),label,[int(x) for x in distances.split(',')],skins or list(SKINS))
