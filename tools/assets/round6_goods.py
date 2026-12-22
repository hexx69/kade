"""Assemble shop goods from registered sources and pack approved recipes."""
from dataclasses import dataclass
import itertools
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont

from convert import CONTRACT, blender, convert, game, registered
from kit import gltf, stage, surface_materials
from pack import Pack, publish, require
from review import load_stage, reconstruct, street
from round2 import load
from round5_props import dimensions, import_glb
from round6_collars import available
from shapes import mesh


@dataclass(frozen=True)
class Part:
    source: str
    size: tuple
    copies: tuple = ((0,0,0,0),)


ORCHARD = tuple((x,.135,z,(i*2+j)*.91) for i,x in enumerate((-.16,-.05,.06,.17))
                for j,z in enumerate((-.09,.015,.11)))
VEG = tuple((x,.12,z,(i+j)*1.73) for i,x in enumerate((-.15,0,.15))
            for j,z in enumerate((-.09,.06)))
FLOWERS = ((-.076,.145,-.015,.3),(.073,.16,.053,.86),(0,.16,-.065,1.9))
GOODS = {
    'fruit-crate': (Part('wooden_crate_01',(.51,.17,.34)),
                    Part('food_apple_01',(.092,.086,.09),ORCHARD)),
    'vegetable-crate': (Part('wooden_crate_02',(.51,.16,.34)),
                        Part('food_ginger_01',(.135,.08,.115),VEG)),
    'flower-bucket': (Part('wooden_bucket_01',(.30,.25,.30)),
                      Part('flower_gazania',(.19,.39,.18),FLOWERS)),
    'stacked-drinks': (Part('plastic_bottle_gallon',(.146,.235,.13),
                            ((-.16,0,0,-.07),(0,0,0,.11),(.16,0,0,-.10),(-.08,0,.14,.18),(.08,0,.14,.06))),),
    'barber-chair': (Part('BarberShopChair_01',(.73,1.14,.87)),),
    'barber-pole': (Part('western-barbershop.glb',(.16,.76,.19)),),
    'barber-mirror-shelf': (Part('ornate_mirror_01',(.65,.78,.055),((0,.19,.02,0),)),
                            Part('wooden_display_shelves_01',(.76,.18,.23)),),
    'repair-phone': (Part('korean_public_payphone_01',(.22,.40,.18)),),
    'repair-cables': (Part('modular_electric_cables',(.39,.045,.18)),),
    'repair-tv': (Part('Television_01',(.44,.39,.37)),),
    'repair-tv-small': (Part('television_02',(.34,.30,.35)),),
    'diner-menu-board': (Part('standing_chalkboard_01',(.46,.69,.28)),),
    'diner-pie-stand': (Part('wooden_display_shelves_01',(.28,.027,.28)),
                        Part('apple-pie.glb',(.25,.071,.25),((0,.027,0,0),))),
    'diner-napkin-holder': (Part('napkin-dispenser.glb',(.17,.17,.105)),),
    'bread-shelf': (Part('steel_frame_shelves_01',(.58,.85,.32)),
                    Part('3DBread001_LQ-1K-JPG.obj',(.102,.063,.098),
                         tuple((x,y,.015,(x+y)*8) for x in (-.175,-.05,.08,.192) for y in (.448,.65)))),
    'diner-pendant-warm': (Part('hanging_industrial_lamp',(.29,.43,.29)),),
    'cellar-hatch': (Part('cellar-hatch.glb',(1.33,.095,1.02)),),
    'tree-pit': (Part('cast-iron-tree-grate.glb',(1.2,.07,1.2)),),
    'kettle-grill': (Part('kettle-grill.glb',(.69,.91,.68)),),
    'mailbox': (Part('mailbox.glb',(.56,1.22,.61)),),
}
# The donor glTFs can contain many alternative cable pieces in one file.
PIECES = {
    'modular_electric_cables': ('cable-turn-long',),
    'western-barbershop.glb': ('western-barbershop_pole',),
}
STREET = {'cellar-hatch','tree-pit','mailbox'}


