"""Original Roofcrab. Blender 4.5, background CPU export. Coordinates here use game X, up, forward."""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(92)
def xyz(x, y, z):
    return (x, -z, y)

armature = bpy.data.armatures.new("Roofcrab rig")
rig = bpy.data.objects.new("Roofcrab", armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bones = {}
def bone(name, anchor):
    b = armature.edit_bones.new(name)
    b.head = xyz(*anchor)
    b.tail = xyz(anchor[0], anchor[1] + .2, anchor[2])
    if bones:
        b.parent = armature.edit_bones["Shell"]
    bones[name] = anchor

bone("Shell", (0, 0, 0))
for i in range(8):
    side = -1 if i < 4 else 1
    z = [.49, .16, -.23, -.61][i % 4]
    bone(f"Upper{i}", (side * .65, -.16, z))
    bone(f"Shin{i}", (side * 1.03, -.13, z * 1.3))
    bone(f"Toe{i}", (side * 1.38, -.74, z * 1.53))
    bone(f"Joint{i}", (side * 1.03, -.13, z * 1.3))
for side in (-1, 1):
    bone(f"Arm{side}", (side * .48, -.13, .38))
    bone(f"Palm{side}", (side * .70, -.26, .83))
    bone(f"Finger{side}", (side * .76, -.25, 1.01))
    bone(f"Eye{side}", (side * .31, .01, .76))
bpy.ops.object.mode_set(mode='OBJECT')

material = bpy.data.materials.new("Crab ink pigment")
material.use_nodes = True
pigment = material.node_tree.nodes.new('ShaderNodeVertexColor')
pigment.layer_name = 'Pigment'
material.node_tree.links.new(pigment.outputs['Color'], material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])

STONE = (.60, .57, .50)
PALE = (.82, .77, .67)
BELLY = (.71, .48, .35)
BLACK = (.044, .044, .037)
CRACK = (.105, .087, .064)

def bake(name, size):
    vertices, faces, inks, groups = [], [], [], []
    def orb(joint, centre, radii, tint, n, m, jag=.07):
        # Poles are shared. Intermediate facets carry the slight asymmetry of a chipped shell.
        base = len(vertices)
        anchor = bones[joint]
        def point(x, y, z):
            vertices.append(xyz(anchor[0] + centre[0] + x, anchor[1] + centre[1] + y, anchor[2] + centre[2] + z))
            groups.append(joint)
        def face(f):
            faces.append(tuple(base + i for i in f))
            tone = rng.uniform(.85, 1.09)
            inks.append((*[min(1, c * tone) for c in tint], 1))
        point(0, radii[1], 0)
        for r in range(1, m):
            phi = math.pi * r / m
            for i in range(n):
                theta = math.tau * i / n
                wobble = rng.uniform(1-jag, 1+jag)
                point(radii[0] * math.sin(phi) * math.cos(theta) * wobble, radii[1] * math.cos(phi),
                      radii[2] * math.sin(phi) * math.sin(theta) * wobble)
        point(0, -radii[1], 0)
        bottom = len(vertices) - base - 1
        for i in range(n):
            j = (i + 1) % n
            face((0, 1 + j, 1 + i))
            for r in range(m - 2):
                a = 1 + r*n
                face((a+i, a+j, a+n+j, a+n+i))
            face((bottom, bottom-n+i, bottom-n+j))
    n, m = size
    orb("Shell", (0,.01,0), (.96,.40,.69), STONE, n*2, m*2, .043)
    for row in range(5):
        orb("Shell", (0,-.30,-.34 + row*.158), (.71 - row*.045,.12,.14), BELLY, n, m)
    for side in (-1, 1):
        for ring in range(6):
            orb("Shell", (side*(.73 + .11*math.sin(ring*.56)), -.02, -.50+ring*.19), (.15,.14,.17), PALE, n, m)
        orb(f"Eye{side}", (0,.15,.045), (.050,.20,.047), BLACK, n, m)
        orb(f"Eye{side}", (0,.31,.054), (.078,.086,.068), STONE, n, m)
        orb(f"Eye{side}", (0,.327,.103), (.057,.057,.029), BLACK, n, m)
        orb(f"Eye{side}", (-.014,.345,.126), (.013,.014,.008), PALE, max(4,n//2), max(3,m//2))
        big = 1.53 if side == -1 else .78
        orb(f"Arm{side}", (0,.22,0), (.115*big,.245,.13*big), STONE, n, m)
        orb(f"Palm{side}", (0,.16,0), (.21*big,.24*big,.155*big), PALE, n*2, m)
        orb(f"Palm{side}", (-.10*side,.36*big,0), (.092*big,.15*big,.073*big), STONE, n, m)
        orb(f"Finger{side}", (0,.12,0), (.088*big,.20*big,.10*big), STONE, n, m)
        for k in range(3):
            orb(f"Palm{side}", (-.08*side,.34*big+k*.041,-.041), (.031,.017,.030), CRACK, 6, 3)
    for i in range(8):
        orb(f"Upper{i}", (0,.17,0), (.129,.22,.135), STONE, n,m)
        orb(f"Shin{i}", (0,.25,0), (.086,.29,.10), PALE, n,m)
        orb(f"Joint{i}", (0,.02,0), (.10,.095,.10), BLACK, n,m)
        orb(f"Toe{i}", (0,.06,0), (.057,.133,.061), BLACK, n,m)
    if n >= 8:
        # Branching fissures on the face are shallow tapered ribbons.
        for j in range(10 if n >= 12 else 5):
            theta = (j - 4.5) * .246
            top = [rng.uniform(.22,.32), rng.uniform(.29,.35)]
            path = [(theta, top[0]), (theta + .078, .17), (theta + .022, .11),
                    (theta + .12, .015), (theta + .19, -.03)]
            for k in range(len(path)-1):
                a, b = path[k], path[k+1]
                base = len(vertices)
                for turn, y, w in [(*a, -.007), (*a, .007), (*b, .006), (*b, -.006)]:
                    radius = math.sqrt(max(0, 1 - (y / .41)**2))
                    vertices.append(xyz(math.sin(turn+w)*.978*radius, y, math.cos(turn+w)*.71*radius))
                    groups.append("Shell")
                faces.append((base,base+1,base+2,base+3)); inks.append((*CRACK,1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.data.materials.append(material)
    color = mesh.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='CORNER')
    for polygon, ink in zip(mesh.polygons, inks):
        polygon.use_smooth = True
        for loop in polygon.loop_indices:
            color.data[loop].color = ink
    mesh.color_attributes.active_color = color
    weights = {n: obj.vertex_groups.new(name=n) for n in bones}
    for i, group in enumerate(groups):
        weights[group].add([i], 1.0, 'REPLACE')
    deform = obj.modifiers.new('Crab articulated shell', 'ARMATURE')
    deform.object = rig
    mesh.calc_loop_triangles()
    print(name, len(mesh.loop_triangles), 'triangles')

for name, size in [('Close', (16, 10)), ('Middle', (10, 7)), ('Far', (5, 4))]:
    bake(name, size)
output = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_animations=False, export_all_vertex_colors=True)
