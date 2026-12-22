"""Build reusable neck-compatible Rocketbox heads, clothing and hair."""
import math
from pathlib import Path

import bmesh
import bpy
from PIL import Image
import kade_finish
from convert import BASE, BONE, CONTRACT, ERA, convert, registered
from pack import Pack, publish, require
from rocketbox import AVATARS, CROWD, SOURCE, retarget, source_tile

WHITE=0xffffffff
COLOURS=[
    [(223,229,215),(202,205,190),(209,193,181),(187,203,201),(191,194,181)],
    [(246,222,211),(211,223,210),(205,215,229),(219,207,199),(193,199,188)],
    [(242,218,194),(192,219,206),(223,208,223),(227,221,213),(199,212,199)],
    [(227,219,207),(193,218,230),(231,206,184),(205,219,203),(219,211,224)],
]
SEAM=1.395


def rgba(rgb):
    return sum(c<<(i*8) for i,c in enumerate((*rgb,255)))


def source_actor(source_name):
    path=SOURCE/source_name/'Export'/(source_name+'.fbx')
    registered(str(path))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path.resolve()),use_image_search=False,use_anim=False)
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    source=max((o for o in bpy.context.scene.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
    obj=retarget(source,rig)
    min_y=min(v.co.z for v in obj.data.vertices)
    for vertex in obj.data.vertices:
        if vertex.co.z < .079:
            t=(.079-vertex.co.z)/(.079-min_y)
            vertex.co.z-=min_y*t
    return obj,path.parent.parent/'Textures'


def cut(obj,label,frame,seam=SEAM):
    result=obj.copy()
    result.data=obj.data.copy()
    bpy.context.collection.objects.link(result)
    bm=bmesh.new()
    bm.from_mesh(result.data)
    reject=[f for f in bm.faces if obj.data.materials[f.material_index].name.rsplit('_',1)[-1] != label]
    bmesh.ops.delete(bm,geom=reject,context='FACES')
    if label=='head':
        # Preserve the actual clavicle/neck overlap in the outfit while cutting
        # every interchangeable head at the same covered plane.
        bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],
                               dist=.00005,plane_co=(0,0,seam),plane_no=(0,0,1),clear_inner=True)
    unused=[v for v in bm.verts if not v.link_faces]
    if unused:
        bmesh.ops.delete(bm,geom=unused,context='VERTS')
    if not bm.faces:
        bm.free()
        bpy.data.objects.remove(result,do_unlink=True)
        return None
    if label=='head':
        rx,rz=(.053,.044) if frame.startswith('f-') else (.060,.049)
        for v in bm.verts:
            if v.co.z < seam+.035:
                blend=max(0,(seam+.035-v.co.z)/.035)**2
                angle=math.atan2(v.co.y,v.co.x)
                v.co.x+=(rx*math.cos(angle)-v.co.x)*blend
                v.co.y+=(rz*math.sin(angle)-v.co.y)*blend
    bm.normal_update()
    bm.to_mesh(result.data)
    bm.free()
    result.data.update()
    if label=='body':
        tint=result.vertex_groups.new(name='KADE_TINT')
        sway=result.vertex_groups.get('KADE_SWAY')
        if sway is None:
            sway=result.vertex_groups.new(name='KADE_SWAY')
        for v in result.data.vertices:
            x,z,y=v.co
            # Upper sleeves and trousers respond to palette, with hands, skin
            # inside open collars, soles and trim left at their source colour.
            if y>.115 and y<1.52 and (abs(x)<.17 or y>.90):
                cover=max(0,min(1,(1.49-y)/.17))
                if y<.90:
                    cover*=.46
                if abs(x)>.167 and y<1.03:
                    cover*=max(0,min(1,(y-.86)/.18))
                if cover>.015:
                    tint.add([v.index],cover,'REPLACE')
            hem=math.exp(-((y-1.02)/.12)**2)*max(0,min(1,(.24-abs(x))/.08))
            hood=max(0,min(1,(y-1.38)/.20))*max(0,min(1,(-z-.027)/.078))
            shin=math.exp(-((y-.22)/.14)**2) if y>.094 else 0
            loose=max(hem*.67,hood*.86,shin*.42)
            if loose>.023:
                sway.add([v.index],loose,'REPLACE')
    return result


