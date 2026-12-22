"""Retune the scanned manhole while preserving the other packed material charts."""
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from PIL import Image, ImageDraw
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7

from convert import CONTRACT, blender, game
from kit import gltf
from lod_pass import lod_stream, raw_pack
from mips import ColourMips, MaterialMips
from pack import VERT, publish, require
from review import load_stage, reconstruct, street
from round2 import load
from round5_props import SPECS, dimensions, import_glb, select_objects
from shapes import clear
from tree_cards import channel

COVER='street/water-manhole-cover/main'
METALS=(COVER,'street/kerb-inlet/main','prop/metal-toolbox/main','street/utility-box-02/main')


def linear(value):
    return np.where(value<=.04045,value/12.92,((value+.055)/1.055)**2.4)


def srgb(value):
    return np.where(value<=.0031308,value*12.92,1.055*value**(1/2.4)-.055)


def chart(mesh,blob,size):
    level=lod_stream(mesh['lods'][0],blob)
    uv=np.array([row[11:13] for row in VERT.iter_unpack(level[1])])*size
    min_x,min_y=np.floor(uv.min(axis=0)-.01).astype(int)
    max_x,max_y=np.ceil(uv.max(axis=0)+.01).astype(int)
    return (max(0,min_x),max(0,min_y), min(size,max_x),min(size,max_y))


def tune(a,b,rect):
    raw_a=np.array(a.crop(rect),dtype=np.float32)/255
    raw_b=np.array(b.crop(rect),dtype=np.float32)/255
    rgb=linear(raw_a[:,:,:3])
    luma=rgb@np.array((.2126,.7152,.0722))
    original_metal=raw_b[:,:,3]
    rough=raw_b[:,:,2]
    # The donor ORM already distinguishes exposed metal from rust. Only the
    # bright, low-roughness end of that signal should become a polished edge.
    wear=np.clip((original_metal-.48)/.38,0,1)*np.clip((.85-rough)/.24,0,1)
    wear=wear*wear*(3-2*wear)
    soil=np.clip((.12-luma)/.10,0,1)*(1-wear)
    iron=.064+.023*np.clip((luma-.06)/.20,-.5,1)
    target=iron*(1-wear)+(.125+.018*np.clip((luma-.13)/.20,0,1))*wear
    warm=np.stack((1+.08*soil,1-.05*soil,1-.18*soil),axis=2)
    raw_a[:,:,:3]=srgb(target[:,:,None]*warm)
    raw_b[:,:,2]=np.clip(.48+.16*soil+.09*(1-wear),.45,.70)
    raw_b[:,:,3]=np.where(wear>.58,1,0)
    for output,raw in ((a,raw_a),(b,raw_b)):
        output.paste(Image.fromarray(np.rint(raw*255).astype(np.uint8)),rect)
    print(f'manhole linear luma median {np.median(luma):.3f} -> {np.median(target):.3f}, '
          f'bare metal {np.mean(raw_b[:,:,3]):.1%}',flush=True)


