"""Build reusable neck-compatible Rocketbox heads, clothing and hair."""
import math
from pathlib import Path
import random
import sys

import bmesh
import bpy
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
from convert import BASE, BONE, CONTRACT, ERA, convert, registered
from pack import Pack, publish, require
from rocketbox import AVATARS, CROWD, SOURCE, extra_strands, retarget, tile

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


def semantic_masks(obj, size):
    """Paint continuous skin masks in the existing UV chart using facial geometry."""
    blush=Image.new('L',size)
    beard=Image.new('L',size)
    grease=Image.new('L',size)
    da,db,dg=ImageDraw.Draw(blush),ImageDraw.Draw(beard),ImageDraw.Draw(grease)
    uv=obj.data.uv_layers.active.data
    for f in obj.data.polygons:
        if not obj.data.materials[f.material_index].name.endswith('_head'):
            continue
        x=sum(obj.data.vertices[j].co.x for j in f.vertices)/len(f.vertices)
        y=sum(obj.data.vertices[j].co.z for j in f.vertices)/len(f.vertices)
        z=sum(obj.data.vertices[j].co.y for j in f.vertices)/len(f.vertices)
        xy=[(uv[j].uv.x*size[0],(1-uv[j].uv.y)*size[1]) for j in f.loop_indices]
        if (abs(x)>.058 and 1.602<y<1.69) or (abs(x)<.019 and 1.625<y<1.662 and z>.068):
            da.polygon(xy,fill=76)
        if abs(x)<.067 and 1.546<y<1.626 and z>.03:
            db.polygon(xy,fill=108)
        if abs(x)<.044 and 1.64<y<1.737 and z>.041:
            dg.polygon(xy,fill=88)
    return tuple(im.filter(ImageFilter.GaussianBlur(7)) for im in (blush,beard,grease))


def detail(a,b,label,is_kade,obj):
    w,h=a.size
    nx,ny,rough,metal=b.split()
    if label=='body':
        # A shared woven height signal is baked into each outfit's real normal map.
        step=4
        along=bytes(128+round(5*math.cos(math.tau*j/step)) for j in range(w))
        cross=bytes(v for j in range(h) for v in [128+round(4*math.sin(math.tau*j/step))]*w)
        padx=Image.frombytes('L',a.size,along*h)
        pady=Image.frombytes('L',a.size,cross)
        nx=ImageChops.add(nx,padx,offset=-128)
        ny=ImageChops.add(ny,pady,offset=-128)
        # Leave room for the five instance palettes to darken and colour the fabric.
        a=a.point([min(255,round(v*1.1)) for v in range(256)]*3+list(range(256)))
    elif label=='head':
        blush,beard,grease=semantic_masks(obj,a.size)
        tint=Image.new('RGBA',a.size,(161,77,55,255))
        a=Image.composite(tint,a,blush.point(lambda v:round(v*.21)))
        rough=ImageChops.subtract(rough,grease.point(lambda v:round(v*.27)))
        if is_kade:
            rng=random.Random(4317)
            pores=Image.frombytes('L',a.size,rng.randbytes(w*h))
            stubble=ImageChops.multiply(beard,pores.point(lambda v:65 if v<39 else 0))
            a=Image.composite(Image.new('RGBA',a.size,(55,41,33,255)),a,stubble)
            rough=ImageChops.add(rough,stubble.point(lambda v:min(21,v)))
    return a,Image.merge('RGBA',(nx,ny,rough,metal))


def cut(obj,label,frame):
    result=obj.copy()
    result.data=obj.data.copy()
    bpy.context.collection.objects.link(result)
    bm=bmesh.new()
    bm.from_mesh(result.data)
    reject=[f for f in bm.faces if obj.data.materials[f.material_index].name.rsplit('_',1)[-1] not in
            ({label,'scalp'} if label=='head' else {label})]
    bmesh.ops.delete(bm,geom=reject,context='FACES')
    if label=='head':
        # Preserve the actual clavicle/neck overlap in the outfit while cutting
        # every interchangeable head at the same covered plane.
        bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],
                               dist=.00005,plane_co=(0,0,SEAM),plane_no=(0,0,1),clear_inner=True)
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
            if v.co.z < SEAM+.035:
                blend=max(0,(SEAM+.035-v.co.z)/.035)**2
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


