"""Refinish the shared apartment bays and add small interior and masonry modules."""
import json
import math

import bpy
from convert import CONTRACT, GAME, convert
from kit import gltf
from lod_pass import lod_stream
from pack import Pack, publish, require
from shapes import box, clear, mesh, tube
from stock_surfaces import scan
from tree_cards import channel
from apartment_bays import FRAMES, OPENINGS, bay, window_atlas

PREFIX = 'facade/modular-urban-apartments-facade/'
CREAM, ROOM, LAMP = 240, 241, 242
FIRST = CONTRACT['MESH_ASSET_BASE']+620
IMPOSTOR = 249


def tagged(name, n):
    material = bpy.data.materials.new(name)
    material['kpk_id'] = n
    return material


def swatch(obj, origin):
    uv = obj.data.uv_layers.active or obj.data.uv_layers.new()
    if not origin:
        return obj
    x,y = origin
    for loop in uv.data:
        u,v = loop.uv
        loop.uv=((x+3+u%1*42)/1024,(y+3+v%1*42)/1024)
    return obj


def interior(style):
    saved = set(bpy.context.scene.objects)
    matte = tagged('Room furnishings',ROOM)
    lit = tagged('Tungsten practical',LAMP)
    swatch(box((1.5,1.2,.64),(1.95,2.3,.035),matte,.003),(699,547))
    if style == 'curtains':
        for start,end,height in ((.52,1.07,1.86),(1.94,2.48,1.96)):
            points=[]
            for i in range(17):
                x=start+(end-start)*i/16
                fold=math.sin(i*1.18)*.028
                for y in (2.12-height,2.12):
                    points.append((x,y+fold*.36,.29+fold))
            faces=[(2*i,2*i+2,2*i+3,2*i+1) for i in range(16)]
            swatch(mesh(points,faces,matte,uv=[(i//2/16,i%2) for i in range(len(points))]),(760,547))
        swatch(tube((.53,2.15,.30),(2.47,2.15,.30),.017,matte),(823,547))
        swatch(tube((1.86,.5,.49),(1.86,1.01,.49),.015,matte),(823,547))
        swatch(tube((1.86,.97,.49),(1.86,1.23,.49),.19,lit,.11),(885,547))
    else:
        for i in range(15):
            swatch(box((1.5,1.03+i*.073,.25-i%3*.004),(1.92,.052,.062),matte,.002),(947,547))
        swatch(box((1.5,2.17,.25),(2,.065,.074),matte,.004),(823,547))
        swatch(box((2.29,1.68,.24),(.009,.98,.009),matte,.001),(823,547))
    return [obj for obj in bpy.context.scene.objects if obj not in saved]


def stoop():
    concrete = tagged('Weathered concrete',GAME['CONCRETE'])
    result=[]
    # Separate precast treads have proud nosings and a shadow joint.
    for i in range(3):
        depth=1.15-i*.28
        result.append(box((0,.075+i*.151,-depth*.5),(1.65-i*.026,.15,depth),concrete,.012))
    return result


def recolor(level, mid):
    screen,vertices,skin,indices,parts=level
    require(len(parts)==1,'wall finish applied to non-wall faces')
    return screen,vertices,skin,indices,[dict(parts[0],material=mid)]


def build(directory, priority=False):
    from round2 import load
    original = next((path,index,blob) for path,index,blob in load(directory)
                    if any(m['name'].startswith(PREFIX) for m in index['meshes']))
    path,index,blob = original
    texture = index['surfaces'][0]
    red = Pack()
    red.index['materials'] = list(index['materials'])
    red.material(ROOM,texture['id'])
    red.material(LAMP,texture['id'],kind='cloth',emissive=1.35)
    red.material(IMPOSTOR,texture['id'],kind='masked')
    color,material = [channel(texture,blob,k) for k in ('a','b')]
    for x,rgb,rough in [(699,(76,68,55),182),(760,(104,76,62),193),(823,(48,45,38),142),
                        (885,(205,149,83),169),(947,(178,166,143),184)]:
        tile = color.crop((x,547,x+48,595))
        tile.paste((*rgb,255),(0,0,48,48))
        color.paste(tile,(x,547))
        material.paste((128,128,rough,0),(x,547,x+48,595))
    cream, plaster = Pack(),Pack()
    a,b=scan('white_bricks')
    r,g,blue,alpha=a.split()
    from PIL import Image
    a=Image.merge('RGBA',(r,g.point(lambda v:round(v*.96)),blue.point(lambda v:round(v*.87)),alpha))
    cream.surface(CREAM,'Peeling cream paint on clay brick',1.5,a,b)
    cream.material(CREAM,CREAM,mapping='world')
    n = FIRST
    for definition in index['meshes']:
        short = definition['name'].removeprefix(PREFIX)
        if short in OPENINGS:
            levels = bay(definition,blob)
        elif short in FRAMES:
            levels = window_atlas(definition,index,blob,color,material,IMPOSTOR)
        else:
            levels=[lod_stream(level,blob) for level in definition['lods']]
        base={k:v for k,v in definition.items() if k!='lods'}
        red.mesh(base,[recolor(level,GAME['BRICK']) for level in levels] if short.startswith('wall-') else levels)
        if short in OPENINGS:
            for target,suffix,mid in ((cream,'cream-brick',CREAM),(plaster,'stained-plaster',GAME['FACADE_OLD'])):
                target.mesh(dict(base,id=n,name=base['name']+'@'+suffix),
                            [recolor(level,mid) for level in (levels[0],levels[1],levels[-1])])
                n+=1
    red.surface(texture['id'],texture['name']+' and room finishes',texture['metres'],color,material,
                cutouts=tuple(FRAMES.values()))
    if priority:
        publish([red,cream,plaster],directory,'round2-facades',CONTRACT,replace_files=(path.name,))
        return
    # End caps are the licensed pieces from the same apartment system.
    _,doc,objects=gltf('modular_urban_apartments_facade')
    planned=json.loads((directory/'planned.json').read_text())
    for short in ('base-end-01','base-end-02'):
        row=next(row for row in planned if row['name']==PREFIX+short)
        obj=objects[short]
        for m in obj.data.materials:
            m['kpk_id']=GAME['CONCRETE']
        convert(plaster,row['name'],n,[[obj]],origin=row['pivot'])
        n+=1
    clear()
    convert(plaster,PREFIX+'stoop-three-tread',n,[stoop()],origin=(0,0,0))
    n+=1
    for style in ('curtains','blinds'):
        convert(red,PREFIX+'window-room-'+style,n,[interior(style)],origin=(0,0,0))
        n+=1
    publish([red,cream,plaster],directory,'round2-facades',CONTRACT,replace_files=(path.name,))
