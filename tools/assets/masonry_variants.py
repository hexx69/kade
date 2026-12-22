"""A shared scanned masonry atlas with spare wall finishes and weather decals."""
import json
import math
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from stock_surfaces import scan
from convert import CONTRACT, GAME, convert
from decals import scans, stain
from facades import PREFIX, tagged
from lod_pass import lod_stream
from pack import Pack, VERT, publish, read, require
from shapes import mesh
from tree_cards import channel

SID = 252
FIRST = CONTRACT['MESH_ASSET_BASE']+760
FINISHES = {GAME['BRICK']:(0,0), 240:(512,0), GAME['FACADE_OLD']:(0,512)}
INNER = 496
GUTTER = 8


def periodic_tile(atlas, tile, x, y):
    wrap = np.pad(np.asarray(tile),((GUTTER,GUTTER),(GUTTER,GUTTER),(0,0)),mode='wrap')
    atlas.paste(Image.fromarray(wrap),(x,y))


def resize_maps(image, size):
    # Alpha stores AO or metalness here. Filter it independently from RGB.
    return Image.merge('RGBA', tuple(b.resize(size,Image.Resampling.LANCZOS) for b in image.split()))


def orange_brown():
    a,b = scan('red_brick')
    rgb = np.asarray(a).copy()
    rgb[:,:,:3] = np.clip(rgb[:,:,:3]*np.array((.88,.94,.99)),0,255)
    return Image.fromarray(rgb),b


def varied(color, packed, number):
    color = np.array(resize_maps(color,(INNER,INNER)))
    packed = np.array(resize_maps(packed,(INNER,INNER)))
    y,x = np.mgrid[0:INNER,0:INNER]/(INNER-1)
    envelope = np.sin(np.pi*x)**2 * np.sin(np.pi*y)**2
    weather = envelope*(.52*np.sin(2*np.pi*(2*x+y+.17*number)) +
                       .35*np.cos(2*np.pi*(x-3*y-.31*number)) +
                       .13*np.sin(2*np.pi*(5*x+4*y)))
    amount = (13,19,17)[number]
    color[:,:,:3] = np.clip(color[:,:,:3] + weather[:,:,None]*np.array((amount,amount*1.1,amount*1.3)),0,255)
    packed[:,:,2] = np.clip(packed[:,:,2] - 21*weather,0,255)
    return Image.fromarray(color),Image.fromarray(packed)


def split(poly, axis, value, sign):
    result = []
    for a,b in zip(poly[-1:]+poly[:-1],poly):
        da,db = (a[axis]-value)*sign,(b[axis]-value)*sign
        if (da<0) != (db<0):
            t = da/(da-db)
            result.append(tuple(u+(v-u)*t for u,v in zip(a,b)))
        if db>=0:
            result.append(b)
    return result


def remap(level, cell, metres):
    screen,v,_,indices,_ = level
    records = list(VERT.iter_unpack(v))
    vertices, triangles, seen = bytearray(), [], {}
    for face in struct.iter_unpack('<3I',indices):
        tri = [records[i] for i in face]
        n = max(range(3),key=lambda i:abs(sum(p[3+i] for p in tri)))
        u, vertical = ((2,1),(0,2),(0,1))[n]
        for col in range(math.floor(min(p[u] for p in tri)/metres),
                         math.ceil(max(p[u] for p in tri)/metres)):
            for row in range(math.floor(min(p[vertical] for p in tri)/metres),
                             math.ceil(max(p[vertical] for p in tri)/metres)):
                poly = tri
                for axis,lo in ((u,col),(vertical,row)):
                    poly = split(poly,axis,lo*metres,1)
                    poly = split(poly,axis,(lo+1)*metres,-1)
                if len(poly)<3:
                    continue
                ids = []
                for vertex in poly:
                    fields = list(vertex)
                    # The dominant face axis sets the corresponding normal-map frame.
                    tx = [0,0,0]
                    tx[u] = 127
                    fields[7:10] = tx
                    parity = 1 if n==0 else -1
                    fields[10] = parity*(127 if vertex[3+n]>=0 else -127)
                    fields[11] = (cell[0]+GUTTER+INNER*(vertex[u]/metres-col))/1024
                    fields[12] = (cell[1]+GUTTER+INNER*(1-vertex[vertical]/metres+row))/1024
                    fields[3:11] = map(round,fields[3:11])
                    fields[13:] = map(round,fields[13:])
                    raw = VERT.pack(*fields)
                    if raw not in seen:
                        seen[raw] = len(seen)
                        vertices.extend(raw)
                    ids.append(seen[raw])
                for j in range(1,len(ids)-1):
                    if len({ids[0],ids[j],ids[j+1]})==3:
                        triangles.extend((ids[0],ids[j],ids[j+1]))
    require(triangles,'wall variant has no triangles')
    return screen,vertices,b'',struct.pack(f'<{len(triangles)}I',*triangles),[
        dict(material=SID,firstIndex=0,indexCount=len(triangles))]


def repair(size):
    w,h = size
    # Resample the actual orange-brown clay at the same 75 mm course pitch as
    # the wall. Expose repointing along mortar joints and chipped brick edges.
    crop_w, crop_h = round(1024*.94/1.50), round(1024*.52/1.50)
    a,b = orange_brown()
    def region(im):
        wrap = Image.new('RGBA',(2048,1024))
        wrap.paste(im,(0,0))
        wrap.paste(im,(1024,0))
        return resize_maps(wrap.crop((0,1024-crop_h,crop_w,1024)),size)
    a,b = region(a),region(b)
    x,y = np.meshgrid(np.linspace(-1,1,w),np.linspace(-1,1,h))
    ragged = .11*np.sin(13*x+16*y)+.065*np.cos(26*y-6*x)
    edge = np.clip((1-np.hypot(1.12*x+.28*y,1.24*y)+ragged)*3,0,1)
    cavity = 1-np.asarray(a.getchannel('A'),dtype=float)/255
    rgba = np.asarray(a).copy()
    grout = np.clip((cavity-.13)*3.1,0,.55)
    rgba[:,:,:3] = rgba[:,:,:3]*(1-grout[:,:,None]) + np.array([145,135,122])*grout[:,:,None]
    rgba[:,:,3] = edge*edge*(3-2*edge)*(42+190*grout)
    return Image.fromarray(rgba),b


