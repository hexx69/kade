"""Original Roofcrab. Blender 4.5, background CPU export. Coordinates here use game X, up, forward."""
import math
import random
import sys
from pathlib import Path

import bpy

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
    bone(f"ToeJoint{i}", (side * 1.38, -.74, z * 1.53))
for side in (-1, 1):
    bone(f"Arm{side}", (side * .48, -.13, .38))
    bone(f"Palm{side}", (side * .70, -.26, .83))
    bone(f"Finger{side}", (side * .76, -.25, 1.01))
    bone(f"Eye{side}", (side * .31, .01, .76))
    bone(f"Mouth{side}", (side * .14, -.13, .69))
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
    def plate(joint, rings, tint, sides=8, seams=True):
        # Cross sections give the limestone a hard crease and a continuous, chipped edge.
        anchor = bones[joint]
        base = len(vertices)
        def append(point):
            vertices.append(xyz(*(a+b for a, b in zip(anchor, point))))
            groups.append(joint)

        surface = []
        for row, (y, x, z, width, depth) in enumerate(rings):
            ring = []
            for j in range(sides):
                angle = math.tau * j / sides
                chip = rng.uniform(.91, 1.06) if width > .018 else 1
                v = (x + math.cos(angle) * width * chip, y, z + math.sin(angle) * depth * chip)
                ring.append(v)
                append(v)
            surface.append(ring)
        for row in range(len(rings) - 1):
            start = base + row * sides
            for j in range(sides):
                k = (j+1) % sides
                faces.append((start+j, start+sides+j, start+sides+k, start+k))
                tone = (.69, .87, 1.0)[(j + (row == 0)) % 3]
                inks.append((*[v * tone for v in tint], 1))
        faces.append(tuple(base+j for j in range(sides)))
        start = base + (len(rings)-1)*sides
        faces.append(tuple(start+j for j in reversed(range(sides))))
        inks.extend([(*tint, 1)] * 2)

        if not seams or sides < 8:
            return
        for j in range(0, sides, 2):
            k = (j+1) % sides
            for band in range(2):
                # Inlay strips lie on a single facet, with an irregular kink and tapered end.
                r = (j + band) % (len(rings)-1)
                a, b = surface[r][j], surface[r][k]
                c, d = surface[r+1][j], surface[r+1][k]
                out = math.tau * (j+.5) / sides
                def mark(u, v):
                    low = tuple(l+(h-l)*u for l,h in zip(a,b))
                    high = tuple(l+(h-l)*u for l,h in zip(c,d))
                    append((low[0]+(high[0]-low[0])*v + .002*math.cos(out),
                            low[1]+(high[1]-low[1])*v,
                            low[2]+(high[2]-low[2])*v + .002*math.sin(out)))
                start = len(vertices)
                for u, v in [(.16,.08),(.36,.52),(.70,.96),(.29,.58)]:
                    mark(u, v)
                faces.append((start,start+1,start+2,start+3))
                inks.append((*CRACK,1))

    n, m = size
    edges = 12 if n >= 12 else 8 if n >= 8 else 5
    plate("Shell", [(-.43,0,.06,.49,.42),(-.27,0,.03,.77,.59),
                    (-.06,0,.02,.98,.78),(.04,0,.01,1.12,.86),
                    (.11,0,0,1.13,.86),(.26,0,-.03,.88,.65)], PALE, edges*2)
    plate("Shell", [(-.41,0,.52,.22,.15),(-.32,0,.59,.42,.21),
                    (-.15,0,.61,.46,.23),(.03,0,.52,.35,.23)], STONE, edges)
    orb("Shell", (0,-.24,.76), (.24,.105,.063), BLACK, n, m, .02)
    for side in (-1, 1):
        plate(f"Mouth{side}", [(-.18,side*.035,.01,.047,.035),(-.105,0,.062,.104,.058),
                              (-.03,side*.018,.060,.100,.056),(.04,side*.036,.009,.061,.04)], BELLY, edges)
        orb(f"Eye{side}", (0,.15,.045), (.050,.20,.047), BLACK, n, m)
        orb(f"Eye{side}", (0,.31,.054), (.078,.086,.068), STONE, n, m)
        orb(f"Eye{side}", (0,.327,.103), (.057,.057,.029), BLACK, n, m)
        orb(f"Eye{side}", (-.014,.345,.126), (.013,.014,.008), PALE, max(4,n//2), max(3,m//2))
        big = 1.38 if side == -1 else .79
        def claw(joint, shape, tint=PALE, seams=True):
            plate(f"{joint}{side}", [(y, side*x*big, z*big, w*big, d*big)
                                    for y,x,z,w,d in shape], tint, edges, seams)
        claw("Arm", [(0,0,0,.10,.09),(.11,0,0,.14,.12),(.25,-.02,0,.113,.092),(.42,0,0,.076,.075)], STONE)
        orb(f"Palm{side}", (0,.018,0), (.105*big,.083,.091*big), BLACK, n,m)
        claw("Palm", [(.045,0,0,.092,.088),(.13,-.018,0,.192,.139),(.26,-.027,0,.215,.157),
                      (.35,-.043,0,.182,.136),(.42,-.122,0,.096,.088),(.52,-.127,0,.070,.067),
                      (.57,-.092,0,.049,.047),(.62,-.032,0,.004,.007)])
        claw("Finger", [(0,0,0,.080,.084),(.075,.044,0,.103,.087),(.17,.045,0,.078,.070),
                        (.25,.012,0,.059,.052),(.32,-.057,0,.034,.030),(.365,-.117,0,.003,.006)], STONE)
        for k in range(3 if n >= 8 else 2):
            for joint, x, y, radius in [("Palm", -.070, .445, .032), ("Finger", -.033, .095, .035)]:
                claw(joint, [(y+k*.039,x,0,radius,.045),
                              (y+k*.039+.026,x-.020 if joint=="Finger" else x+.023,0,.012,.025)], CRACK, False)
        if n >= 8:
            for k in range(7 if n >= 12 else 3):
                x, y = rng.uniform(-.13,.09)*big, rng.uniform(.13,.33)
                r = rng.uniform(.022,.042)*big
                z = .12*big
                for width, depth, tint in [(1,1,STONE),(.58,.57,BLACK)]:
                    orb(f"Palm{side}", (side*x,y,z), (r*width,r*width,r*depth), tint, 6, 3, .16)
                    z += r*.83
    for i in range(8):
        plate(f"Upper{i}", [(.025,0,0,.086,.088),(.12,.007,0,.151,.122),
                            (.27,0,0,.129,.111),(.38,0,0,.074,.071)], STONE, edges)
        plate(f"Shin{i}", [(.03,0,0,.085,.077),(.14,.014,0,.115,.103),
                           (.31,.025,0,.083,.076),(.48,.012,0,.051,.05)], PALE, edges)
        orb(f"Joint{i}", (0,.008,0), (.099,.090,.095), BLACK, max(5,n//2), max(3,m//2))
        plate(f"Toe{i}", [(0,0,0,.066,.059),(.09,.013,0,.072,.065),
                           (.19,.016,0,.048,.049),(.28,.028,0,.004,.006)], CRACK, edges, False)
        orb(f"ToeJoint{i}", (0,0,0), (.070,.071,.071), BLACK, max(5,n//2), max(3,m//2))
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