def actor(pack,index,descriptor,atlas,region,main_surface,head_surface,hair):
    source,prefix,short=descriptor
    frame='f-average' if source.startswith('Female') else 'm-average'
    obj,texture_directory=source_actor(source)
    palette_id=BASE+32+index*4 if index<12 else BASE+168
    positions={}
    hair_pack,hair_maps,hair_region,hair_surface,hair_cutouts=hair
    for j,label in enumerate(('body','head','opacity')):
        slot={'body':'outfit','head':'head','opacity':'hair'}[label]
        matching=[m for m in obj.data.materials if m.name.rsplit('_',1)[-1]==label]
        if not matching and label=='opacity':
            continue
        require(len(matching)==1,f'{source}: missing {label} material')
        target=hair_pack if label=='opacity' else pack
        x,y,w,h=hair_region if label=='opacity' else region[label]
        a,b=source_tile(texture_directory,prefix,label,(w,h))
        if short == 'kade' and label == 'body':
            a = kade_finish.outfit(a)
        if short == 'finn' and label == 'head':
            a = kade_finish.head(a)
        dedicated=(head_surface if label=='head' else BASE+209 if label=='body' and index==1 else None)
        sid=hair_surface if label=='opacity' else dedicated or main_surface
        if dedicated:
            target.surface(sid,short+' '+slot,1,a,b)
        else:
            maps=hair_maps if label=='opacity' else atlas
            maps[0].paste(a,(x,y))
            maps[1].paste(b,(x,y))
        mid=palette_id+j
        target.material(mid,sid,kind={'body':'cloth','head':'skin','opacity':'hair'}[label],tintable=label=='body')
        matching[0]['kpk_id']=mid
        part=cut(obj,label,frame)
        require(part,f'{source}: empty {slot}')
        if label=='opacity':
            hair_cutouts.append((x,y,w,h))
            part['keep_lod']=True
        active=part.data.uv_layers.active.data
        for loop in active:
            u,v=loop.uv
            # Dedicated hair surfaces can retain the FBX's repeat UVs.
            # Shared atlas charts clamp them at their local edge.
            if (w,h)!=(1024,1024):
                u,v=max(0,min(1,u)),max(0,min(1,v))
            loop.uv=(x+u*w)/1024,(y+(1-v)*h)/1024
        mesh_number={'outfit':64+index,'head':260+index*2,'hair':261+index*2}[slot]
        mid=CONTRACT['MESH_ASSET_BASE']+mesh_number
        name=f'character/{short}'+('' if slot=='outfit' else '/'+slot)
        bpy.context.view_layer.update()
        convert(target,name,mid,[[part]],ERA['PRESENT'],origin=(0,0,0),metadata=dict(slot=slot,bodyType=frame))
        positions[slot]=mid
    return positions


def parts_of(avatar, outfit, palette, accessory=None, show_hair=True):
    parts=[dict(mesh=avatar['head'],tint=WHITE)]
    if 'hair' in avatar and show_hair:
        parts.append(dict(mesh=avatar['hair'],tint=WHITE))
    parts.append(dict(mesh=outfit['outfit'],tint=palette))
    if accessory:
        parts.append(dict(mesh=accessory,tint=WHITE))
    return parts


