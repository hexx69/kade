"""Stock crates and bicycle, plus the approval block's invented street graphics."""
import json
from pathlib import Path
import struct

from PIL import Image, ImageDraw
from convert import CONTRACT, convert
from diner import face_uv
from facades import tagged
from glb_atlas import source
from kit import gltf, surface_materials
from pack import Pack, publish
from shapes import box, clear, mesh, tube

FIRST=CONTRACT['MESH_ASSET_BASE']+720


def build(directory):
    pack=Pack()
    a=Image.new('RGBA',(1024,1024),(83,75,59,255))
    b=Image.new('RGBA',(1024,1024),(128,128,168,0))
    sid=216
    mid=sid
    for i,(slug,name) in enumerate([
        ('cardboard_box_01','cardboard-box-01'),
        ('plastic_crate_01','milk-crate'),
        ('wooden_crate_01','crate'),
    ]):
        path,doc,objects=gltf(slug)
        parts=list(objects.values())
        mid=surface_materials(path,doc,parts,pack,mid,slug,(sid,a,b,(i*340,0,340,510)))
        convert(pack,'prop/'+name+'/main',FIRST+i,[parts],ratios=(1,.40,.07))
    bike=Path('sources/grab3d/mountain-bike/mountain-bike.glb').read_bytes()
    doc=json.loads(bike[20:20+struct.unpack_from('<I',bike,12)[0]])
    bike=source('mountain-bike',(a,b,(1,513,510,509)),{m['name']:mid for m in doc['materials']})
    pack.material(mid,sid)
    convert(pack,'vehicle/street-bike/main',FIRST+3,[bike],ratios=(1,.40,.09))
    clear()
    metal=tagged('Painted street metal',mid)
    draw=ImageDraw.Draw(a)
    for x,y,color in [(521,523,(69,75,73)),(581,523,(70,93,106)),(641,523,(45,40,34))]:
        draw.rectangle((x,y,x+48,y+48),fill=(*color,255))
    draw.rectangle((520,594,738,728),fill=(208,203,176,255),outline=(99,99,76,255),width=4)
    draw.text((536,604),'CITY PARKING',fill=(49,52,45,255),stroke_width=1)
    draw.text((536,636),'2 HR METERED',fill=(49,52,45,255))
    draw.text((536,658),'08:00 - 18:00',fill=(49,52,45,255))
    draw.rectangle((755,594,977,727),fill=(179,173,151,255),outline=(56,51,43,255),width=4)
    draw.text((774,609),'THE NIGHT LEDGER',fill=(36,32,28,255),stroke_width=1)
    draw.text((776,650),'LOCAL EDITION',fill=(36,32,28,255))
    draw.text((776,685),'ONE FIFTY',fill=(36,32,28,255))
    post=face_uv(tube((0,0,0),(0,2.17,0),.024,metal),521,523)
    plate=mesh([(.22,1.83,-.027),(.22,2.20,-.027),(-.22,2.20,-.027),(-.22,1.83,-.027)],
               [(0,1,2,3)],metal,False,uv=[(u/1024,v/1024) for u,v in [(521,728),(521,595),(738,595),(738,728)]])
    convert(pack,'street/metered-parking-sign/main',FIRST+4,[[post,plate]],ratios=(1,.4,.12))
    base=face_uv(tube((0,0,0),(0,1.03,0),.035,metal),521,523)
    meter=face_uv(box((0,1.07,0),(.19,.31,.125),metal,.053),581,523)
    face=face_uv(box((0,1.10,-.066),(.098,.092,.011),metal,.008),641,523)
    coin=face_uv(box((0,.99,-.066),(.041,.009,.009),metal,.002),641,523)
    convert(pack,'street/parking-meter/main',FIRST+5,[[base,meter,face,coin]],ratios=(1,.4,.12))
    cabinet=face_uv(box((0,.49,0),(.48,.94,.43),metal,.017),581,523)
    cap=face_uv(box((0,1.005,0),(.51,.09,.45),metal,.018),581,523)
    latch=face_uv(tube((-.16,.47,-.226),(-.16,.57,-.226),.018,metal),521,523)
    label=mesh([(.19,.485,-.217),(.19,.718,-.217),(-.19,.718,-.217),(-.19,.485,-.217)],
               [(0,1,2,3)],metal,False,uv=[(u/1024,v/1024) for u,v in [(756,726),(756,595),(976,595),(976,726)]])
    convert(pack,'prop/newspaper-box/main',FIRST+6,[[cabinet,cap,latch,label]],ratios=(1,.4,.12))
    pack.surface(sid,'Approval-block street hardware and reused stock',1,a,b)
    publish([pack],directory,'round2-street',CONTRACT)