def plaster_crack(size):
    source, _ = scans('cracked_concrete',size,False)
    a = Image.new('RGBA',size,(91,79,67,0))
    a.putalpha(source.getchannel('A').point(lambda x: round(x*.50)).filter(
        ImageFilter.GaussianBlur(.65)))
    return a,Image.new('RGBA',size,(128,128,216,0))


def tag(size):
    a = Image.new('RGBA',size)
    d = ImageDraw.Draw(a)
    w,h = size
    strokes = (
        ((.16,.69),(.27,.26),(.24,.62),(.39,.38),(.23,.63),(.39,.71)),
        ((.39,.67),(.52,.29),(.55,.64),(.42,.56),(.58,.49)),
        ((.60,.68),(.69,.30),(.78,.40),(.73,.57),(.60,.68),(.85,.60)),
        ((.24,.77),(.58,.73),(.85,.67)),
    )
    for stroke in strokes:
        d.line([(round(w*x),round(h*y)) for x,y in stroke],
               fill=(36,37,44,133),width=max(2,h//25),joint='curve')
    return a.filter(ImageFilter.GaussianBlur(.55)),Image.new('RGBA',size,(128,128,195,0))


def build(directory, picture):
    manifest = json.loads((directory/'index.json').read_text())
    color = Image.new('RGBA',(1024,1024),(0,0,0,0))
    packed = Image.new('RGBA',(1024,1024),(128,128,182,0))
    result = Pack()
    metres = {}
    sources = []
    previous_ids = {m['name']: m['id'] for m in manifest['catalog']}
    reserved = set(previous_ids.values())
    next_id = max([FIRST-1]+[i for n,i in previous_ids.items() if i >= FIRST and
                            (n.endswith('-variation') or n.startswith('decal/masonry-'))])+1

    def stable_id(label):
        nonlocal next_id
        if label in previous_ids:
            return previous_ids[label]
        while next_id in reserved:
            next_id += 1
        reserved.add(next_id)
        return next_id
    for item in manifest['packs']:
        path = directory/Path(item['url']).name
        index,blob = read(path.read_bytes(),CONTRACT)
        for m in index['materials']:
            if m['id'] not in FINISHES:
                continue
            surface = next(s for s in index['surfaces'] if s['id']==m['surface'])
            cell = FINISHES[m['id']]
            metres[m['id']] = surface['metres']
            maps = [channel(surface,blob,k) for k in ('a','b')]
            if m['id']==GAME['BRICK']:
                maps = orange_brown()
                metres[m['id']] = 20*.075
            tint,normal = varied(*maps,list(FINISHES).index(m['id']))
            periodic_tile(color,tint,*cell)
            periodic_tile(packed,normal,*cell)
        for definition in index['meshes']:
            if not definition['name'].startswith(PREFIX+'wall-'):
                continue
            levels = definition['lods']
            ids = {part['material'] for level in levels for part in level['parts']}
            if len(ids)==1 and next(iter(ids)) in FINISHES:
                sources.append((definition,next(iter(ids)),[lod_stream(level,blob) for level in levels]))
    for definition,mid,levels in sources:
        meta = {k:v for k,v in definition.items() if k!='lods'}
        name = meta['name']+'-variation' if '@' in meta['name'] else meta['name']+'@red-brick-variation'
        meta.update(id=stable_id(name),name=name)
        result.mesh(meta,[remap(level,FINISHES[mid],metres[mid]) for level in levels])
    decal = tagged('Wall weather decals',253)
    recipes = (
        ('masonry-grime-large',3.8,1.7,(522,522,228,105),lambda size:stain('SurfaceImperfections001',size,False)),
        ('masonry-leak-large',1.45,3.25,(522,645,492,119),lambda size:stain('Leaking001',size,True)),
        ('masonry-repair-large',.94,.52,(522,781,322,231),repair),
        ('masonry-rust-run',.37,1.5,(861,781,151,130),lambda size:stain('Leaking001',size,True,rust=True)),
        ('masonry-tag',.88,.46,(861,929,151,81),tag),
        ('masonry-plaster-crack',.98,.44,(770,522,244,105),plaster_crack),
    )
    for name,width,height,rect,build_map in recipes:
        x,y,w,h = rect
        a,b = build_map((w,h))
        color.paste(a,(x,y))
        packed.paste(b,(x,y))
        verts = [(-width/2,0,0),(-width/2,height,0),(width/2,height,0),(width/2,0,0)]
        uv = [((x+u*w)/1024,(y+v*h)/1024) for u,v in ((0,1),(0,0),(1,0),(1,1))]
        convert(result,'decal/'+name,stable_id('decal/'+name),[[mesh(verts,[(0,1,2,3)],decal,False,uv)]],origin=(0,0,0))
    result.surface(SID,'Scanned masonry finish variations and large weather marks',1,color,packed)
    result.material(SID,SID)
    result.material(253,SID,kind='masked')
    publish([result],directory,'masonry-variation',CONTRACT)
    color.save(picture)


if __name__=='__main__':
    build(*(Path(x) for x in sys.argv[sys.argv.index('--')+1:]))
