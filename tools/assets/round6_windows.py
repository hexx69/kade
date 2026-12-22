"""Build and measure the 25 m apartment-window detail level."""
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import closest_point_on_tri
from PIL import Image, ImageDraw

from convert import CONTRACT, bake, game
from facades import PREFIX, ROOM, LAMP, tagged, swatch
from lod_pass import lod_stream, raw_pack, unpack_mesh
from lod_validate import Geometry
from pack import VERT, publish, require
from review import load_stage, reconstruct, street
from round2 import load
from round6_collars import available
from tree_cards import channel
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


def window(definition, index, blob, muntin_mid, atlas):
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
        profile=[(left,.240),(left,-.050),(right,-.050),(right,.240)]
        objects.append(extrude(profile,1,.51,1.79,frame))
        # Keep the side plates, leaving the internal section where it joins
        # the straight upright open.
        nose=[(1.79,.24),(1.79,-.073),(1.95,-.115),(2.025,-.123),(2.09,-.080),(2.09,.24)]
        points=[(x1p,y,z) for x1p in (left,right) for y,z in nose]
        faces=[(i,i+6,i+7,i+1) for i in range(1,4)]
        faces.extend((tuple(reversed(range(6))),tuple(range(6,12))))
        objects.append(mesh(points,faces,frame,False,[(i%2,i/12) for i in range(12)]))
    sill=[(.43,.24),(.43,-.078),(.51,-.078),(.51,.24)]
    objects.append(extrude(sill,0,x0-.020,x1+.020,frame,True))
    base=[(0,.22),(0,-.067),(.121,-.040),(.33,-.040),(.43,-.060),(.43,.22)]
    objects.append(extrude(base,0,x0,x1,frame,True))
    lintel=[(2.09,.24),(2.09,-.107),(2.245,-.121),(2.27,-.136),(2.30,-.15),(2.30,.24),(2.20,.24)]
    points=[(1.5+side*(width+(.02 if y<2.27 else .06)),y,z)
            for side in (-1,1) for y,z in lintel]
    n=len(lintel)
    faces=[(i,n+i,n+i+1,i+1) for i in range(n-2)]
    faces.extend((tuple(reversed(range(n))),tuple(range(n,2*n))))
    objects.append(mesh(points,faces,frame,False,[(i%2,i/n) for i in range(2*n)]))
    for left,right in ((x0-.060,x0-.020),(x1+.020,x1+.060)):
        points=[(left,2.27,.042),(right,2.27,.042),(right,2.27,.240),(left,2.27,.240)]
        objects.append(mesh(points,[(0,1,2,3)],frame,False,[(0,0),(0,1),(1,1),(1,0)]))
    centres=(1.03,1.97) if large else (1.5,)
    sash_width=.84 if large else .78
    for c in centres:
        left,right=c-sash_width*.5,c+sash_width*.5
        for bottom,top,z in ((1.2825,2.098,.065),(.4973,1.3127,.119)):
            # The four short rails form an opening around the original glass.
            points=[(left,bottom,z),(right,bottom,z),(right,top,z),(left,top,z),
                    (left+.072,bottom+.066,z),(right-.072,bottom+.066,z),
                    (right-.072,top-.071,z),(left+.072,top-.071,z)]
            objects.append(mesh(points,[(i,(i+1)%4,(i+1)%4+4,i+4)[::-1] for i in range(4)],
                                frame,False,[(v[0],v[1]) for v in points]))
    for c in centres:
        left,right=c-sash_width*.5,c+sash_width*.5
        points=[(left,1.3127,.105),(left,1.3127,.148),
                (right,1.3127,.148),(right,1.3127,.105)]
        objects.append(mesh(points,[(0,1,2,3)],frame,False,[(0,0),(0,1),(1,1),(1,0)]))
    for c in centres:
        left,right=c-sash_width*.5,c+sash_width*.5
        points=[(left,1.2825,.050),(left,1.2825,.100),
                (right,1.2825,.100),(right,1.2825,.050)]
        objects.append(mesh(points,[(0,1,2,3)],frame,False,[(0,0),(0,1),(1,1),(1,0)]))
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
                delta=closest_point_on_tri(p,*location)-location[0]
                if den>1e-10:
                    v=(ac.length_squared*ab.dot(delta)-ab.dot(ac)*ac.dot(delta))/den
                    w=(ab.length_squared*ac.dot(delta)-ab.dot(ac)*ab.dot(delta))/den
                    result=[rows[match[0]][ch]+v*(rows[match[1]][ch]-rows[match[0]][ch])
                            +w*(rows[match[2]][ch]-rows[match[0]][ch]) for ch in (11,12)]
                else:
                    result=rows[match[0]][11:13]
                uv.data[li].uv=tuple(max(.002,min(.998,c)) for c in result)
    source_material=next(m for m in index['materials'] if m['id']==outer['material'])
    source_surface=next(s for s in index['surfaces'] if s['id']==source_material['surface'])
    original_a,original_b=(channel(source_surface,blob,key) for key in ('a','b'))
    tile_x,tile_y=(8,8) if large else (520,8)
    tw,th=496,496
    albedo,normals=atlas
    ap,bp=original_a.load(),original_b.load()
    out_a,out_b=albedo.load(),normals.load()
    first=centres[0]
    half=sash_width*.5-.070
    for j in range(th):
        y=2.030-(j+.5)/th*.679
        for i in range(tw):
            x=first-half+(i+.5)/tw*(2*half)
            hit,_,triangle,distance=tree.ray_cast(Vector((x,y,-.05)),Vector((0,0,1)),.151)
            if hit is None:
                continue
            ids=source_faces[triangle]
            p,q,r=(source_points[n] for n in ids)
            ab,ac,delta=q-p,r-p,hit-p
            den=ab.length_squared*ac.length_squared-ab.dot(ac)**2
            if abs(den)<1e-12:
                continue
            v=(ac.length_squared*ab.dot(delta)-ab.dot(ac)*ac.dot(delta))/den
            w=(ab.length_squared*ac.dot(delta)-ab.dot(ac)*ab.dot(delta))/den
            u0,v0=(rows[ids[0]][ch]+v*(rows[ids[1]][ch]-rows[ids[0]][ch])
                   +w*(rows[ids[2]][ch]-rows[ids[0]][ch]) for ch in (11,12))
            pixel=tuple(min(original_a.width-1,max(0,int(p*original_a.width))) for p in (u0,v0))
            out_a[tile_x+i,tile_y+j]=(*ap[pixel][:3],255)
            out_b[tile_x+i,tile_y+j]=bp[pixel]
    material=tagged('Source-baked sash bars',muntin_mid)
    u0,v0=(tile_x+.5)/1024,(tile_y+.5)/1024
    u1,v1=(tile_x+tw-.5)/1024,(tile_y+th-.5)/1024
    for c in centres:
        points=[(c-half,1.351,.072),(c-half,2.030,.072),(c+half,2.030,.072),(c+half,1.351,.072)]
        objects.append(mesh(points,[(0,1,2,3)],material,False,[(u0,v1),(u0,v0),(u1,v0),(u1,v1)]))
    baked,_=bake(objects,False,1,screen,1,(0,0,0),definition['min'][1])
    _,verts,_,ix,parts=baked
    indices=list(struct.iter_unpack('<I',old[0][3][glass['firstIndex']*4:]))
    unique=list(dict.fromkeys(i for i, in indices))
    vertex_base=len(verts)//VERT.size
    glass_vertices=bytearray()
    glass_faces=bytearray()
    if large:
        # The old upper glass used a polygon for every opening. At distance
        # the new opaque muntins mask a single pane behind each sash.
        panes=[tuple(rows[j] for j in dict.fromkeys(i for i, in indices[k:k+6]))
               for k in range(0,len(indices),6)]
        for centre in centres:
            for low,high,z in ((1.353,2.027,.0844),(.568,1.242,.1484)):
                left,right=centre-.345,centre+.345
                corners=((left,low),(left,high),(right,high),(right,low))
                upper=z<.10
                sample=next(pane for pane in panes if
                            (max(p[1] for p in pane)>1.9 if upper else max(p[1] for p in pane)<1.28)
                            and abs(sum(p[0] for p in pane)/len(pane)-centre)<.36)
                xmin,xmax=min(v[0] for v in sample),max(v[0] for v in sample)
                ymin,ymax=min(v[1] for v in sample),max(v[1] for v in sample)
                for x,y in corners:
                    u,v=(xmin if x==left else xmax),(ymin if y==low else ymax)
                    template=min(sample,key=lambda row:abs(row[0]-u)+abs(row[1]-v))
                    glass_vertices.extend(VERT.pack(x,y,z,*template[3:]))
                glass_faces.extend(struct.pack('<6I',*(vertex_base+i for i in (0,1,2,0,2,3))))
                vertex_base+=4
    else:
        for i in unique:
            x,y,z,*attrs=rows[i]
            glass_vertices.extend(VERT.pack(x,y,z+.014 if y<1.28 else z,*attrs))
        lookup={i:n+vertex_base for n,i in enumerate(unique)}
        glass_faces.extend(b''.join(struct.pack('<I',lookup[i]) for i, in indices))
    level=(screen,verts+glass_vertices,b'',ix+glass_faces,
           parts+[dict(glass,firstIndex=len(ix)//4,indexCount=len(glass_faces)//4)])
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
    baseline=list(load(directory))
    ids=available(baseline,'materials',CONTRACT['MATERIAL_ASSET_BASE'],256)
    surfaces=available(baseline,'surfaces',450,65536)
    for path,index,blob in baseline:
        if not any(m['name'].removeprefix(PREFIX) in INCLUDES for m in index['meshes']):
            continue
        pack=raw_pack(dict(index,materials=list(index['materials'])),blob)
        atlas,muntin_mid=None,None
        if not rooms_only and any(m['name'].removeprefix(PREFIX) in WINDOWS for m in index['meshes']):
            atlas=(Image.new('RGBA',(1024,1024),(84,71,53,0)),
                   Image.new('RGBA',(1024,1024),(128,128,172,0)))
            sid,muntin_mid=next(surfaces),next(ids)
            pack.material(muntin_mid,sid,kind='masked')
        for definition in index['meshes']:
            name=definition['name'].removeprefix(PREFIX)
            levels=[lod_stream(l,blob) for l in definition['lods']]
            if name in ROOMS or (name in WINDOWS and not rooms_only):
                clear()
                levels=(window(definition,index,blob,muntin_mid,atlas) if name in WINDOWS else room(definition,blob))
            metadata={k:v for k,v in definition.items() if k!='lods'}
            for level in levels:
                for row in VERT.iter_unpack(level[1]):
                    metadata['min']=[min(x,y) for x,y in zip(metadata['min'],row[:3])]
                    metadata['max']=[max(x,y) for x,y in zip(metadata['max'],row[:3])]
            pack.mesh(metadata,levels)
        if atlas is not None:
            pack.surface(sid,'Source-baked apartment sash bars',1,*atlas,
                         cutouts=((8,8,496,496),(520,8,496,496)))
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


def audit(directory):
    for _,index,blob in load(directory):
        for m in index['meshes']:
            if m['name'].removeprefix(PREFIX) not in WINDOWS:
                continue
            levels=[Geometry(lod_stream(m['lods'][i],blob)) for i in (0,2)]
            errors=[]
            for source,target in (levels,levels[::-1]):
                tree=BVHTree.FromPolygons(target.points,target.faces,all_triangles=True)
                maximum=0.
                for i,j,k in source.faces:
                    p,q,r=(source.points[n] for n in (i,j,k))
                    divisions=max(1,math.ceil(max((p-q).length,(p-r).length,(q-r).length)/.012))
                    for u in range(divisions+1):
                        for v in range(divisions+1-u):
                            point=p+(q-p)*(u/divisions)+(r-p)*(v/divisions)
                            maximum=max(maximum,tree.find_nearest(point)[3])
                errors.append(maximum)
            print(m['name'],f'{max(errors)*100:.4f} cm on a 12 mm sample grid',flush=True)
            require(max(errors)<=.020001, 'Window exceeds 2 cm geometric error')


if __name__=='__main__':
    directory,*args=sys.argv[sys.argv.index('--')+1:]
    if args and args[0]=='contact':
        contact(Path(directory),Path(args[1]))
    elif args and args[0]=='audit':
        audit(Path(directory))
    else:
        build(Path(directory),'candidate' not in args)
