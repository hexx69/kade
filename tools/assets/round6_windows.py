"""Build and measure the 25 m apartment-window detail level."""
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw

from convert import CONTRACT, bake, game
from facades import PREFIX, ROOM, LAMP, tagged, swatch
from lod_pass import lod_stream, raw_pack, unpack_mesh
from lod_validate import Geometry
from pack import VERT, publish, require
from review import load_stage, reconstruct, street
from round2 import load
from shapes import box, clear, mesh

WINDOWS = {'window-centered-large-01':25,'window-centered-small-01':22}
ROOMS = ('window-room-curtains','window-room-blinds')
INCLUDES = set(WINDOWS).union(ROOMS)


def threshold(definition, distance):
    return math.dist(definition['min'],definition['max'])/(2*distance*math.tan(math.radians(25)))


def piece(minimum, maximum, material):
    return box(tuple((a+b)/2 for a,b in zip(minimum,maximum)),
               tuple(b-a for a,b in zip(minimum,maximum)),material,0)


def extrude(profile, axis, lo, hi, material, cap=False):
    points = [(t,u,v) if axis == 0 else (u,t,v) for t in (lo,hi) for u,v in profile]
    n=len(profile)
    faces=[(i,i+1,n+i+1,n+i) if axis == 1 else (i,n+i,n+i+1,i+1) for i in range(n-1)]
    if cap:
        faces.extend((tuple(reversed(range(n))),tuple(range(n,2*n))))
    return mesh(points,faces,material,False,[(i%2,i/n) for i in range(2*n)])


def matches(source, level, ceiling=.02):
    a,b=Geometry(source),Geometry(level)
    error=max(a.distance_from(b),b.distance_from(a))
    for g,h in ((a,b),(b,a)):
        points=list(g.points)
        for i,j,k in g.faces:
            p,q,r=[g.points[n] for n in (i,j,k)]
            points.extend(((p+q+r)/3,(p+q)*.5,(q+r)*.5,(p+r)*.5))
        worst=sorted((h.tree.find_nearest(p)[3],tuple(round(v,3) for v in p)) for p in points)[-8:]
        print('worst samples',worst,flush=True)
    return error, error <= ceiling


