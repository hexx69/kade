"""A shared scanned masonry atlas with spare wall finishes and weather decals."""
import json
import math
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from convert import CONTRACT, GAME, convert
from decals import stain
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


def varied(color, packed, number):
    color = np.array(color.resize((INNER,INNER),Image.Resampling.LANCZOS))
    packed = np.array(packed.resize((INNER,INNER),Image.Resampling.LANCZOS))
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
    alpha = Image.new('L',size)
    draw = ImageDraw.Draw(alpha)
    draw.polygon(((16,39),(w//3,24),(w-42,31),(w-19,67),(w-32,h-31),
                  (w//2,h-16),(21,h-28),(24,h//2)),fill=213)
    color = Image.new('RGBA',size,(109,100,86,0))
    pixels = color.load()
    for y in range(h):
        for x in range(w):
            grit = round(7*math.sin(1.72*x+.53*y)+4*math.sin(.81*x+2.17*y))
            pixels[x,y] = (109+grit,100+grit,86+grit,0)
    color.putalpha(alpha.filter(ImageFilter.GaussianBlur(4)))
    return color,Image.new('RGBA',size,(128,128,216,0))


def build(directory, picture):
    manifest = json.loads((directory/'index.json').read_text())
    color = Image.new('RGBA',(1024,1024),(0,0,0,0))
    packed = Image.new('RGBA',(1024,1024),(128,128,182,0))
    result = Pack()
    metres = {}
    sources = []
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
    for j,(definition,mid,levels) in enumerate(sources):
        meta = {k:v for k,v in definition.items() if k!='lods'}
        meta.update(id=FIRST+j,name=meta['name']+'-variation' if '@' in meta['name'] else meta['name']+'@red-brick-variation')
        result.mesh(meta,[remap(level,FINISHES[mid],metres[mid]) for level in levels])
    decal = tagged('Wall weather decals',253)
    recipes = (
        ('masonry-grime-large',3.8,1.7,(522,522,492,145),lambda size:stain('SurfaceImperfections001',size,False)),
        ('masonry-leak-large',1.45,3.25,(522,677,492,164),lambda size:stain('Leaking001',size,True)),
        ('masonry-repair-large',1.65,1.15,(522,851,492,163),repair),
    )
    for j,(name,width,height,rect,build_map) in enumerate(recipes,len(sources)):
        x,y,w,h = rect
        a,b = build_map((w,h))
        color.paste(a,(x,y))
        packed.paste(b,(x,y))
        verts = [(-width/2,0,0),(-width/2,height,0),(width/2,height,0),(width/2,0,0)]
        uv = [((x+u*w)/1024,(y+v*h)/1024) for u,v in ((0,1),(0,0),(1,0),(1,1))]
        convert(result,'decal/'+name,FIRST+j,[[mesh(verts,[(0,1,2,3)],decal,False,uv)]],origin=(0,0,0))
    result.surface(SID,'Scanned masonry finish variations and large weather marks',1,color,packed)
    result.material(SID,SID)
    result.material(253,SID,kind='masked')
    publish([result],directory,'masonry-variation',CONTRACT)
    color.save(picture)


if __name__=='__main__':
    build(*(Path(x) for x in sys.argv[sys.argv.index('--')+1:]))