def replace_chart(result,old,blob,a,b,rect):
    target=next(s for s in result.index['surfaces'] if s['id']==old['id'])
    settings=BC7EncSettings.from_profile('alpha_basic')
    size=old['size']
    for key,tiles in (('a',ColourMips(a,())),('b',MaterialMips(b))):
        target[key]=[]
        for level,mip in enumerate(old[key]):
            width=size>>level
            payload=bytearray(blob[mip['offset']:mip['offset']+mip['bytes']])
            if width<4:
                image=tiles.at(width).resize((4,4),Image.Resampling.NEAREST)
                payload=compress_blocks_bc7(RGBASurface(image.tobytes(),4,4),settings)
            else:
                scale=width/size
                x0,y0=(max(0,math.floor(k*scale/4)*4) for k in rect[:2])
                x1,y1=(min(width,math.ceil(k*scale/4)*4) for k in rect[2:])
                image=tiles.at(width).crop((x0,y0,x1,y1))
                data=compress_blocks_bc7(RGBASurface(image.tobytes(),image.width,image.height),settings)
                row_bytes=image.width*4
                for row in range(image.height//4):
                    offset=(y0//4+row)*width*4+x0*4
                    payload[offset:offset+row_bytes]=data[row*row_bytes:(row+1)*row_bytes]
            target[key].append(dict(offset=result.add(payload,256),bytes=len(payload)))


def material_for(index,mesh):
    mid=mesh['lods'][0]['parts'][0]['material']
    material=next(m for m in index['materials'] if m['id']==mid)
    surface=next(s for s in index['surfaces'] if s['id']==material['surface'])
    return material,surface


def audit(directory):
    for _,index,blob in load(directory):
        for mesh in index['meshes']:
            if mesh['name'] not in METALS:
                continue
            _,surface=material_for(index,mesh)
            rect=chart(mesh,blob,surface['size'])
            a,b=(np.array(channel(surface,blob,k).crop(rect),dtype=np.float32)/255 for k in ('a','b'))
            luma=linear(a[:,:,:3])@np.array((.2126,.7152,.0722))
            print(mesh['name'], 'linear luma/rough/metal median:',
                  *(f'{np.median(v):.3f}' for v in (luma,b[:,:,2],b[:,:,3])),flush=True)


def build(directory):
    audit(directory)
    for path,index,blob in load(directory):
        cover=next((m for m in index['meshes'] if m['name']==COVER),None)
        if cover is None:
            continue
        material,surface=material_for(index,cover)
        rect=chart(cover,blob,surface['size'])
        a,b=(channel(surface,blob,k) for k in ('a','b'))
        tune(a,b,rect)
        source_materials=[dict(m,tintable=True) if m['id']==material['id'] else m for m in index['materials']]
        result=raw_pack(dict(index,materials=source_materials,surfaces=[
            dict(s,a=[],b=[]) if s['id']==surface['id'] else s for s in index['surfaces']]),blob)
        replace_chart(result,surface,blob,a,b,rect)
        for mesh in index['meshes']:
            levels=[lod_stream(l,blob) for l in mesh['lods']]
            if mesh is cover:
                levels=[(screen,b''.join(VERT.pack(*row[:-2],96,row[-1])
                                          for row in VERT.iter_unpack(verts)),skin,triangles,parts)
                        for screen,verts,skin,triangles,parts in levels]
            result.mesh({k:v for k,v in mesh.items() if k!='lods'},levels)
        publish([result],directory,'round6-iron',CONTRACT,replace_files=[path.name])
        audit(directory)
        return
    raise ValueError('Manhole cover missing from catalogue')


def contact(before,after):
    folder=Path('review/round6')
    folder.mkdir(parents=True,exist_ok=True)
    width,height=248,196
    names=METALS[:3]
    sheet=Image.new('RGB',(width*3,(height+22)*len(names)),'#252a31')
    draw=ImageDraw.Draw(sheet)
    for i,name in enumerate(names):
        slug,size=SPECS[name]
        if slug=='storm-drain':
            _,objects,_=import_glb(slug)
        else:
            _,_,all_objects=gltf(slug)
            objects=select_objects(name,slug,all_objects)
        dimensions(objects,size)
        points=[game(o.matrix_world@vertex.co) for o in objects for vertex in o.data.vertices]
        centre=[(min(p[k] for p in points)+max(p[k] for p in points))*.5 for k in (0,1,2)]
        for obj in objects:
            obj.location-=blender((centre[0],min(p[1] for p in points),centre[2]))
        left=load_stage(None,{name},directory=before)[name]
        right=load_stage(None,{name},directory=after)[name]
        packed=[reconstruct(*asset) for asset in (left,right)]
        if name in (COVER,'street/kerb-inlet/main'):
            for obj in packed:
                obj.location=blender((0,size[1],0))
        for j,side in enumerate(('source','before','iron')):
            for obj in objects:
                obj.hide_render=j!=0
            for k,obj in enumerate(packed):
                obj.hide_render=j!=k+1
            file=f'iron-{i}-{j}.png'
            if j==0:
                target=(0,.08,0)
                fov=math.degrees(2*math.atan(max(size)*.72/2))
                street(target,(.5,1.12,-1.65),fov,f'round6/{file}',
                       night=False,width=width,height=height,samples=10,match='late sun',
                       dry_ground=True,readable_fill=True)
            else:
                bpy.context.scene.render.filepath=str(folder/file)
                bpy.ops.render.render(write_still=True)
            x,y=j*width,i*(height+22)
            with Image.open(folder/file) as frame:
                sheet.paste(frame,(x,y))
            draw.text((x+5,y+height+3),f'{slug} / {side}',fill='white')
        clear()
    sheet.save(folder/'iron.jpg',quality=94)


if __name__=='__main__':
    action,*paths=sys.argv[sys.argv.index('--')+1:]
    {'build':build,'audit':audit,'contact':contact}[action](*map(Path,paths))
