"""Publish selected, individually placeable Poly Haven glTF objects."""
import itertools
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix
from PIL import Image, ImageOps
from convert import BASE, CONTRACT, convert, registered
from pack import Pack, publish, require
from planned import POLY_CACHE, clean, fetch

CORE = {
    'modular_urban_apartments_facade': [
        'wall-standard-standard-01','wall-standard-corner-large-01','wall-door-centered-large-01',
        'door-centered-large-01','wall-door-centered-small-02','door-centered-small-02',
        'wall-window-centered-large-01','window-centered-large-01','wall-window-centered-double-01',
        'window-centered-double-01','wall-window-centered-small-01','window-centered-small-01',
        'wall-window-centered-large-03','window-centered-large-03','wall-window-centered-double-03',
        'window-centered-double-03','cornice-standard-standard-01','cornice-standard-corner-large-01',
        'dado-standard-standard-01','dado-door-centered-large-01','base-standard-01',
        'crown-standard-standard-01','wall-pier-standard-01'],
    'modular_fire_escape': ['*'],
    'street_lamp_01': ['main'],
    'fire_hydrant': ['main','main@dirty'],
    'exterior_aircon_unit': ['main','main@dirty'],
    'metal_trash_can': ['main','main@dirty'],
    'rollershutter_door': ['main'],
    'utility_box_01': ['main'],
    'trashbag': ['main'],
}
YARD = {
    'sofa_02':['main'],
    'plastic_monobloc_chair_01':['main'],
    'modular_electricity_poles':['main','pole','pole-small','pole-large','transformer-01','connection-small-01'],
    'modular_electric_cables':['cable-straight-long','cable-straight-medium','cable-turn-long',
                               'cable-bridge-1','cable-mount','cable-double-alt-long','cable-3way-junction'],
    'tree_small_02':['main'],
    'covered_car':['main','car-cover','wheel-01','wheel-02','wheel-03','wheel-04'],
    'security_camera_01':['main'],
    'modular_chainlink_fence':['modular-chainlink-fence-double','modular-chainlink-fence',
                               'modular-chainlink-fence-post','modular-chainlink-fence-door-gate'],
}
SUPPORT = {**YARD,
    'modular_factory_facade': ['wall-standard-standard-01','wall-window-centered-large-01',
                               'window-centered-large-01','cornice02-standard-standard-01'],
    'modular_metal_gutter': ['*'],
    'modular_electric_cables': ['*'],
    'modular_electricity_poles': ['*'],
    'modular_pipes': ['*'],
    'modular_pipes_plastic_01': ['*'],
    'modular_chainlink_fence': ['*'],
    'security_camera_01': ['main'],
    'water_manhole_cover': ['main'],
    'concrete_road_barrier': ['main'],
    'old_tyre': ['main'],
    'boombox': ['main'],
    'sofa_02': ['main'],
    'plastic_monobloc_chair_01': ['main'],
    'covered_car': ['main'],
}
ROTATE = Matrix.Diagonal((-1,-1,1,1))


def file_set(slug):
    directory=POLY_CACHE/slug
    api=json.loads(fetch('https://api.polyhaven.com/files/'+slug,directory/'files.json'))
    best='2k' if ('facade' in slug and '2k' in api['gltf']) else '1k'
    levels=api['gltf']
    level=next(k for k in (best,'1k','2k','4k','8k') if k in levels and 'gltf' in levels[k])
    spec=levels[level]['gltf']
    model=directory/spec['url'].rsplit('/',1)[-1]
    return model,spec


def stage(sources, catalog=Path('work/poly/models.json')):
    available=json.loads(catalog.read_text())
    for slug in sources:
        model,spec=file_set(slug)
        sources_to_get=[(model,spec)]
        for file, include in spec['include'].items():
            path=Path(file)
            require(not path.is_absolute() and '..' not in path.parts,'invalid glTF relative URI')
            sources_to_get.append((model.parent/path,include))
        for path,entry in sources_to_get:
            fetch(entry['url'],path,entry['size'],entry['md5'])
            creator=', '.join(available[slug]['authors'])
            print(f'| {path} | https://polyhaven.com/a/{slug} | {creator} | CC0 | 2026-12-22 |',flush=True)


