"""Measure visible source meshes without downloading or decoding their textures."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import itertools
import json
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen

import bpy
from mathutils import Matrix, Quaternion, Vector

MODELS = {
    'facade': ['modular_urban_apartments_facade', 'modular_factory_facade', 'modular_fire_escape',
               'modular_metal_gutter', 'modular_pipes', 'modular_pipes_plastic_01', 'modular_industrial_pipes_01',
               'rollershutter_door', 'rollershutter_window_01', 'rollershutter_window_02',
               'rollershutter_window_03', 'exterior_aircon_unit', 'security_camera_01', 'security_camera_02'],
    'street': ['modular_electricity_poles', 'modular_electric_cables', 'street_lamp_01', 'street_lamp_02',
               'utility_box_01', 'utility_box_02', 'fire_hydrant', 'concrete_road_barrier',
               'concrete_road_barrier_02', 'water_manhole_cover', 'modular_chainlink_fence',
               'modular_street_seating'],
    'prop': ['metal_trash_can', 'old_tyre', 'boombox', 'sofa_02', 'sofa_03', 'plastic_monobloc_chair_01',
             'dining_chair_02', 'painted_wooden_chair_01', 'industrial_pastic_container', 'trashbag'],
    'plant': ['island_tree_01', 'island_tree_02', 'island_tree_03', 'jacaranda_tree', 'tree_small_02',
              'potted_plant_01', 'potted_plant_02', 'weed_plant_02'],
    'vehicle': ['covered_car'],
}
ROCK = Path('sources/rocketbox')
DOG_REMOTE = 'Assets/Animals/Dog_GermanShepard_01/Export/Dog_GermanShepard_01.fbx'
DOG = ROCK / DOG_REMOTE.split('/', 2)[2]
RAW = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/'
POLY_CACHE = Path('sources/polyhaven')
SOURCE_TO_GAME = Matrix.Diagonal((-1,1,-1,1))


def fetch(url, target=None, size=None, md5=None):
    if target and target.exists():
        payload = target.read_bytes()
    else:
        req = Request(url,headers={'User-Agent':'KADE asset planning and conversion'})
        ceiling=max(24_000_000,min(128_000_000,size or 0))
        with urlopen(req,timeout=80) as response:
            payload=response.read(ceiling+1)
        if len(payload)>ceiling:
            raise ValueError(url)
        if target:
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(payload)
    if size is not None and len(payload)!=size or md5 and hashlib.md5(payload).hexdigest()!=md5:
        raise ValueError(f'length or checksum mismatch: {url}')
    return payload


def clean(value):
    return re.sub('[^a-z0-9]+','-',value.lower()).strip('-')


def vec(value):
    return [round(float(v),5) for v in value]


def extremes(points):
    points=list(points)
    return Vector(min(p[i] for p in points) for i in range(3)), Vector(max(p[i] for p in points) for i in range(3))


def matrix(node):
    if 'matrix' in node:
        return Matrix([node['matrix'][i::4] for i in range(4)])
    pos=node.get('translation',(0,0,0))
    x,y,z,w=node.get('rotation',(0,0,0,1))
    return Matrix.LocRotScale(Vector(pos),Quaternion((w,x,y,z)),Vector(node.get('scale',(1,1,1))))


def source_model(slug):
    folder=POLY_CACHE/slug
    files=json.loads(fetch('https://api.polyhaven.com/files/'+slug,folder/'files.json'))
    levels=files['gltf']
    level=next(k for k in ('1k','2k','4k','8k') if k in levels and 'gltf' in levels[k])
    spec=levels[level]['gltf']
    filename=spec['url'].rsplit('/',1)[1]
    source=json.loads(fetch(spec['url'],folder/filename,spec['size'],spec['md5']))
    return source, f'{folder}/{filename}'


def gltf_nodes(data):
    meshes, accessors=data['meshes'],data['accessors']
    def walk(node_idx,parent):
        node=data['nodes'][node_idx]
        tm=parent @ matrix(node)
        if 'mesh' in node:
            geom=meshes[node['mesh']]
            points=[]
            for primitive in geom['primitives']:
                acc=accessors[primitive['attributes']['POSITION']]
                points.extend(tm @ Vector(point) for point in itertools.product(*zip(acc['min'],acc['max'])))
            yield node.get('name',geom.get('name',f'piece-{node_idx+1}')),tm.translation.copy(),*extremes(points)
        for child in node.get('children',[]):
            yield from walk(child,tm)
    for node in data['scenes'][data.get('scene',0)]['nodes']:
        yield from walk(node, SOURCE_TO_GAME)


def block_grid(slug, piece, lo, hi):
    if slug not in ('modular_urban_apartments_facade','modular_factory_facade'):
        return {}
    span=hi-lo
    span_x=round(span.x,3)
    span_y=round(span.y,3)
    width=round(span.x)
    planar=span.z<.8 and width in (1,2,3,6,9) and abs(span_x-width)<.055
    straight=planar and abs(span_y-3)<.011
    result={'grid':{'step':[width if planar else None,3.0 if straight else None,None],
                    'width':span_x,'height':span_y,'depth':round(span.z,3)}}
    if straight:
        # The source is authored to a facade plane at z=0. Blank panels, reveals
        # and inserts share the bay anchors, even when the mesh only occupies an edge.
        result['faces']={'left':{'axis':'x','offset':round(lo.x,3)},
                         'right':{'axis':'x','offset':round(lo.x+width,3)},
                         'bottom':{'axis':'y','offset':round(lo.y,3)},
                         'top':{'axis':'y','offset':round(lo.y+3,3)},
                         'wall-plane':{'axis':'z','offset':0}}
    return result


def model_rows(pair):
    group,slug=pair
    data,filename=source_model(slug)
    raw=list(gltf_nodes(data))
    if not raw:
        raise ValueError(f'empty geometry: {slug}')
    if slug.startswith(('modular_','rollershutter_')) or slug in ('exterior_aircon_unit','fire_hydrant','metal_trash_can'):
        pieces=raw if len(raw)>1 else [('main',*raw[0][1:])]
    else:
        lo, hi=extremes([v for row in raw for v in row[2:]])
        centre=Vector(((lo.x+hi.x)/2,lo.y,(lo.z+hi.z)/2))
        pieces=[('main',centre,lo,hi)]
    assembled=[]
    if slug=='covered_car':
        pieces.extend(raw)
    if slug in ('fire_hydrant','metal_trash_can','exterior_aircon_unit') or slug.startswith('rollershutter_'):
        if slug=='fire_hydrant':
            clean_parts=[r for r in raw if 'aged' not in r[0].lower()]
            dirty_parts=[r for r in raw if 'aged' in r[0].lower()]
        elif slug=='metal_trash_can':
            clean_parts=[r for r in raw if 'rust' not in r[0].lower()]
            dirty_parts=[r for r in raw if 'rust' in r[0].lower()]
        else:
            clean_parts, dirty_parts=raw[:1],raw[1:2]
        for label,variant in [('main',clean_parts),('main@dirty',dirty_parts)]:
            if variant:
                lo,hi=extremes([v for row in variant for v in row[2:]])
                assembled.append((label,variant[0][1],lo,hi))
    if slug=='modular_electricity_poles':
        variant=[r for r in raw if clean(r[0]).startswith('preset-02-')]
        pole=next(r for r in variant if clean(r[0])=='preset-02-pole')
        lo,hi=extremes([v for row in variant for v in row[2:]])
        assembled.append(('main',pole[1],lo,hi))
    rows=[]
    for piece,pivot,minimum,maximum in pieces+assembled:
        piece='@'.join(clean(part) for part in piece.split('@'))
        lo,hi=minimum-pivot,maximum-pivot
        rows.append(dict(name=f'{group}/{clean(slug)}/{piece}',category=group,min=vec(lo),max=vec(hi),
                         pivot=vec(pivot),status='planned',**block_grid(slug,piece,lo,hi)))
    return slug,filename,rows


def dog():
    fetch(RAW+DOG_REMOTE,DOG)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(DOG.resolve()),use_image_search=False,use_anim=False)
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
    obj=max(objects,key=lambda o:len(o.data.vertices))
    def game(p):
        return Vector((p.x,p.z,-p.y))
    lo,hi=extremes(game(obj.matrix_world@v.co) for v in obj.data.vertices)
    pivot=Vector(((lo.x+hi.x)/2,lo.y,(lo.z+hi.z)/2))
    return dict(name='animal/dog-german-shepard/main',category='animal',min=vec(lo-pivot),max=vec(hi-pivot),
                pivot=vec(pivot),status='planned',note='Rocketbox German Shepherd, highest-detail source mesh in rest pose')


def decal(name,w,h,source):
    return dict(name=f'decal/{name}',category='decal',min=[-w/2,0,0],max=[w/2,h,0],pivot=[0,0,0],
                status='planned',note=f'{w:g} m wide × {h:g} m high. {source}')


def write():
    args=sys.argv[sys.argv.index('--')+1:]
    out=Path(args[0] if args else 'out')
    out.mkdir(exist_ok=True)
    catalog=Path('work/poly/models.json')
    poly=json.loads(fetch('https://api.polyhaven.com/assets?t=models',catalog))
    rows=[]
    sources=[]
    with ThreadPoolExecutor(max_workers=2) as pool:
        for slug,filename,models in pool.map(model_rows,[(g,s) for g, ss in MODELS.items() for s in ss]):
            rows.extend(models)
            creators=', '.join(poly[slug]['authors'])
            sources.append(f'| {filename} | https://polyhaven.com/a/{slug} | {creators} | CC0 | 2026-12-22 |')
            print(f'{slug}: {len(models)} measured pieces',flush=True)
    rows.extend([dog(),
        decal('concrete-crack',2,2,'From a 2 m Poly Haven cracked_concrete scan'),
        decal('wall-leak',.8,1.2,'Placement scale for ambientCG Leaking001'),
        decal('ground-stain',1.1,.8,'Placement scale for ambientCG SurfaceImperfections001'),
        decal('leaf-litter',.9,.6,'Placement scale for a cropped leaf-scatter scan'),
        decal('fly-poster',.42,.59,'Original A2 paper artwork with invented text')])
    active=out/'index.json'
    if active.exists():
        ready={m['name'] for m in json.loads(active.read_text())['catalog']}
        for row in rows:
            if row['name'] in ready:
                row['status']='ready'
    assert len({r['name'] for r in rows})==len(rows),'duplicate stable names'
    pending=out/'planned.tmp'
    pending.write_text(json.dumps(rows,indent=2)+'\n')
    pending.replace(out/'planned.json')
    Path('work/poly/geometry-register.md').write_text('\n'.join(sources)+'\n')
    print(f'{len(rows)} planning entries')


if __name__=='__main__':
    write()
