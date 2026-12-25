# Turns one full-resolution scan into a light game mesh (two levels) plus the maps the ink recipe needs.
# blender -b --factory-startup --python bake_scan.py -- DL_DIR OUT_DIR NAME LOD0 LOD1 SIZE
import bpy
import json
import math
import sys
import numpy as np
from mathutils import Vector

dl, out, name, lod0, lod1, size = sys.argv[sys.argv.index('--') + 1:]
lod0, lod1, size = int(lod0), int(lod1), int(size)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{dl}/{name}/{name}.gltf')
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.render.threads_mode, scene.render.threads = 'FIXED', 8


def only(*objects, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def triangles(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


parts = [o for o in scene.objects if o.type == 'MESH']
only(*parts)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
if len(parts) > 1:
    bpy.ops.object.join()
high = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# The scans are open shells that lean and face any which way. Turn each so its face looks front (-Y)
# and stands upright; a closed rock has no face, so it stays.
mean = Vector((0, 0, 0))
high.data.calc_loop_triangles()
area = 0.0
for polygon in high.data.polygons:
    mean += polygon.normal * polygon.area
    area += polygon.area
mean /= area
if mean.length > .25:
    turn = mean.normalized().rotation_difference(Vector((0, -1, 0)))
    high.data.transform(turn.to_matrix().to_4x4())
    high.data.update()
print('BAKED facing', name, [round(v, 2) for v in mean])
# Stand every scan the same way: centred, foot on the ground, so placements are predictable.
corners = [v.co.copy() for v in high.data.vertices]
low_corner = Vector([min(c[i] for c in corners) for i in range(3)])
high_corner = Vector([max(c[i] for c in corners) for i in range(3)])
shift = Vector(((low_corner.x + high_corner.x) / 2, (low_corner.y + high_corner.y) / 2, low_corner.z))
for v in high.data.vertices:
    v.co -= shift
extent = high_corner - low_corner
big = max(extent)

low = high.copy()
low.data = high.data.copy()
low.name = 'low'
scene.collection.objects.link(low)
only(low)
# Scans split vertices along their texture seams; weld them or decimation tears holes open.
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=big * 1e-5)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.objects.active = low
modifier = low.modifiers.new('decimate', 'DECIMATE')
modifier.ratio = min(1.0, lod0 / triangles(low))
bpy.ops.object.modifier_apply(modifier=modifier.name)
# The scan's own unwrap has large islands; a fresh automatic one shatters rough rock into confetti.
bpy.ops.object.shade_smooth()

# Everything is baked on the scan itself, in its own unwrap: projecting a full scan onto a light copy
# takes one core many minutes per pass, and the scan's own colour and normal maps already fit.
material = bpy.data.materials.new('bake')
material.use_nodes = True
high.data.materials.clear()
high.data.materials.append(material)
node = material.node_tree.nodes.new('ShaderNodeTexImage')
material.node_tree.nodes.active = node
low.hide_render = True
world = bpy.data.worlds.new('ao')
scene.world = world


def bake(label, kind, samples, **options):
    image = bpy.data.images.new(label, size, size, alpha=True, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
    node.image = image
    scene.cycles.samples = samples
    only(high)
    bpy.ops.object.bake(type=kind, margin=0, use_clear=False, **options)
    data = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(size, size, 4)


facing = bake('facing', 'NORMAL', 1, normal_space='OBJECT')
position = bake('position', 'POSITION', 1)
world.light_settings.distance = big * .022
crease = bake('crease', 'AO', 8)
world.light_settings.distance = big * .16
hollow = bake('hollow', 'AO', 8)
np.savez_compressed(f'{out}/{name}.npz',
                    facing=facing.astype(np.float16), position=position.astype(np.float16),
                    crease=crease[:, :, 0].astype(np.float16), hollow=hollow[:, :, 0].astype(np.float16))


def export(o, path):
    only(o)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_materials='NONE',
                              export_tangents=True, export_normals=True, export_texcoords=True)


export(low, f'{out}/{name}-0.glb')
counts = [triangles(low)]
only(low)
modifier = low.modifiers.new('far', 'DECIMATE')
modifier.ratio = min(1.0, lod1 / counts[0])
bpy.ops.object.modifier_apply(modifier=modifier.name)
export(low, f'{out}/{name}-1.glb')
counts.append(triangles(low))
with open(f'{out}/{name}.json', 'w') as handle:
    json.dump({'tris': counts, 'size': [extent.x, extent.z, extent.y], 'scanTris': triangles(high)}, handle)
print('BAKED', name, counts, [round(v, 2) for v in extent])
