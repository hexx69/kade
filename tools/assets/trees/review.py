"""CPU Cycles review of the exported GLBs."""
from pathlib import Path
import json
import math
import sys

import bpy
from mathutils import Vector

source, output, mode = sys.argv[sys.argv.index("--")+1:]
source, output = Path(source).resolve(), Path(output).resolve()
output.mkdir(parents=True,exist_ok=True)


def studio(hero=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = 14 if hero else 7
    s.cycles.use_denoising = True
    s.cycles.transparent_max_bounces = 72
    s.render.threads_mode = 'FIXED'
    s.render.threads = 3
    s.render.resolution_x, s.render.resolution_y = (440,480) if hero else (250,340)
    s.render.image_settings.file_format = 'PNG'
    s.world = bpy.data.worlds.new('sky')
    s.world.use_nodes = True
    s.view_settings.view_transform = 'AgX'
    bpy.ops.object.light_add(type='SUN', location=(0,0,12))
    sun = bpy.context.object
    bpy.ops.object.camera_add()
    s.camera = bpy.context.object
    return s,sun


def light(s,sun,evening=False):
    sky = s.world.node_tree.nodes['Background']
    sky.inputs[0].default_value = (.44,.64,.91,1) if not evening else (.47,.48,.63,1)
    sky.inputs[1].default_value = .83 if not evening else .55
    sun.data.color = (1.,.905,.76) if not evening else (1.,.48,.21)
    sun.data.energy = 2.0 if not evening else 2.8
    sun.data.angle = .075
    direction = Vector((.48,.44,-.77)) if not evening else Vector((.18,-.95,-.23))
    sun.rotation_euler = direction.to_track_quat('-Z','Y').to_euler()


def block(name, point, scale, color):
    bpy.ops.mesh.primitive_cube_add(size=1,location=point)
    o=bpy.context.object
    o.name=name
    o.scale=scale
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    o.data.materials.append(m)


def ground(shrub=False):
    block('soil', (0,0,-.128), (1.58,1.58,.25), (.105,.078,.052))
    block('walk-left', (-2.42,0,-.12), (3.25,150,.24), (.27,.265,.24))
    block('walk-right', (2.42,0,-.12), (3.25,150,.24), (.31,.3,.27))
    for sign in (-1,1):
        block('walk', (0,sign*50,-.12), (1.60,98.4,.24), (.30,.285,.25))
    block('street', (-14,0,-.24),(20,150,.24),(.126,.135,.14))
    block('block', (7.2,12,2.8),(3.4,14,5.6),(.34,.26,.205))
    block('block', (-7.3,21,3.6),(4.7,9,7.2),(.23,.24,.24))


def render(s,path,origin,target,lens):
    s.camera.location = origin
    s.camera.rotation_euler = (Vector(target)-Vector(origin)).to_track_quat('-Z','Y').to_euler()
    s.camera.data.lens = lens
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def lod(name):
    for obj in bpy.data.objects:
        if obj.parent and obj.parent.type == 'EMPTY' and obj.parent.name in ('near','mid','far'):
            obj.hide_render = obj.parent.name != name


if mode == 'hero':
    for file in ('original.glb','player.glb'):
        s,sun = studio(True)
        bpy.ops.import_scene.gltf(filepath=str(source/file))
        for obj in bpy.data.objects:
            if obj.type == 'MESH' and (obj.name == 'far' or obj.name.startswith('far.')):
                obj.hide_render = True
        light(s,sun)
        for view,offset in [('rear',(0,1.03,1.73)),('side',(1.03,.17,1.69)),
                            ('crown',(.21,.47,2.56)),('front',(-.18,-1.03,1.72))]:
            render(s,output/f'{Path(file).stem}-{view}.png',offset,(0,.008,1.645),64)
else:
    manifest = json.loads((source/'index.json').read_text())
    for item in manifest:
        name = item['name']
        if mode == 'study' and name not in ('plane-mature','honey-locust','pin-oak'):
            continue
        s,sun = studio()
        ground()
        bpy.ops.import_scene.gltf(filepath=str(source/item['file']))
        if mode == 'night':
            lod('near')
            s.world.node_tree.nodes['Background'].inputs[1].default_value = .07
            sun.data.energy = 0
            bpy.ops.object.light_add(type='AREA', location=(-1.64,-1,4.1))
            lamp = bpy.context.object
            lamp.data.energy = 380
            lamp.data.color = (1,.68,.37)
            lamp.data.size = .7
            render(s,output/f'{name}-3-night.png',(.4,-2.97,1.65),(0,0,1.18),33)
            continue
        for name_lod,distance in [('near',3),('mid',15),('far',60)]:
            lod(name_lod)
            for evening in (False,True):
                light(s,sun,evening)
                az = .11 if not evening else -.14
                height = item['height']
                target = min(2.48,height*.69) if distance == 3 else height*.53
                render(s,output/f'{name}-{distance}-{"eve" if evening else "day"}.png',
                       (math.sin(az)*distance,-math.cos(az)*distance,1.65),(0,0,target),33)