def actor(pack,index,descriptor,atlas,region,main_surface,head_surface=None,cutouts=None):
    source,prefix,short=descriptor
    frame='f-average' if source.startswith('Female') else 'm-average'
    obj,texture_directory=source_actor(source)
    palette_id=BASE+32+index*4 if index<12 else BASE+168
    positions={}
    objects={}
    from mathutils.kdtree import KDTree
    hair_vertices={k for f in obj.data.polygons if obj.data.materials[f.material_index].name.endswith('_opacity') for k in f.vertices}
    tree=KDTree(max(1,len(hair_vertices)))
    for idx in hair_vertices:
        tree.insert(obj.data.vertices[idx].co,idx)
    tree.balance()
    for j,label in enumerate(('body','head','opacity')):
        slot={'body':'outfit','head':'head','opacity':'hair'}[label]
        matching=[m for m in obj.data.materials if m.name.rsplit('_',1)[-1]==label]
        if not matching and label=='opacity':
            continue
        require(len(matching)==1,f'{source}: missing {label} material')
        x,y,w,h=region[label]
        a,b=tile(texture_directory,prefix,label,(w,h),index==0)
        a,b=detail(a,b,label,index==0,obj)
        dedicated=head_surface is not None and label=='head'
        sid=head_surface if dedicated else main_surface
        if dedicated:
            pack.surface(sid,short+' face',1,a,b)
        else:
            atlas[0].paste(a,(x,y))
            atlas[1].paste(b,(x,y))
        mid=palette_id+j
        pack.material(mid,sid,kind={'body':'cloth','head':'skin','opacity':'hair'}[label],tintable=label=='body')
        matching[0]['kpk_id']=mid
        if label=='head' and hair_vertices:
            # Shade scalp skin directly under the cards with a different,
            # matte head-surface material. Face and skin highlights survive.
            scalp=matching[0].copy()
            scalp.name=short+'_scalp'
            scalp['kpk_id']=palette_id+3
            pack.material(palette_id+3,sid,kind='opaque')
            pack.index['materials'][-1]['roughnessScale']=1.54
            obj.data.materials.append(scalp)
            scalp_slot=len(obj.data.materials)-1
            for face in obj.data.polygons:
                if obj.data.materials[face.material_index]!=matching[0]:
                    continue
                coordinate=face.center
                if coordinate.z<1.645 or coordinate.y>.045 and coordinate.z<1.718:
                    continue
                if tree.find(coordinate)[2]<.017:
                    face.material_index=scalp_slot
        if label=='opacity' and cutouts is not None:
            cutouts.append((x,y,w,h))
        part=cut(obj,label,frame)
        require(part,f'{source}: empty {slot}')
        active=part.data.uv_layers.active.data
        for li in range(len(active)):
            u,v=active[li].uv
            active[li].uv=(x+max(0,min(1,u))*w)/1024,(y+(1-max(0,min(1,v)))*h)/1024
        objects[slot]=part
    x,y,w,h=region['opacity']
    strand_box=(904,791,116,174) if index==0 else (x+w+2,y,78,h)
    wisps=extra_strands(obj,*atlas,609+index,strand_box) if 'hair' in objects else None
    if wisps is not None and cutouts is not None:
        cutouts.append(strand_box)
    bpy.context.view_layer.update()
    for slot,part in objects.items():
        mesh_number={'outfit':64+index,'head':260+index*2,'hair':261+index*2}[slot]
        mid=CONTRACT['MESH_ASSET_BASE']+mesh_number
        name=f'character/{short}'+('' if slot=='outfit' else '/'+slot)
        group=[[part,wisps],[part]] if slot=='hair' and wisps else [[part]]
        convert(pack,name,mid,group,ERA['PRESENT'],origin=(0,0,0),metadata=dict(slot=slot,bodyType=frame))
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
        palette=rgba(COLOURS[j%len(COLOURS)][v])
        looks.append(dict(look=len(looks)+1,name=name,eraMask=ERA['PRESENT'],
                          parts=parts_of(catalog[i],catalog[j],palette,accessory,show_hair=accessory is None or accessory!=(accessories or {}).get('hat')),dirt=dirt,tags=tags))
    push('Kade • worn zip jacket',0,0,0,.37,['kade','resident'])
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
    return looks


def build(out, accessories=None):
    packs=[]
    catalog=[]
    all_actors=AVATARS+CROWD
    for i in (0,*range(1,len(all_actors),2)):
        pack=Pack()
        layers=(Image.new('RGBA',(1024,1024),(27,25,23,0)),Image.new('RGBA',(1024,1024),(128,128,166,0)))
        sid=BASE+32+i*4
        if i==0:
            actors=[(i,all_actors[i])]
        else:
            actors=list(enumerate(all_actors[i:i+2],i))
        masks=[]
        for j,descriptor in actors:
            if i==0:
                coords={'body':(2,2,1020,762),'head':(0,0,1024,1024),'opacity':(2,770,893,250)}
                unique_head=sid+1
            else:
                x=2+(j-i)*512
                coords={'body':(x,2,508,391),'head':(x,397,508,508),'opacity':(x,909,426,112)}
                unique_head=None
            catalog.append(actor(pack,j,descriptor,layers,coords,sid,unique_head,masks))
        pack.surface(sid,'Rocketbox street clothing, skin and hair',1,*layers,cutouts=masks)
        packs.append(pack)
    looks=recipes(catalog,accessories)
    publish(packs,out,'rocketbox-kit',CONTRACT,replace=('rocketbox-people','rocketbox-crowd'),looks=looks)
