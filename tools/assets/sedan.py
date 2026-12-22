"""Import the licensed, badge-free sedan with separately addressable running gear."""
import math

import bmesh
import bpy
from PIL import Image, ImageDraw
from mathutils import Matrix
from convert import CONTRACT, bake, blender, convert, game
from diner import face_uv, selected
from facades import tagged
from glb_atlas import islands, source
from lod_pass import lod_stream,raw_pack
from pack import Pack, VERT, publish, require
from sedan_detail import detail
from sedan_shell import make as make_shell
from shapes import box

PAINT,TRIM,GLASS=246,247,248
FIRST=CONTRACT['MESH_ASSET_BASE']+680
PALETTES={
    'sage': (118,138,118),
    'oxblood': (115,54,48),
    'navy': (53,66,86),
    'smoke': (106,105,102),
    'cream': (181,164,133),
}


def cut_doors(body):
    """Split the outer door faces at their sill, pillars and central seam."""
    limits = [
        ((-.981,.382,-1.16),(-.806,.822,-.075)),
        ((-.981,.382,-.069),(-.806,.822,.916)),
        ((.806,.382,-1.16),(.981,.822,-.075)),
        ((.806,.382,-.069),(.981,.822,.916)),
    ]
    split=bmesh.new()
    split.from_mesh(body.data)
    split.transform(body.matrix_world)
    planes={(axis,side[axis]) for box_limits in limits for side in box_limits for axis in range(3)}
    for axis,position in sorted(planes):
        point=[0.,0.,0.]
        point[axis]=position
        normal=[0.,0.,0.]
        normal[axis]=1.
        bmesh.ops.bisect_plane(split,geom=[*split.verts,*split.edges,*split.faces],
                               dist=.000001,plane_co=blender(point),plane_no=blender(normal))
    split.faces.index_update()
    buckets=[set() for _ in limits]
    for face in split.faces:
        point=game(face.calc_center_median())
        for i,(lo,hi) in enumerate(limits):
            if all(lo[j] < point[j] < hi[j] for j in range(3)):
                buckets[i].add(face.index)
                break
    require(all(buckets),'missing exterior door panels')

    def component(name,faces):
        part=split.copy()
        part.faces.index_update()
        bmesh.ops.delete(part,geom=[face for face in part.faces if face.index not in faces],context='FACES')
        data=bpy.data.meshes.new(name)
        part.to_mesh(data)
        part.free()
        for material in body.data.materials:
            data.materials.append(material)
        obj=bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(obj)
        for group in body.vertex_groups:
            obj.vertex_groups.new(name=group.name)
        return obj

    complete=set(range(len(split.faces)))
    shell=component('Sedan chassis with open door apertures',complete-set.union(*buckets))
    doors=[component('Sedan door '+str(i),faces) for i,faces in enumerate(buckets)]
    split.free()
    return shell,doors


def paint_uv(point):
    return ((770+(point[2]+2.75)/5.5*240)/1024,
            (4+(1.43-point[1])/1.43*480)/1024)