def gltf(slug, reset=True):
    model,spec=file_set(slug)
    registered(str(model))
    for relative in spec['include']:
        registered(str(model.parent/relative))
    document=json.loads(model.read_text())
    for i, material in enumerate(document['materials']):
        material['name']=f'KPK {i:02d} '+material.get('name','material')
        if not reset:
            material['name']=f'{slug} {i:02d}'
    if slug=='tree_small_02':
        from tree_lod import compact_leaves
        compact_leaves(document,model.parent)
    scratch=model.parent/'converted-material-names.gltf'
    scratch.write_text(json.dumps(document))
    if reset:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    existing=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(scratch.resolve()))
    objects={clean(o.name):o for o in bpy.context.scene.objects if o.type=='MESH' and o not in existing}
    transforms={o:o.matrix_world.copy() for o in objects.values()}
    for obj,matrix in transforms.items():
        obj.matrix_world=ROTATE@matrix
    bpy.context.view_layer.update()
    return model.parent,document,objects


def surface_materials(directory,document,objects,pack,first,slug,shared=None,embedded=None):
    materials={m.name:m for o in objects for m in o.data.materials if m}
    originals={m.get('name',f'Material {i}'):m for i,m in enumerate(document['materials'])}
    for name in materials:
        require(name in originals,f'{slug}: material {name} missing from glTF')
    count=len(materials)
    cols=math.ceil(math.sqrt(count))
    rows=math.ceil(count/cols)
    if shared:
        sid,atlas_a,atlas_b,(origin_x,origin_y,atlas_w,atlas_h)=shared
    else:
        sid,origin_x,origin_y,atlas_w,atlas_h=first,0,0,1024,1024
        atlas_a=Image.new('RGBA',(1024,1024),(40,32,28,255))
        atlas_b=Image.new('RGBA',(1024,1024),(128,128,170,0))
    w,h=atlas_w//cols,atlas_h//rows
    layout={}
    slots={}
    def image(info, default, mode='RGBA'):
        if not info:
            return Image.new(mode,(w-4,h-4),default)
        ref=document['textures'][info['index']]
        entry=document['images'][ref['source']]
        if embedded is None:
            path=directory/entry['uri']
            registered(str(path))
        else:
            path=embedded(entry)
        with Image.open(path) as value:
            return value.convert(mode).resize((w-4,h-4),Image.Resampling.LANCZOS)
    for i,(name,material) in enumerate(sorted(materials.items())):
        data=originals[name]
        pbr=data.get('pbrMetallicRoughness',{})
        kind='opaque'
        if data.get('alphaMode')=='MASK':
            kind='masked'
        elif data.get('alphaMode')=='BLEND' or 'glass' in name.lower():
            kind='glass'
        if any(s in slug for s in ('tree','plant')) and ('leaf' in name.lower() or 'leav' in name.lower()):
            kind='masked'
        cx,cy=origin_x+(i%cols)*w,origin_y+(i//cols)*h
        factor=pbr.get('baseColorFactor',[1,1,1,1])
        a=image(pbr.get('baseColorTexture'),(255,255,255,255))
        a=a.point([round(j*f) for f in factor for j in range(256)])
        ar,ag,ab,alpha=a.split()
        if kind=='opaque' and data.get('occlusionTexture'):
            alpha=image(data['occlusionTexture'],(255,255,255,255)).getchannel('R')
        n=image(data.get('normalTexture'),(128,128,255,255))
        mr=image(pbr.get('metallicRoughnessTexture'),(255,255,255,255))
        rough=mr.getchannel('G').point(lambda v:round(v*pbr.get('roughnessFactor',1)))
        metal=mr.getchannel('B').point(lambda v:round(v*pbr.get('metallicFactor',1)))
        atlas_a.paste(Image.merge('RGBA',(ar,ag,ab,alpha)),(cx+2,cy+2))
        atlas_b.paste(Image.merge('RGBA',(n.getchannel('R'),ImageOps.invert(n.getchannel('G')),rough,metal)),(cx+2,cy+2))
        emission=max(data.get('emissiveFactor',[0,0,0])) if slug.startswith('street_lamp') else 0
        key=(kind,emission)
        if key not in slots:
            mid=first+len(slots)
            slots[key]=mid
            pack.material(mid,sid,kind=kind,emissive=emission)
        material['kpk_id']=slots[key]
        layout[name]=(cx+2,cy+2,w-4,h-4)
    if not shared:
        pack.surface(sid,slug.replace('_',' '),1,atlas_a,atlas_b)
    for obj in objects:
        active=obj.data.uv_layers.active
        if not active:
            continue
        # Imported UV is bottom-up in Blender. KPK uses the stored image's top edge.
        for polygon in obj.data.polygons:
            material=obj.data.materials[polygon.material_index]
            cx,cy,tw,th=layout[material.name]
            for li in polygon.loop_indices:
                u,v=active.data[li].uv
                u=u % 1 if u<-.001 or u>1.001 else max(0,min(1,u))
                v=v % 1 if v<-.001 or v>1.001 else max(0,min(1,v))
                active.data[li].uv=(cx+u*tw)/1024,(cy+(1-v)*th)/1024
    return first+len(slots)



def author_sway(objects,slug):
    for obj in objects:
        if not any(k in slug for k in ('cable','tree','plant','awning')):
            continue
        points=[obj.matrix_world@v.co for v in obj.data.vertices]
        lo=[min(p[i] for p in points) for i in range(3)]
        hi=[max(p[i] for p in points) for i in range(3)]
        spans=[b-a for a,b in zip(lo,hi)]
        horizontal=max((0,1),key=lambda i:spans[i])
        loose=set(range(len(points)))
        if any(k in slug for k in ('tree','plant')):
            loose={idx for polygon in obj.data.polygons
                   if any(k in obj.data.materials[polygon.material_index].name.lower()
                          for k in ('leaf','leav','foliage','flower'))
                   for idx in polygon.vertices}
        sway=obj.vertex_groups.new(name='KADE_SWAY')
        for i in loose:
            p=points[i]
            if 'cable' in slug:
                t=(p[horizontal]-lo[horizontal])/max(.001,spans[horizontal])
                weight=.8*math.sin(math.pi*t)**2
            elif 'awning' in slug:
                t=(p[horizontal]-lo[horizontal])/max(.001,spans[horizontal])
                weight=.8*t*t
            else:
                t=(p.z-lo[2])/max(.001,spans[2])
                weight=.48+.49*t
            sway.add([i],weight,'REPLACE')


def select(piece,objects,slug):
    if piece not in ('main','main@dirty'):
        return [objects[piece]]
    keys=list(objects)
    if slug=='modular_electricity_poles':
        return [objects[k] for k in keys if k.startswith('preset-02-')]
    if slug in ('fire_hydrant','metal_trash_can','exterior_aircon_unit') or slug.startswith('rollershutter_'):
        dirty=('aged','rust','graffiti')
        chosen=[k for k in keys if any(flag in k for flag in dirty)==(piece=='main@dirty')]
        return [objects[k] for k in chosen]
    return list(objects.values())


def build(out,sources):
    planned=json.loads((out/'planned.json').read_text())
    manifest=json.loads((out/'index.json').read_text())
    previous={}
    for row in manifest['catalog']:
        previous[row['name']]=row['id']
    packs=[]
    next_material=BASE+88
    next_mesh=max([CONTRACT['MESH_ASSET_BASE']+111]+[i for n,i in previous.items() if not n.startswith('character/')])+1
    for slug in sources:
        directory,doc,objects=gltf(slug)
        rows=[r for r in planned if r['name'].split('/')[1:2]==[clean(slug)]]
        preferred=CORE.get(slug,YARD.get(slug,SUPPORT.get(slug,['main'])))
        selected=[row for row in rows if row['name'].rsplit('/',1)[1] in preferred or '*' in preferred]
        require(selected, f'{slug} has no planned pieces')
        scene=[(row,select(row['name'].rsplit('/',1)[1],objects,slug)) for row in selected]
        used=list(dict.fromkeys(itertools.chain.from_iterable(objs for _,objs in scene)))
        pack=Pack()
        author_sway(used,slug)
        next_material=surface_materials(directory,doc,used,pack,next_material,slug)
        require(next_material<=256, 'material upload limit exhausted')
        for row,objs in scene:
            name=row['name']
            require(objs,f'no meshes selected for {name}')
            mesh_id=previous.get(name,next_mesh)
            if name not in previous:
                next_mesh+=1
            ratios=(.31,.126,.041) if slug=='tree_small_02' else (1,.53,.23)
            convert(pack,name,mesh_id,[objs],origin=row['pivot'],ratios=ratios)
        packs.append(pack)
    publish(packs,out,'polyhaven-block',CONTRACT)


if __name__=='__main__':
    action,*sources=sys.argv[sys.argv.index('--')+1:]
    if action=='stage':
        stage(sources or CORE)
    elif action=='build':
        build(Path('out'),sources or CORE)
    elif action=='yard':
        build(Path('out'),[*CORE,*YARD])
    else:
        raise ValueError(action)