def recipes(catalog, accessories=None):
    looks=[]
    def push(name, i,j,v,dirt,tags,accessory=None):
        palette=WHITE if i==j and v==0 else rgba(COLOURS[j%len(COLOURS)][v])
        looks.append(dict(look=len(looks)+1,name=name,eraMask=ERA['PRESENT'],
                          parts=parts_of(catalog[i],catalog[j],palette,accessory,show_hair=accessory is None or accessory!=(accessories or {}).get('hat')),dirt=dirt,tags=tags))
    push('Kade • worn zip jacket',7,0,0,.37,['kade','resident'])
    male=[0,7,8,9,10,11]
    female=[1,2,3,4,5,6,12]
    names=[short for _,_,short in AVATARS+CROWD]
    for i in range(1,len(catalog)):
        push(names[i].title(),i,i,0,.12 if i%4==0 else .26,['resident'])
    for i in range(len(catalog)):
        pool=male if i in male else female
        j=pool[(pool.index(i)+1)%len(pool)]
        accessory=(accessories or {}).get('watch') if i%4==2 else None
        push(names[i].title()+' • street',i,j,(i%4)+1,.32,['street'],accessory)
    for i in range(len(catalog)):
        pool=male if i in male else female
        j=pool[(pool.index(i)+3)%len(pool)]
        accessory=(accessories or {}).get('hat') if i%4==1 else None
        push(names[i].title()+' • errands',i,j,4-(i%4),.18,['resident'],accessory)
    push('Kade • overshirt',0,9,2,.19,['kade','wardrobe'])
    push('Kade • checked shirt',0,10,3,.34,['kade','wardrobe'])
    push('Mira • late shift',1,4,4,.25,['worker'],(accessories or {}).get('watch'))
    push('Hugo • off duty',9,11,3,.40,['resident'],(accessories or {}).get('hat'))
    # Block actor 14 is a unique face. Keep alternate Kade outfits outside
    # the set of authored street actors.
    looks[12]['look'],looks[13]['look']=14,13
    looks[0]['parts'] = parts_of(catalog[7], catalog[0], WHITE)
    looks.append(dict(look=len(looks)+1,name='Leon',eraMask=ERA['PRESENT'],
                      parts=parts_of(catalog[0],catalog[9],rgba(COLOURS[1][2])),
                      dirt=.26,tags=['resident']))
    return looks


def atlas_layers():
    return (Image.new('RGBA',(1024,1024),(27,25,23,0)),
            Image.new('RGBA',(1024,1024),(128,128,166,0)))


def build(out, accessories=None):
    packs=[]
    catalog=[]
    all_actors=AVATARS+CROWD
    hair_groups=[(Pack(),atlas_layers(),BASE+210+i,[]) for i in range(5)]
    for i in (0,*range(1,len(all_actors),2)):
        pack=Pack()
        layers=atlas_layers()
        sid=BASE+32+i*4
        actors=list(enumerate(all_actors[i:i+(1 if i==0 else 2)],i))
        for j,descriptor in actors:
            if i==0:
                coords={'body':(0,0,1024,1024),'head':(0,0,1024,1024)}
                unique_head=sid+1
            else:
                x=2+(j-i)*512
                coords={'body':(0,0,1024,1024) if j==1 else (x,2,508,508),
                        'head':(x,514,508,508)}
                unique_head=None
            group=j if j<2 else 2+(j-2)//4
            hair_pack,hair_maps,hair_sid,masks=hair_groups[group]
            if j<2:
                rect=(0,0,1024,1024)
            else:
                cell=(j-2)%4
                rect=(cell%2*512+2,cell//2*512+2,508,508)
            catalog.append(actor(pack,j,descriptor,layers,coords,sid,unique_head,
                                 (hair_pack,hair_maps,rect,hair_sid,masks)))
        pack.surface(sid,'Rocketbox source clothing and skin',1,*layers)
        packs.append(pack)
    for hair_pack, maps, sid, masks in hair_groups:
        if masks:
            hair_pack.surface(sid,'Rocketbox source hair',1,*maps,cutouts=masks,coverage_cutoff=.43)
            packs.append(hair_pack)
    looks=recipes(catalog,accessories)
    publish(packs,out,'rocketbox-kit',CONTRACT,replace=('rocketbox-people','rocketbox-crowd'),looks=looks)