def assemble(directory):
    pack=Pack()
    a=Image.new('RGBA',(1024,1024),(77,72,62,255))
    b=Image.new('RGBA',(1024,1024),(128,128,150,0))
    tags={'1970s-sedan_body_pbr':TRIM,'1970s-sedan_window_glass_x':GLASS}
    for name in ('tire','rim','hubcap','trim_charcoal'):
        for i in range(4):
            suffix='' if i==0 else f'.{i:03}'
            tags['1970s-sedan_'+name+'_x'+suffix]=TRIM
    objects=source('1970s-sedan',(a,b,(2,2,758,1020)),tags)
    rotation=Matrix.Rotation(math.pi,4,'Z')
    transforms={obj:obj.matrix_world.copy() for obj in objects}
    for obj,matrix in transforms.items():
        obj.matrix_world=rotation@matrix
    bpy.context.view_layer.update()
    body=next(obj for obj in objects if obj.name.endswith('_body'))
    windows=next(obj for obj in objects if obj.name.endswith('_windows'))
    wheels=sorted((obj for obj in objects if '_wheel_' in obj.name),key=lambda obj:obj.name)
    require(len(wheels)==4,'sedan wheel split')
    paint=tagged('Clearcoat steel body panels',PAINT)
    body.data.materials.append(paint)
    tint=body.vertex_groups.new(name='KADE_TINT')
    pindex=len(body.data.materials)-1
    pale=Image.new('RGBA',(246,490),(114,113,105,255))
    gray=ImageDraw.Draw(pale)
    for y in range(490):
        for x in range(246):
            tone=110+int(7*math.sin(x*.07)*math.sin(y*.13))+int(2*math.sin(x*4.31+y*2.41))
            sill = max(0.,min(1.,(y-278 + 25*math.sin(x*.057))/113))
            dirt = sill**1.5 * (.54+.22*math.sin(x*.082+y*.13)+.13*math.sin(x*.39-y*.27))
            gray.point((x,y),(round(tone-29*dirt),round(tone-34*dirt),round(tone-42*dirt),255))
    a.paste(pale,(768,2))
    b.paste((128,128,94,184),(768,2,1014,492))
    groups=islands(body)
    headlight_faces=set()
    original=body.data.uv_layers.active
    for i,group in enumerate(groups):
        if i in (27,28,32,37,38):
            headlight_faces.update(group)
        if i not in (0,1):
            continue
        for j in group:
            poly=body.data.polygons[j]
            u,v=[sum(original.data[k].uv[axis] for k in poly.loop_indices)/len(poly.loop_indices) for axis in (0,1)]
            r,g,blue,_=a.getpixel((min(759,int(u*1024)),min(1023,int(v*1024))))
            if g<r*1.035 or g<blue*1.04:
                continue
            poly.material_index=pindex
            for k in poly.loop_indices:
                point=game(body.matrix_world@body.data.vertices[body.data.loops[k].vertex_index].co)
                original.data[k].uv=paint_uv(point)
            tint.add(list(poly.vertices),1,'REPLACE')
    lights=selected(body,headlight_faces)
    low_rank=set(range(len(body.data.polygons)))-headlight_faces
    shell=selected(body,low_rank)
    steel=tagged('Reflective trim',TRIM)
    letters=ImageDraw.Draw(a)
    letters.rectangle((774,803,963,864),fill=(194,185,151,255))
    letters.rectangle((780,809,957,858),outline=(31,41,37,255),width=3)
    letters.text((799,822),'2ND   026',fill=(32,45,39,255),stroke_width=1)
    front=box((0,.42,-2.719),(.34,.105,.014),steel,.003)
    rear=box((0,.67,2.605),(.34,.105,.014),steel,.003)
    for obj in (front,rear):
        layer=obj.data.uv_layers.active
        for poly in obj.data.polygons:
            for loop in poly.loop_indices:
                p=obj.data.vertices[obj.data.loops[loop].vertex_index].co
                direction=1 if obj is front else -1
                layer.data[loop].uv=((774+(p.x*direction/.34+.5)*188)/1024,
                                    (804+(.5-p.z/.105)*59)/1024)
    a.paste((37,43,44,108),(775,640,845,710))
    b.paste((128,128,53,0),(775,640,845,710))
    face_uv(windows,784,648)
    for i,vehicle in enumerate(wheels):
        # Rubber and chrome keep their different values even where the source
        # uses constant glTF materials instead of atlas charts.
        uv=vehicle.data.uv_layers.active or vehicle.data.uv_layers.new()
        for poly in vehicle.data.polygons:
            name=vehicle.data.materials[poly.material_index].name
            j=0 if 'tire' in name or 'charcoal' in name else 1
            for loop in poly.loop_indices:
                uv.data[loop].uv=((791+j*60)/1024,557/1024)
    for x,rgb,rough,metal in ((768,(33,32,30),200,0),(828,(142,141,135),96,226)):
        a.paste((*rgb,255),(x,534,x+48,582))
        b.paste((128,128,rough,metal),(x,534,x+48,582))
    for x,rgb,rough in ((905,(61,51,42),210),(945,(98,83,63),211),(972,(36,37,35),179)):
        a.paste((*rgb,255),(x-12,537,x+12,563))
        b.paste((128,128,rough,0),(x-12,537,x+12,563))
    for y in range(620,675):
        for x in range(873,927):
            rib = (x-873)%5
            a.putpixel((x,y),(187+rib*11,174+rib*10,145+rib*8,85))
            b.putpixel((x,y),(max(0,128+(rib-2)*19),128,62,0))
    pack.surface(PAINT,'1970s Sedan detail and paint',1,a,b)
    pack.material(PAINT,PAINT,kind='carpaint',tintable=True)
    pack.material(TRIM,PAINT)
    pack.material(GLASS,PAINT,kind='glass')
    root=(0,0,0)
    name='vehicle/1970s-sedan'
    chassis,doors=cut_doors(shell)
    for door in doors:
        points=[game(v.co) for v in door.data.vertices]
        middle=[(max(p[i] for p in points)+min(p[i] for p in points))*.5 for i in range(3)]
        # Narrow, continuous gaps stay readable around the four fitted panels.
        # Keep the outer panel skin flush while pulling the cut edges inward.
        for vertex in door.data.vertices:
            x,y,z=game(vertex.co)
            vertex.co=blender((x,middle[1]+(y-middle[1])*.994,middle[2]+(z-middle[2])*.992))
        door.data.update()
    chassis_details, lamp_details, hubcaps = detail(wheels,steel,tagged('Fluted lamp glass',GLASS))
    for obj in (windows,lights,*lamp_details):
        obj['keep_lod']=True
    bpy.context.view_layer.update()
    convert(pack,name,FIRST,[[chassis,*chassis_details,*doors,lights,*lamp_details,windows,front,rear,*wheels,
                                   *(obj for parts in hubcaps for obj in parts)]],origin=root,ratios=(1,.48,.23))
    convert(pack,name+'/body',FIRST+1,[[chassis,front,rear,*chassis_details]],origin=root,ratios=(1,.40,.12))
    for i,door in enumerate(doors):
        side='left' if i<2 else 'right'
        row='front' if i%2==0 else 'rear'
        hinge=(-.902 if i<2 else .902,.382,-1.16 if i%2==0 else -.069)
        convert(pack,name+f'/door-{side}-{row}',FIRST+8+i,[[door]],origin=hinge,ratios=(1,.40,.12))
    for obj in (windows,lights,*lamp_details):
        del obj['keep_lod']
    convert(pack,name+'/glass',FIRST+2,[[windows]],origin=root,ratios=(1,.40,.12))
    convert(pack,name+'/lights',FIRST+3,[[lights,*lamp_details]],origin=root,ratios=(1,.40,.12))
    for i,wheel in enumerate(wheels):
        convert(pack,name+'/wheel-'+wheel.name.rsplit('_',1)[-1],FIRST+4+i,[[wheel,*hubcaps[i]]],ratios=(1,.38,.10))
    # Keep the full car available beside the camera while avoiding a detailed
    # body draw for the same parked asset at the far end of the block.
    result=raw_pack(pack.index,pack.blob)
    for definition in pack.index['meshes']:
        lods=definition['lods']
        meta={k:v for k,v in definition.items() if k!='lods'}
        levels=[lod_stream(level,pack.blob) for level in lods]
        if definition['name'] == name:
            proxy = make_shell(paint,steel,wheels,paint_uv)
            bpy.context.view_layer.update()
            far,_ = bake(proxy,False,1,.03,1,root,meta['min'][1])
            levels.append(far)
            require(400 <= sum(p['indexCount'] for p in far[-1])//3 <= 600,'far sedan triangle budget')
            require(sum(p['indexCount'] for p in lods[0]['parts'])//3 < 30000,'close sedan triangle budget')
            meta['min'],meta['max']=meta['min'][:],meta['max'][:]
            for v in VERT.iter_unpack(far[1]):
                for axis in range(3):
                    meta['min'][axis]=min(meta['min'][axis],v[axis])
                    meta['max'][axis]=max(meta['max'][axis],v[axis])
        result.mesh(meta,levels)
    publish([result],directory,'round2-sedan',CONTRACT)
    return PALETTES
