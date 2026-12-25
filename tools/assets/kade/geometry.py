"""Surface construction helpers for the fitted workwear and hair."""
import math
from itertools import pairwise

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

UP = Vector((0, 0, 1))


def mesh_object(name, vertices, faces, material, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, material)
    uv = mesh.uv_layers.new()
    if uvs is not None:
        for loop in mesh.loops:
            uv.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def assign(obj, name):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def retain(obj, keep):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    drop = [f for f in bm.faces if f.index not in keep]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def apply(obj, modifier):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def part(source, mesh, name):
    obj = bpy.data.objects.new(name, mesh.copy())
    bpy.context.collection.objects.link(obj)
    for g in source.vertex_groups:
        obj.vertex_groups.new(name=g.name)
    return obj


def islands(mesh):
    edges = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        edges[a].append(b)
        edges[b].append(a)
    labels = [-1] * len(edges)
    sizes = {}
    for i, label in enumerate(labels):
        if label >= 0:
            continue
        queue = [i]
        labels[i] = i
        for j in queue:
            for k in edges[j]:
                if labels[k] < 0:
                    labels[k] = i
                    queue.append(k)
        sizes[i] = len(queue)
    return {p.index: sizes[labels[p.vertices[0]]] for p in mesh.polygons}


def grid(columns, rows, point, wrap=False):
    vertices = [point(i / (columns if wrap else columns - 1), j / (rows - 1))
                for j in range(rows) for i in range(columns)]
    faces = []
    for j in range(rows - 1):
        for i in range(columns if wrap else columns - 1):
            a, b = j * columns + i, j * columns + (i + 1) % columns
            faces.append((a, b, b + columns, a + columns))
    return vertices, faces


def tube(path, radius, sides=6):
    if isinstance(radius, (float, int)):
        radius = [radius] * len(path)
    vertices = []
    previous_axis = None
    x = None
    for i, (p, r) in enumerate(zip(path, radius)):
        axis = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if previous_axis is None:
            ref = UP if abs(axis.z) < .93 else Vector((1, 0, 0))
            x = axis.cross(ref).normalized()
        else:
            x = previous_axis.rotation_difference(axis) @ x
        previous_axis = axis
        y = axis.cross(x)
        for j in range(sides):
            a = math.tau * j / sides
            vertices.append(p + r * (math.cos(a) * x + math.sin(a) * y))
    faces = []
    for ring in range(len(path) - 1):
        for i in range(sides):
            a, b = ring * sides + i, ring * sides + (i + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.extend([list(reversed(range(sides))), list(range(len(vertices) - sides, len(vertices)))])
    return vertices, faces


def batch(name, material, pieces):
    vertices, faces, uvs = [], [], []
    for piece in pieces:
        v, f = piece[:2]
        uv = piece[2] if len(piece) == 3 else [(0, 0)] * len(v)
        faces.extend(tuple(len(vertices) + i for i in p) for p in f)
        vertices.extend(v)
        uvs.extend(uv)
    return mesh_object(name, vertices, faces, material, uvs)


class Surface:
    """Use the same triangle for garment projection and its skin-weight transfer."""
    def __init__(self, obj):
        mesh = obj.data
        mesh.calc_loop_triangles()
        self.vertices = [v.co.copy() for v in mesh.vertices]
        self.triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
        self.tree = BVHTree.FromPolygons(self.vertices, self.triangles, all_triangles=True)
        names = {g.index: g.name for g in obj.vertex_groups}
        self.weights = [{names[w.group]: w.weight for w in v.groups} for v in mesh.vertices]

    def ray(self, origin, direction, gap=0):
        p, n, _, _ = self.tree.ray_cast(Vector(origin), Vector(direction))
        return p + gap * n if p is not None else None

    def weights_at(self, p):
        hit, _, i, _ = self.tree.find_nearest(p)
        tri = self.triangles[i]
        bary = barycentric_transform(hit, *(self.vertices[j] for j in tri),
                                     Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        out = {}
        for j, factor in zip(tri, bary):
            for name, w in self.weights[j].items():
                out[name] = out.get(name, 0) + max(0, factor) * w
        return out


def ridge_weights(obj, surface=None, fixed=None):
    groups = {}
    for v in obj.data.vertices:
        for name, w in (fixed if fixed is not None else surface.weights_at(v.co)).items():
            if w <= .0001:
                continue
            if name not in groups:
                groups[name] = obj.vertex_groups.new(name=name)
            groups[name].add([v.index], w, "REPLACE")


def sample_path(points, samples=6):
    for a, b in pairwise(points):
        for i in range(samples):
            yield a.lerp(b, i / samples)
    yield points[-1]
