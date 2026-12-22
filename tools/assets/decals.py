"""Build translucent placement decals from registered scans and original artwork."""
from io import BytesIO
import json
import math
from pathlib import Path
import sys
import zipfile

import bpy
from PIL import Image,ImageDraw,ImageFilter,ImageOps
from convert import BASE,CONTRACT,convert,registered
from pack import Pack,publish,require
from planned import fetch
from shapes import clear,mesh

POLY=('cracked_concrete','leaf_scattered_gravel')
AMBIENT=('Leaking001','SurfaceImperfections001')
DIR=Path('sources')
MID=BASE+160


def stage():
    for slug in POLY:
        folder=DIR/'polyhaven'/slug
        info=json.loads(fetch('https://api.polyhaven.com/files/'+slug,folder/'files.json'))
        author='Dimitrios Savva'
        for key in ('Diffuse','nor_gl','arm'):
            item=info[key]['1k']['jpg']
            path=folder/item['url'].rsplit('/',1)[1]
            fetch(item['url'],path,item['size'],item['md5'])
            print(f'| {path} | https://polyhaven.com/a/{slug} | {author} | CC0 | 2026-12-22 |',flush=True)
    for slug in AMBIENT:
        folder=DIR/'ambientcg'/slug
        meta=json.loads(fetch(f'https://ambientcg.com/api/v2/full_json?id={slug}&include=downloadData',folder/'files.json'))
        item=meta['foundAssets'][0]
        spec=next(x for x in item['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads']
                  if x['attribute']=='1K-JPG')
        archive=fetch(spec['fullDownloadPath'],folder/spec['fileName'],spec['size'])
        with zipfile.ZipFile(BytesIO(archive)) as zf:
            for f in zf.infolist():
                filename=Path(f.filename).name
                if f.is_dir() or not filename.lower().endswith(('.jpg','.png')):
                    continue
                require(0<f.file_size<12_000_000,'archive map limit')
                path=folder/filename
                path.write_bytes(zf.read(f))
                print(f'| {path} | https://ambientcg.com/view?id={slug} | Lennart Demes | CC0 | 2026-12-22 |',flush=True)


def read(source,size,mode='RGB'):
    registered(str(source))
    with Image.open(source) as im:
        return im.convert(mode).resize(size,Image.Resampling.LANCZOS)


def radial_alpha(size,level,fn):
    w,h=size
    alpha=bytearray()
    for j in range(h):
        for i in range(w):
            d=math.hypot((i-w/2)/(w*.499),(j-h/2)/(h*.499))
            t=max(0,min(1,(1-d)/.38))
            alpha.append(max(0,min(255,round(t*t*(3-2*t)*level*fn(i,j)))))
    return Image.frombytes('L',size,alpha)


def scans(slug,size,leaf):
    folder=DIR/'polyhaven'/slug
    meta=json.loads((folder/'files.json').read_text())
    def ph(key):
        return read(folder/meta[key]['1k']['jpg']['url'].rsplit('/',1)[1],size)
    color,n,arm=ph('Diffuse'),ph('nor_gl'),ph('arm')
    rgb=color.load()
    cavity=arm.getchannel('R').load()
    if leaf:
        def strength(x,y):
            r,g,b=rgb[x,y]
            return max(0,min(1,(r-b-10)/33))*max(0,min(1,(r-g+2)/24))
        alpha=radial_alpha(size,228,strength)
    else:
        alpha=radial_alpha(size,221,lambda x,y:max(0,min(1,(161-cavity[x,y])/43)))
    a=Image.merge('RGBA',(*color.split(),alpha))
    b=Image.merge('RGBA',(n.getchannel('R'),ImageOps.invert(n.getchannel('G')),arm.getchannel('G'),arm.getchannel('B')))
    return a,b