def window(definition, blob):
    old=[lod_stream(l,blob) for l in definition['lods']]
    outer=old[0][4][0]
    glass=old[0][4][1]
    require(len(old)==4 and len(old[0][4])==2,'Unexpected source window partitions')
    large=definition['name'].endswith('large-01')
    screen=threshold(definition,WINDOWS[definition['name'].removeprefix(PREFIX)])
    frame=tagged('Original window joinery',outer['material'])
    width=1. if large else .5
    x0,x1=1.5-width,1.5+width
    objects=[]
    for x in (x0,1.5,x1) if large else (x0,x1):
        left,right=(x-.060,x+.060) if math.isclose(x,1.5) else (x,x+.120) if x<1.5 else (x-.120,x)
        profile=[(left,.240),(left,-.036),(left+.014,-.050),
                 (right-.014,-.050),(right,-.036),(right,.240)]
        objects.append(extrude(profile,1,.51,1.79,frame))
        nose=[(1.79,.24),(1.79,-.056),(1.87,-.081),(1.99,-.124),(2.03,-.122),
              (2.09,-.08),(2.09,.24)]
        objects.append(extrude(nose,0,left,right,frame,True))
    sill=[(.43,.24),(.43,-.075),(.437,-.08),(.503,-.08),(.51,-.075),(.51,.24)]
    objects.append(extrude(sill,0,x0-.020,x1+.020,frame))
    base=[(0,.22),(0,-.08),(.020,-.06),(.105,-.06),(.121,-.04),
          (.33,-.04),(.35,-.06),(.43,-.06),(.43,.22)]
    objects.append(extrude(base,0,x0,x1,frame,True))
    lintel=[(2.09,.24),(2.09,-.107),(2.20,-.12),(2.27,-.12),
            (2.27,-.15),(2.30,-.15),(2.30,.24)]
    points=[(1.5+side*(width+(.02 if y<2.2 else .06)),y,z)
            for side in (-1,1) for y,z in lintel]
    n=len(lintel)
    faces=[(i,n+i,n+i+1,i+1) for i in range(n-1)]
    faces.extend((tuple(reversed(range(n))),tuple(range(n,2*n))))
    objects.append(mesh(points,faces,frame,False,[(i%2,i/n) for i in range(2*n)]))
    centres=(1.03,1.97) if large else (1.5,)
    sash_width=.84 if large else .78
    for c in centres:
        left,right=c-sash_width*.5,c+sash_width*.5
        for bottom,top,z in ((1.2825,2.098,.065),(.4973,1.3127,.121)):
            # The four short rails form an opening around the original glass.
            points=[(left,bottom,z),(right,bottom,z),(right,top,z),(left,top,z),
                    (left+.072,bottom+.066,z),(right-.072,bottom+.066,z),
                    (right-.072,top-.071,z),(left+.072,top-.071,z)]
            objects.append(mesh(points,[(i,(i+1)%4,(i+1)%4+4,i+4)[::-1] for i in range(4)],
                                frame,False,[(v[0],v[1]) for v in points]))
    # Project source UVs and tangent frames over each retained section.
    rows=list(VERT.iter_unpack(old[0][1]))
    source_points=[Vector(v[:3]) for v in rows]
    source_faces=list(struct.iter_unpack('<3I',old[0][3][:outer['indexCount']*4]))
    tree=BVHTree.FromPolygons(source_points,source_faces,all_triangles=True)
    for obj in objects:
        uv=obj.data.uv_layers.active
        for poly in obj.data.polygons:
            center=Vector(game(obj.matrix_world@poly.center))
            _,_,source_index,_=tree.find_nearest(center)
            match=source_faces[source_index]
            location=[source_points[i] for i in match]
            ab,ac=location[1]-location[0],location[2]-location[0]
            den=ab.length_squared*ac.length_squared-ab.dot(ac)**2
            for li in poly.loop_indices:
                p=Vector(game(obj.matrix_world@obj.data.vertices[obj.data.loops[li].vertex_index].co))
                delta=p-location[0]
                if den>1e-10:
                    v=(ac.length_squared*ab.dot(delta)-ab.dot(ac)*ac.dot(delta))/den
                    w=(ab.length_squared*ac.dot(delta)-ab.dot(ac)*ab.dot(delta))/den
                    result=[rows[match[0]][ch]+v*(rows[match[1]][ch]-rows[match[0]][ch])
                            +w*(rows[match[2]][ch]-rows[match[0]][ch]) for ch in (11,12)]
                else:
                    result=rows[match[0]][11:13]
                uv.data[li].uv=tuple(max(.002,min(.998,c)) for c in result)
    baked,_=bake(objects,False,1,screen,1,(0,0,0),definition['min'][1])
    _,verts,_,ix,parts=baked
    indices=list(struct.iter_unpack('<I',old[0][3][glass['firstIndex']*4:]))
    unique=list(dict.fromkeys(i for i, in indices))
    lookup={i:n+len(verts)//VERT.size for n,i in enumerate(unique)}
    glass_vertices=b''.join(VERT.pack(*rows[i]) for i in unique)
    level=(screen,verts+glass_vertices,b'',
           ix+b''.join(struct.pack('<I',lookup[i]) for i, in indices),
           parts+[dict(glass,firstIndex=len(ix)//4)])
    error,_=matches(old[0],level)
    print(f'{definition["name"]} {len(level[3])//12} triangles, {error*100:.2f} cm bidirectional error',flush=True)
    return [old[0],old[1],level,old[3]]


def room(definition,blob):
    old=[lod_stream(l,blob) for l in definition['lods']]
    screen=threshold(definition,10)
    matte=tagged('Room furnishings',ROOM)
    lamp=tagged('Tungsten practical',LAMP)
    objects=[swatch(piece((.525,.05,.625),(2.475,2.35,.6575),matte),(699,547))]
    if definition['name'].endswith('curtains'):
        for left,right,bottom in ((.52,1.07,.26),(1.94,2.48,.16)):
            points=[(x,y,.29+dz) for x,dz in ((left,0),((left+right)*.5,.02),(right,0))
                    for y in (bottom,2.12)]
            objects.append(swatch(mesh(points,[(0,1,3,2),(2,3,5,4)],matte,False,
                                       [(i//2*.5,i%2) for i in range(6)]),(760,547)))
        objects.append(swatch(piece((.53,2.133,.283),(2.47,2.167,.317),matte),(823,547)))
        points=[(1.86+r*math.cos(i*math.tau/6),y,.49+r*math.sin(i*math.tau/6))
                for y,r in ((.971,.183),(1.229,.109)) for i in range(6)]
        objects.append(swatch(mesh(points,[(i,(i+1)%6,(i+1)%6+6,i+6) for i in range(6)],
                                   lamp,False,[(i%6/6,i//6) for i in range(12)]),(885,547)))
    else:
        for i in range(15):
            y,z=1.03+i*.073,.219-i%3*.004
            points=[(.54,y-.025,z),(.54,y+.025,z),(2.46,y+.025,z),(2.46,y-.025,z)]
            objects.append(swatch(mesh(points,[(0,1,2,3)],matte,False,[(0,0),(0,1),(1,1),(1,0)]),(947,547)))
        objects.append(swatch(piece((.50,2.1375,.213),(2.50,2.2025,.287),matte),(823,547)))
    level,_=bake(objects,False,1,screen,1,(0,0,0),definition['min'][1])
    require(len(level[3])//12<=60,'Room detail exceeds 60 triangles')
    print(definition['name'],len(level[3])//12,'triangles at 10 m',flush=True)
    return [old[0],level,(min(screen*.5,old[-1][0]),*level[1:])]


def build(directory, rooms_only=False):
    packs,replaced=[],[]
    for path,index,blob in load(directory):
        if not any(m['name'].removeprefix(PREFIX) in INCLUDES for m in index['meshes']):
            continue
        pack=raw_pack(index,blob)
        for definition in index['meshes']:
            name=definition['name'].removeprefix(PREFIX)
            levels=[lod_stream(l,blob) for l in definition['lods']]
            if name in ROOMS or (name in WINDOWS and not rooms_only):
                clear()
                levels=(window if name in WINDOWS else room)(definition,blob)
            metadata={k:v for k,v in definition.items() if k!='lods'}
            for level in levels:
                for row in VERT.iter_unpack(level[1]):
                    metadata['min']=[min(x,y) for x,y in zip(metadata['min'],row[:3])]
                    metadata['max']=[max(x,y) for x,y in zip(metadata['max'],row[:3])]
            pack.mesh(metadata,levels)
        packs.append(pack)
        replaced.append(path.name)
    require(packs,'Window source pack missing')
    publish(packs,directory,'round6-windows',CONTRACT,replace_files=replaced)


def contact(before,after):
    report=Path('review/round6')
    report.mkdir(parents=True,exist_ok=True)
    names=[PREFIX+name for name in (*WINDOWS,*ROOMS)]
    from round4_review import WALL, assets, place
    source, materials=assets(before)
    small_wall=WALL.replace('large','small')
    source.update((d['name'],(d,blob)) for _,index,blob in load(before)
                  for d in index['meshes'] if d['name']==small_wall)
    width,height=320,270
    sheet=Image.new('RGB',(2*width,4*(height+20)),'#202730')
    draw=ImageDraw.Draw(sheet)
    for row,name in enumerate(names):
        short=name.removeprefix(PREFIX)
        for col,(stage,lod) in enumerate(((before,1),(after,2))):
            clear()
            m=load_stage(None,{name},directory=stage)[name]
            wall=small_wall if short=='window-centered-small-01' and small_wall in source else WALL
            place(source,materials,wall,0,0,0)
            reconstruct(*m,level=col if short in ROOMS else lod)
            if short in ROOMS:
                front=load_stage(None,{PREFIX+'window-centered-large-01'},directory=before)
                reconstruct(*next(iter(front.values())),level=1)
            distance=10 if short in ROOMS else 25
            angle=math.radians(22)
            target=(1.5,1.32,0)
            location=(target[0]+distance*math.sin(angle),target[1]+.4,-distance*math.cos(angle))
            file=f'window-test-{row}-{col}.png'
            # A crop of the 1080p viewing cone keeps the relevant pixels readable.
            fov=math.degrees(2*math.atan(math.tan(math.radians(25))*height/1080))
            street(target,location,fov,f'round6/{file}',night=False,width=width,height=height,
                   samples=9,match='late sun',dry_ground=True,readable_fill=True)
            x,y=col*width,row*(height+20)
            with Image.open(report/file) as frame:
                sheet.paste(frame,(x,y))
            draw.text((x+4,y+height+3),f'{distance} m / {short} / {["current","candidate"][col]}',fill='white')
    sheet.save(report/'windows.jpg',quality=95)


if __name__=='__main__':
    directory,*args=sys.argv[sys.argv.index('--')+1:]
    if args and args[0]=='contact':
        contact(Path(directory),Path(args[1]))
    else:
        build(Path(directory),'candidate' not in args)
