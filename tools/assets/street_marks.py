"""Original street decals plus the licensed pigeon and yard laundry."""
import json
from pathlib import Path
import random
import struct

from PIL import Image, ImageDraw, ImageFont
from convert import CONTRACT, convert
from facades import tagged
from glb_atlas import source
from pack import Pack, publish
from shapes import clear, mesh

SID,MARKS,STOCK=230,230,231
FIRST=CONTRACT['MESH_ASSET_BASE']+740


def register_materials(slug,provider):
    data=(Path('sources')/provider/slug/(slug+'.glb')).read_bytes()
    doc=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
    return {(m.get('name') or f'Material_{i}'):STOCK for i,m in enumerate(doc['materials'])}


def build(directory):
    pack=Pack()
    a=Image.new('RGBA',(1024,1024),(64,57,47,0))
    b=Image.new('RGBA',(1024,1024),(128,128,177,0))
    pack.material(MARKS,SID,kind='masked')
    pack.material(STOCK,SID)
    for i,(name,slug,provider) in enumerate([('animal/city-pigeon/main','city-pigeon','mint'),
                                            ('prop/laundry-line/main','clothesline','grab3d')]):
        rect=(i*512+3,3,506,506)
        objects=source(slug,(a,b,rect),register_materials(slug,provider),provider)
        convert(pack,name,FIRST+i,[objects],ratios=(1,.26,.033))
    clear()
    mat=tagged('Original street print',MARKS)
    font=ImageFont.load_default(size=34)
    small=ImageFont.load_default(size=18)
    draw=ImageDraw.Draw(a)
    draw.rectangle((16,540,165,770),fill=(176,162,120,255))
    draw.rectangle((24,550,157,760),outline=(74,49,45,255),width=5)
    draw.text((35,575),'NIGHT',fill=(60,48,40,255),font=font)
    draw.text((33,613),'BUS',fill=(60,48,40,255),font=font)
    draw.text((34,669),'FRI 11 PM',fill=(60,48,40,255),font=small)
    draw.text((34,700),'LAST STOP',fill=(60,48,40,255),font=small)
    draw.rounded_rectangle((205,540,330,632),radius=15,fill=(134,81,52,255))
    draw.text((221,566),'FIX IT',fill=(208,184,124,255),font=small)
    draw.line([(365,728),(437,552),(510,728),(365,728)],fill=(196,192,176,210),width=5)
    draw.line([(435,586),(435,658)],fill=(212,203,182,225),width=5)
    draw.ellipse((432,679,439,687),fill=(213,203,183,200))
    noise=random.Random(553)
    for _ in range(925):
        x,y=noise.randrange(15,514),noise.randrange(536,772)
        r,g,blue,alpha=a.getpixel((x,y))
        if alpha:
            a.putpixel((x,y),(r,g,blue,alpha//noise.randint(1,4)))
    marks=[('yard-night-bus-poster',(12,536,170,774),.35,.53),
           ('yard-fix-it-sticker',(201,536,334,636),.12,.09),
           ('yard-chalk-mark',(358,544,516,736),.31,.38)]
    for i,(name,(l,t,r,bot),w,h) in enumerate(marks):
        pts=[(w*.5,0,0),(w*.5,h,0),(-w*.5,h,0),(-w*.5,0,0)]
        if i==2:
            pts=[(x,0,y-h*.5) for x,y,_ in pts]
        uv=[(u/1024,v/1024) for u,v in ((l,bot),(l,t),(r,t),(r,bot))]
        obj=mesh(pts,[(0,1,2,3)],mat,False,uv=uv)
        convert(pack,'decal/'+name,FIRST+i+2,[[obj]],origin=(0,0,0),ratios=(1,1,1))
    pack.surface(SID,'Street prints and yard stock',1,a,b,
                 cutouts=tuple((l,t,r-l,bot-t) for _,(l,t,r,bot),_,_ in marks))
    publish([pack],directory,'round2-details',CONTRACT)