def key_for(name):
    category='street' if name in STREET else 'prop'
    return f'{category}/{name}/main'


def bounds(objects):
    points = [game(obj.matrix_world @ vertex.co) for obj in objects for vertex in obj.data.vertices]
    return tuple(tuple(op(p[i] for p in points) for i in range(3)) for op in (min,max))


def apply_labels(name, items, pack, mid, sid, atlas, row):
    """Place our own counter menu and grocery labels on scanned surfaces."""
    if name not in ('diner-menu-board','stacked-drinks'):
        return mid
    x0,y0=768,row*512
    colour=Image.new('RGBA',(256,256), (48,47,42,255) if name=='diner-menu-board' else (215,208,182,255))
    draw=ImageDraw.Draw(colour)
    font=lambda size: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',size)
    if name=='diner-menu-board':
        draw.line((22,68,233,68),fill='#bda485',width=3)
        draw.text((19,24),'SECOND SHIFT',font=font(26),fill='#e0d7bd')
        for i, line in enumerate(('COFFEE       3','DAILY PIE     5','EGG ON ROLL   7','SOUP TODAY    8')):
            draw.text((24,89+i*33),line,font=font(22),fill='#ddd4bf')
        spans=[(-.165,.165,.18,.62)]
    else:
        draw.rectangle((0,12,256,63),fill='#325243')
        draw.text((17,20),'WHOLE DEBTS',font=font(25),fill='#f4eada')
        draw.text((38,91),'ORCHARD',font=font(34),fill='#243e36')
        draw.text((32,132),'APPLE JUICE',font=font(29),fill='#512f29')
        draw.text((92,199),'2 L',font=font(23),fill='#52473c')
        spans=[(x-.048,x+.048,.057,.126) for x in (-.16,0,.16)]
    atlas[0].paste(colour,(x0,y0))
    atlas[1].paste((128,128,196,0),(x0,y0,x0+256,y0+256))
    pack.material(mid,sid,kind='opaque')
    material=bpy.data.materials.new('Original shop artwork')
    material['kpk_id']=mid
    points,faces=[],[]
    for item in items:
        offset=len(points)
        points.extend(Vector(game(item.matrix_world@v.co)) for v in item.data.vertices)
        faces.extend(tuple(offset+idx for idx in p.vertices) for p in item.data.polygons)
    tree=BVHTree.FromPolygons(points,faces)
    for left,right,low,high in spans:
        corners=[]
        for x,y in ((left,low),(left,high),(right,high),(right,low)):
            hit,_,_,_=tree.ray_cast(Vector((x,y,-2)),Vector((0,0,1)))
            if hit is not None:
                corners.append((x,y,hit.z-.003))
        if len(corners)==4:
            if name == 'stacked-drinks':
                front=min(point[2] for point in corners)-.006
                corners=[(x,y,front) for x,y,_ in corners]
            u0,v0=(x0+2)/1024,(y0+2)/1024
            u1,v1=(x0+254)/1024,(y0+254)/1024
            items.append(mesh(corners,[(0,1,2,3)],material,False,[(u1,v1),(u1,v0),(u0,v0),(u0,v1)]))
    return mid+1


