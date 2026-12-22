"""Photograph the contact poses of the validated activity bank."""
import math
from pathlib import Path
import sys

import bpy
from PIL import Image, ImageDraw

from motion import BY_ID, clip, load
from review import captured_pose, load_stage, reconstruct, street
from shapes import box, clear, tube
from round6_motion import CONTACT, HALF_HAND, REST, DOWN, TAKES, unpack
from convert import BONE

FRAMES={
    'CARRY': (.05,.40,.71),
    'SLEEP': (.12,.45,.75),
    'FEED_BIRDS': (.13,.48,.72),
    'LEAN_SILL': (.15,.40,.70),
    'HAND_OVER': (.15,.51,.73),
    'SWEEP': (.01,.26,.76),
}


def guide_material():
    m=bpy.data.materials.new('Contact guide')
    m.diffuse_color=(.28,.16,.066,1)
    return m


def guide_transform(frame, transform, name):
    _, q=unpack(frame)
    centre=transform(REST['HAND_R']+DOWN*HALF_HAND,
                     (BONE['HAND_R'],0,0,0,255,0,0,0))
    from mathutils import Vector
    return centre,q['HAND_R']@Vector(CONTACT[name])+centre,q['HAND_R']


def guides(name, frame, transform, assets):
    centre,p,q=guide_transform(frame,transform,name)
    mat=guide_material()
    if name=='CARRY':
        box(p,(.35,.21,.24),mat,.004)
    elif name=='SLEEP' and 'prop/slatted-bench/main' in assets:
        bench=reconstruct(*assets['prop/slatted-bench/main'])
        from convert import blender
        bench.location=blender((.02,0,.09))
    elif name=='LEAN_SILL':
        box((0,1.06,-.36),(1.22,.080,.40),mat,.004)
    elif name=='SWEEP':
        from mathutils import Vector
        top=p+q@Vector((0,1.36,0))
        tube(p,top,.012,mat,sides=8)
        box((p.x,.019,p.z),(.20,.038,.07),mat,.003)
    else:
        box(p,(.043,.010,.026),mat,.002)


def review(bank,directory):
    names={'character/kade','character/finn/head','character/finn/hair','prop/slatted-bench/main'}
    sheet_path=Path('review/round6')
    sheet_path.mkdir(parents=True,exist_ok=True)
    width,height=265,235
    sheet=Image.new('RGB',(4*width,6*(height+20)),'#242a33')
    label=ImageDraw.Draw(sheet)
    captures={BY_ID[c[0]]:c for c in load(bank.read_bytes()) if BY_ID[c[0]] in FRAMES}
    donors={take[0]:clip(*take)[4] for take in TAKES}
    assets=load_stage(None,names,directory=directory)
    for i,(clip_name,phases) in enumerate(FRAMES.items()):
        for j,t in enumerate((phases[1],*phases)):
            clear()
            frames=donors[clip_name] if j==0 else captures[clip_name][4]
            raw=frames[min(len(frames)-1,int(t*len(frames)))]
            transform=captured_pose(raw)
            for name in names-{'prop/slatted-bench/main'}:
                reconstruct(*assets[name],pose=transform)
            if j:
                guides(clip_name,raw,transform,assets)
            y=.54 if j and clip_name=='SLEEP' else .86
            distance=2
            angle=math.radians(43 if clip_name!='SLEEP' else 23)
            camera=(distance*math.sin(angle),y+.21,-distance*math.cos(angle))
            filename=f'{clip_name}-{j}.png'
            street((0,y,-.08),camera,46, f'round6/{filename}',night=False,width=width,height=height,
                   samples=6,match='late sun',readable_fill=True,dry_ground=True)
            x,y=j*width,i*(height+20)
            with Image.open(sheet_path/filename) as picture:
                sheet.paste(picture,(x,y))
            caption=f'{clip_name} / {"donor" if j==0 else f"{t:.0%}"}'
            label.text((x+5,y+height+2),caption,fill='white')
    sheet.save(sheet_path/'activities.jpg',quality=94)


if __name__=='__main__':
    path,stage=sys.argv[sys.argv.index('--')+1:]
    review(Path(path),Path(stage))