def stain(slug,size,leak,rust=False):
    folder=DIR/'ambientcg'/slug
    names=sorted(folder.glob('*.jpg'))+sorted(folder.glob('*.png'))
    masks=[n for n in names if any(x in n.name.lower() for x in ('opacity','alpha','mask'))]
    if not masks:
        masks=[n for n in names if any(x in n.name.lower() for x in ('roughness','color'))]
    require(masks,f'no source mask image {slug}')
    selected=masks[0]
    raw=read(selected,size,'L')
    if not any(x in selected.name.lower() for x in ('opacity','alpha','mask')):
        raw=ImageOps.invert(raw)
    w,h = size
    # Keep the scan's feathering and soften faint JPEG/block boundaries.
    raw = raw.filter(ImageFilter.GaussianBlur(max(.8, min(size)*.012)))
    intensity = raw.load()
    peak = 146 if rust else 121 if leak else 96

    def density(x,y):
        scan = (intensity[x,y]/255)**.85
        mottling = .77+.15*math.sin(.13*x+.06*y)+.08*math.cos(.079*x-.21*y)
        if not leak:
            return scan*mottling
        downward = y/max(1,h-1)
        return scan*mottling*(1-.53*downward)
    alpha=radial_alpha(size,peak,density)
    shade = (113,50,25) if rust else (60,49,39) if leak else (45,39,35)
    a=Image.new('RGBA',size,(*shade,0))
    a.putalpha(alpha)
    rough_path=next((path for path in names if 'roughness' in path.name.lower()),None)
    rough=read(rough_path,size,'L').point(lambda x: round(170+.18*x)) if rough_path else Image.new('L',size,213)
    flat=Image.new('L',size,128)
    return a,Image.merge('RGBA',(flat,flat,rough,Image.new('L',size)))


def poster(size):
    a=Image.new('RGBA',size,(0,0,0,0))
    d=ImageDraw.Draw(a)
    w,h=size
    polygon=[(13,11),(w-16,12),(w-12,h-24),(w-32,h-13),(25,h-17),(13,h-45),(16,29)]
    d.polygon(polygon,fill=(171,159,124,246))
    d.rectangle((22,30,w-24,63),fill=(91,57,44,255))
    d.text((31,43),'YARD SALE',fill=(233,220,185,255))
    d.text((31,83),'SATURDAY',fill=(63,54,43,255))
    d.text((31,102),'8 UNTIL NOON',fill=(63,54,43,255))
    d.text((31,133),'TOOLS  BOOKS',fill=(88,69,53,255))
    # Missing fibres follow the tear instead of drawing hard straight borders.
    for x,y,r in ((15,43,9),(w-17,105,7),(w-24,h-22,13),(54,h-17,17),(15,h-62,5)):
        d.polygon(((x-r,y),(x,y-r),(x+r,y-3),(x+2,y+r)), fill=(155,145,118,0))
    a.putalpha(a.getchannel('A').filter(ImageFilter.GaussianBlur(.75)))
    return a,Image.new('RGBA',size,(128,128,223,0))


def build(out):
    (bpy.ops.wm.read_factory_settings(use_empty=True))
    pack=Pack()
    a=Image.new('RGBA',(1024,1024),(0,0,0,0))
    b=Image.new('RGBA',(1024,1024),(128,128,172,0))
    materials=[
        ('concrete-crack',2,2,(2,2,508,508),lambda size:scans(POLY[0],size,False)),
        ('wall-leak',.8,1.2,(514,2,508,508),lambda size:stain(AMBIENT[0],size,True)),
        ('ground-stain',1.1,.8,(2,514,508,508),lambda size:stain(AMBIENT[1],size,False)),
        ('leaf-litter',.9,.6,(514,514,508,250),lambda size:scans(POLY[1],size,True)),
        ('fly-poster',.42,.59,(514,768,252,252),poster)]
    mat=bpy.data.materials.new('Translucent scanned decals')
    mat['kpk_id']=MID
    for i,(label,width,height,region,maps) in enumerate(materials):
        clear()
        x,y,w,h=region
        aa,bb=maps((w,h))
        a.paste(aa,(x,y))
        b.paste(bb,(x,y))
        points=[(-width/2,0,0),(-width/2,height,0),(width/2,height,0),(width/2,0,0)]
        uv=[((x+u*w)/1024,(y+v*h)/1024) for u,v in [(0,1),(0,0),(1,0),(1,1)]]
        obj=mesh(points,[(0,1,2,3)],mat,False,uv)
        bpy.context.view_layer.update()
        convert(pack,'decal/'+label,CONTRACT['MESH_ASSET_BASE']+350+i,[[obj]],origin=(0,0,0))
    pack.surface(MID,'Approval block decals',1,a,b)
    pack.material(MID,MID,kind='masked')
    publish([pack],out,'block-decals',CONTRACT)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    if args==['stage']:
        stage()
    else:
        build(Path(args[0]) if args else Path('out'))