def import_roll(filename):
    folder=Path('sources/ambientcg/3DBread001')
    path=folder/filename
    prefix=path.stem
    image_names=[prefix+'_'+channel+'.jpg' for channel in ('Color','NormalGL')]
    for candidate in (path,*(folder/name for name in image_names)):
        registered(str(candidate))
    # Imported OBJ geometry is data. Use our material description in place
    # of the archive's separate material file.
    require(not path.with_suffix('.mtl').exists(),'Unexpected OBJ material file')
    existing=set(bpy.context.scene.objects)
    bpy.ops.wm.obj_import(filepath=str(path.resolve()))
    objects={o.name:o for o in bpy.context.scene.objects if o not in existing and o.type=='MESH'}
    material=bpy.data.materials.new('AmbientCG bread roll')
    material.use_nodes=True
    nodes=material.node_tree.nodes
    bsdf=nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.71
    albedo=nodes.new('ShaderNodeTexImage')
    albedo.image=bpy.data.images.load(str((folder/image_names[0]).resolve()),check_existing=True)
    material.node_tree.links.new(albedo.outputs['Color'],bsdf.inputs['Base Color'])
    for obj in objects.values():
        obj.data.materials.clear()
        obj.data.materials.append(material)
    document={
        'images':[{'uri':name} for name in image_names],
        'textures':[{'source':i} for i in range(2)],
        'materials':[{'name':material.name,'pbrMetallicRoughness':{
            'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.71},
            'normalTexture':{'index':1}}],
    }
    return folder,document,objects


def assemble(recipe, atlas=None, pack=None, first=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    groups = []
    for i, part in enumerate(recipe):
        embedded=None
        if part.source.endswith('.glb'):
            document, imported, embedded=import_glb(part.source[:-4],Path('sources/round6-outdoor')/part.source,
                                                   reset=False)
            source=None
            mesh_map={o.name:o for o in imported}
        elif part.source.endswith('.obj'):
            source,document,mesh_map=import_roll(part.source)
        else:
            source, document, mesh_map = gltf(part.source,reset=False)
        objects = [mesh_map[k] for k in PIECES[part.source]] if part.source in PIECES else list(mesh_map.values())
        for obj in mesh_map.values():
            if obj not in objects:
                obj.hide_render = True
        if part.source=='modular_electric_cables':
            for obj in objects:
                obj.matrix_world=Matrix.Rotation(math.pi/2,4,'X')@obj.matrix_world
            bpy.context.view_layer.update()
        dimensions(objects,part.size)
        lo,hi=bounds(objects)
        centre=Matrix.Translation(blender(((lo[0]+hi[0])*.5,lo[1],(lo[2]+hi[2])*.5)))
        for obj in objects:
            obj.matrix_world=centre.inverted() @ obj.matrix_world
        bpy.context.view_layer.update()
        if pack is not None:
            sid,a,b,(x,y,w,h)=atlas
            width=w//len(recipe)
            first=surface_materials(source,document,objects,pack,first,part.source,
                                    shared=(sid,a,b,(x+i*width,y,width,h)),embedded=embedded)
        for x,y,z,yaw in part.copies:
            move=Matrix.Translation(blender((x,y,z))) @ Matrix.Rotation(yaw,4,'Z')
            for obj in objects:
                copy=obj.copy()
                bpy.context.collection.objects.link(copy)
                copy.matrix_world=move @ obj.matrix_world
                groups.append(copy)
                obj.hide_render=True
        bpy.context.view_layer.update()
    return groups,first


def build(directory, selection, release='round6-goods'):
    names = selection or list(GOODS)
    old=list(load(directory))
    manifest=json.loads((directory/'index.json').read_text())
    stable_ids={row['name']:row['id'] for row in manifest['catalog']}
    mesh_ids=itertools.count(max(stable_ids.values())+1)
    mids = set(available(old,'materials',CONTRACT['MATERIAL_ASSET_BASE'],256))
    surfaces=available(old,'surfaces',450,65536)
    plan_file=directory/'planned.json'
    planned=json.loads(plan_file.read_text())
    previous={row['name'] for row in planned}
    packs=[]
    for start in range(0,len(names),2):
        a=Image.new('RGBA',(1024,1024),(73,65,53,255))
        b=Image.new('RGBA',(1024,1024),(128,128,175,0))
        pack,sid=Pack(),next(surfaces)
        for row,name in enumerate(names[start:start+2]):
            first=next(i for i in sorted(mids) if set(range(i,i+4)) <= mids)
            chart_width=768 if name in ('diner-menu-board','stacked-drinks') else 1024
            objects,stop=assemble(GOODS[name],(sid,a,b,(0,row*512,chart_width,512)),pack,first)
            stop=apply_labels(name,objects,pack,stop,sid,(a,b),row)
            mids.difference_update(range(first,stop))
            for obj in objects:
                obj.data.calc_loop_triangles()
            count=sum(len(obj.data.loop_triangles) for obj in objects)
            ratios=tuple(min(1,n/count) for n in (7300,2150,480))
            key=key_for(name)
            origin=(0, max(game(o.matrix_world@v.co)[1] for o in objects for v in o.data.vertices),0) \
                if name in ('cellar-hatch','tree-pit') else None
            convert(pack,key,stable_ids[key] if key in stable_ids else next(mesh_ids),[objects],ratios=ratios,origin=origin)
            m=pack.index['meshes'][-1]
            if key not in previous:
                planned.append(dict(name=key,category='prop',min=m['min'],max=m['max'],
                                    pivot=[0,0,0],status='planned'))
            print(key,count,flush=True)
        pack.surface(sid,'Scanned shop fixtures and stock',1,a,b)
        packs.append(pack)
    tmp=plan_file.with_suffix('.tmp')
    tmp.write_text(json.dumps(planned,indent=2)+'\n')
    tmp.replace(plan_file)
    publish(packs,directory,release,CONTRACT)


def contact(directory, selection):
    names=selection or list(GOODS)
    folder=Path('review/round6')
    folder.mkdir(parents=True,exist_ok=True)
    width,height=235,225
    sheet=Image.new('RGB',(width*6,math.ceil(len(names)/3)*(height+21)),'#252b32')
    draw=ImageDraw.Draw(sheet)
    for i,name in enumerate(names):
        objects,_=assemble(GOODS[name])
        key=key_for(name)
        packed=load_stage(None,{key},directory=directory)
        model=reconstruct(*packed[key])
        if name in ('cellar-hatch','tree-pit'):
            model.location=blender((0,bounds(objects)[1][1],0))
        model.hide_render=True
        lo,hi=bounds(objects)
        y=(lo[1]+hi[1])*.5
        fov=max(8,math.degrees(2*math.atan(max(hi[j]-lo[j] for j in range(3))*.68/2)))
        for j,side in enumerate(('source','pack')):
            model.hide_render=j==0
            for o in objects:
                o.hide_render=j!=0
            file=f'{name}-{side}.png'
            if j==0:
                street((0,y,0),(.60,y+.27,-math.sqrt(4-.60**2-.27**2)),fov,
                       f'round6/{file}',night=False,width=width,height=height,samples=7,
                       match='late sun',dry_ground=True,readable_fill=True)
            else:
                bpy.context.scene.render.filepath=str(folder/file)
                bpy.ops.render.render(write_still=True)
            x,y0=i%3*width*2+j*width,i//3*(height+21)
            with Image.open(folder/file) as image:
                sheet.paste(image,(x,y0))
            draw.text((x+5,y0+height+3),f'{name} / {side}',fill='white')
    # Use a separate sheet for retained counter candidates.
    basename=('outdoor' if set(names) <= (STREET | {'kettle-grill'}) else
              'counter' if set(names) <= {'bread-shelf','diner-napkin-holder','diner-pie-stand'} else
              'barber-pole' if names==['barber-pole'] else 'goods')
    sheet.save(folder/f'{basename}.jpg',quality=94)


if __name__ == '__main__':
    mode,*args=sys.argv[sys.argv.index('--')+1:]
    if mode=='stage':
        stage(sorted({p.source for name in (args or GOODS) for p in GOODS[name] if not p.source.endswith(('.glb','.obj'))}),
              Path('work/round6-poly-models.json'))
    else:
        directory,*names=args
        if mode in ('build','append'):
            build(Path(directory),names,'round6-extra-'+names[0] if mode=='append' else 'round6-goods')
        else:
            contact(Path(directory),names)
