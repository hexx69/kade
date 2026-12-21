"""Primitives, sections and hardware in game-space metres."""
import math

import bpy
from mathutils import Vector
from convert import blender

TAU = math.tau


def finish(obj, mat, bevel=0, smooth=False):
    obj.data.materials.append(mat)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    if bevel:
        mod = obj.modifiers.new('Edge radius', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        mod = obj.modifiers.new('Panel normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
    return obj


def box(p, dimensions, mat, bevel=.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=blender(p))
    obj = bpy.context.object
    obj.dimensions = dimensions[0], dimensions[2], dimensions[1]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, mat, bevel)


def tube(a, b, radius, mat, radius_end=None, sides=14):
    a, b = blender(a), blender(b)
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius,
                                   radius2=radius if radius_end is None else radius_end,
                                   depth=(b-a).length, location=(a+b)/2)
    obj = bpy.context.object
    obj.rotation_euler = (b-a).to_track_quat('Z', 'Y').to_euler()
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4 and sides > 8
    return finish(obj, mat, radius*.055 if radius > .028 else 0)


def mesh(points, faces, mat, smooth=True, uv=None):
    data = bpy.data.meshes.new(mat.name)
    data.from_pydata([blender(p) for p in points], [], faces)
    data.update()
    obj = bpy.data.objects.new(mat.name, data)
    bpy.context.collection.objects.link(obj)
    if uv is not None:
        layer = data.uv_layers.new()
        for loop in data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    return finish(obj, mat, smooth=smooth)


def ellipsoid(p, radii, mat, segments=28, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=blender(p))
    obj = bpy.context.object
    obj.scale = radii[0], radii[2], radii[1]
    return finish(obj, mat, smooth=True)


def between(points, radius, mat, sides=12):
    for first, last in zip(points, points[1:]):
        tube(first, last, radius, mat, sides=sides)


def section(rows, point, mat, sides=32, caps=True):
    points = [point(row, TAU*j/sides) for row in rows for j in range(sides)]
    faces = [(i*sides+j, i*sides+(j+1)%sides, (i+1)*sides+(j+1)%sides, (i+1)*sides+j)
             for i in range(len(rows)-1) for j in range(sides)]
    if caps:
        faces.extend((tuple(reversed(range(sides))), tuple(range(len(points)-sides, len(points)))))
    uv = [(j/sides, i/max(1,len(rows)-1)) for i in range(len(rows)) for j in range(sides)]
    return mesh(points, faces, mat, uv=uv)


def bolts(points, y, depth, radius, mat, axis='y'):
    for x, z in points:
        a, b = ((x, y, z), (x, y+depth, z)) if axis == 'y' else ((x, y, z), (x, y, z+depth))
        tube(a, b, radius, mat, sides=6)


def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
