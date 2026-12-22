"""Render the pilot GLBs in a second viewer under a matching low sun."""
from mathutils import Vector
import json
from pathlib import Path
import sys
import bpy


def review(name, position, target, label=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str((Path('out') / (name+'.glb')).resolve()))
    for lod in ('mid','far'):
        for obj in [bpy.data.objects[lod], *bpy.data.objects[lod].children_recursive]:
            obj.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.012))
    bpy.context.object.data.materials.append(bpy.data.materials.new('Review ground'))
    bpy.context.object.active_material.diffuse_color = (.19,.18,.17,1)
    def aim(obj, toward):
        obj.rotation_euler = (Vector(toward)-obj.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=position)
    scene.camera = bpy.context.object
    scene.camera.data.lens = 27
    aim(scene.camera,target)
    bpy.ops.object.light_add(type='SUN',location=(-32,-16,16.7))
    sun = bpy.context.object
    sun.data.energy = 2.7
    sun.data.color = (1,.82,.62)
    sun.data.angle = .055
    aim(sun,(0,0,0))
    world = bpy.data.worlds.new('Review sky')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.51,.61,.73,1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .62
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    scene.render.resolution_x = 900
    scene.render.resolution_y = 560
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.filepath = f'review-{label or name}.jpg'
    bpy.ops.render.render(write_still=True)


names = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
if names:
    for item in json.loads(Path('out/index.json').read_text()):
        name = item['name']
        if name in names:
            w = item['width']
            review(name,(-w*.57,-4,1.65),(w*.11,.22,4.32))
        if f'shop:{name}' in names and item['signs']:
            sign = item['signs'][0]
            focus = sign['position'][0] - min(1.28,sign['size'][0]*.15)
            review(name,(focus-.64,-2,1.65),(focus,1,1.56),'shop-'+name)
else:
    review('orchard-deli',(-4.14,-4,1.65),(1.58,.22,5.5))
    review('alder-brownstone',(-2.82,-4,1.65),(1.08,.22,5.5))
