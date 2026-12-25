"""Build the hound in metres, facing +X, with Z up in Blender."""
import math
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from relief import SIDE, FRONT, stroke

OUT = Path.cwd()
V = Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 240


def material(name, rgb, roughness=.78):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = m.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    return m


coat = material("Parchment coat", (.58, .47, .37))
leather = material("Oxide leather", (.29, .047, .026))
brass = material("Antique brass", (.57, .32, .089), .34)
nose = material("Wet nose", (.024, .014, .009), .22)
lid = material("Lid rim", (.068, .045, .032))
iris = material("Amber iris", (.115, .061, .025), .19)
pupil = material("Pupil", (.009, .004, .003), .12)
glint = material("Catchlight", (.93, .84, .64), .22)
mouth = material("Gum and lip", (.051, .025, .017))
ear = material("Ear fold", (.245, .130, .076))
tooth = material("Ivory", (.75, .66, .49))

spec = {}
parts = []


def bones(names, points, parent=None):
    for name, a, b in zip(names, points, points[1:]):
        spec[name] = V(a), V(b), parent
        parent = name
    return names


spine = bones(
    ["Pelvis", "Lumbar.1", "Lumbar.2", "Back.1", "Back.2", "Thorax", "Withers"],
    [(-.216, 0, .531), (-.154, 0, .570), (-.068, 0, .581), (.008, 0, .582),
     (.079, 0, .588), (.150, 0, .593), (.216, 0, .603), (.278, 0, .607)],
)
neck = bones(
    ["Neck.1", "Neck.2", "Neck.3", "Atlas", "Skull"],
    [(.260, 0, .590), (.289, 0, .665), (.318, 0, .735),
     (.341, 0, .798), (.382, 0, .825), (.466, 0, .817)], "Withers",
)
bones(["Jaw"], [(.381, 0, .807), (.531, 0, .785)], "Skull")
tail_path = [
    (-.241, 0, .531), (-.280, 0, .480), (-.312, 0, .408),
    (-.336, .003, .332), (-.367, .007, .265), (-.407, .012, .217),
    (-.456, .014, .200), (-.484, .012, .214), (-.491, .010, .243),
]
tail = bones([f"Tail.{i+1}" for i in range(8)], tail_path, "Pelvis")

legs = {}
STANCE_OFFSET = {"Fore": .041, "Hind": .106}

for side, sign in (("L", 1), ("R", -1)):
    # Offset the paws in depth only. The shoulder blade slopes forward into the humerus.
    for kind, stations, parent in (
        ("Fore", [( .219,.080,.635), (.323,.090,.530), (.250,.083,.373),
                  (.237,.074,.111), (.259,.073,.043), (.304,.074,.014)], "Withers"),
        ("Hind", [(-.181,.062,.598), (-.222,.075,.529), (-.189,.083,.378),
                  (-.365,.074,.170), (-.380,.072,.049), (-.338,.074,.014)], "Pelvis"),
    ):
        points = [(x + (STANCE_OFFSET[kind]*max(0,min(1,(.53-z)/.31)) if side=="R" else 0), sign*(y + (.013 if kind == "Hind" else -.007)), z)
                  for i, (x,y,z) in enumerate(stations)]
        prefixes = ("Scapula", "Humerus", "Radius", "Metacarpus", "Digits") if kind == "Fore" else (
            "Hip", "Femur", "Tibia", "Metatarsus", "Toes")
        legs[kind, side] = bones([f"{n}.{side}" for n in prefixes], points, parent)
    bones([f"EarRoot.{side}", f"EarFold.{side}"],
          [(.364, sign*.057, .865), (.332, sign*.091, .861), (.300, sign*.117, .815)], "Skull")
    bones([f"Eyelid.{side}"], [(.440, sign*.052, .834), (.461, sign*.052, .832)], "Skull")


def interpolate(rows, subdivisions):
    rows = [np.array(q) for q in rows]
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        p, n = rows[max(0, i-1)], rows[min(i+2, len(rows)-1)]
        for j in range(subdivisions):
            t = j/subdivisions
            yield .5*((2*a) + (b-p)*t + (2*p-5*a+4*b-n)*t*t + (3*a-p-3*b+n)*t*t*t)
    yield rows[-1]


def mesh(name, points, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth = True
    return ob


def loft(name, rows, mat=coat, sides=32, subdivisions=4, skin=True, squareness=1):
    """Cross-sections follow the bone or muscle axis. Width is transverse to the sagittal plane."""
    rings = list(interpolate(rows, subdivisions))
    points, faces = [], []
    for i, (x,y,z,w,h) in enumerate(rings):
        delta = V(rings[min(i+1,len(rings)-1)][:3] - rings[max(0,i-1)][:3])
        tangent = delta.normalized()
        across = (V((0,1,0)) - tangent*tangent.y).normalized()
        rise = tangent.cross(across)
        for j in range(sides):
            a = math.tau*j/sides
            c, s = math.cos(a), math.sin(a)
            points.append(V((x,y,z)) + across * (math.copysign(abs(c)**squareness,c)*max(w,.0004))
                          + rise * (math.copysign(abs(s)**squareness,s)*max(h,.0004)))
    for i in range(len(rings)-1):
        for j in range(sides):
            a, b = i*sides+j, i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces += [tuple(reversed(range(sides))), tuple(range(len(points)-sides,len(points)))]
    ob = mesh(name, points, faces, mat)
    if skin:
        parts.append(ob)
    return ob


# Sternum passes below the shoulder blade. The back line and underline are separate
# landmarks here: the caudal ribs taper into a short, high abdominal wall.
loft("Rib cage and abdomen", [
    (-.270,0,.514,.009,.016), (-.234,0,.526,.058,.062), (-.181,0,.553,.083,.068),
    (-.120,0,.577,.070,.063), (-.057,0,.581,.066,.066), (.009,0,.550,.074,.098),
    (.078,0,.536,.090,.115), (.159,0,.529,.089,.130), (.225,0,.543,.087,.119),
    (.283,0,.540,.073,.106), (.327,0,.534,.035,.053), (.348,0,.544,.006,.015),
])
loft("Neck and throat", [
    (.203,0,.531,.063,.071), (.255,0,.580,.088,.100), (.284,0,.630,.080,.078),
    (.310,0,.703,.055,.056), (.323,0,.760,.048,.052), (.345,0,.806,.051,.060),
    (.365,0,.838,.044,.043),
])
loft("Cranium, stop and muzzle", [
    (.303,0,.842,.012,.018), (.335,0,.840,.044,.045), (.380,0,.837,.053,.044),
    (.417,0,.833,.047,.041), (.451,0,.817,.038,.030), (.480,0,.803,.034,.021),
    (.518,0,.799,.025,.018), (.547,0,.799,.021,.016), (.557,0,.804,.017,.011),
], squareness=.83)
for sign in (-1,1):
    loft("Masseter", [(.338,sign*.022,.829,.023,.023), (.385,sign*.039,.809,.027,.028),
                      (.425,sign*.033,.807,.022,.020), (.467,sign*.022,.801,.014,.012)])
    loft("Supraorbital ridge", [(.394,sign*.039,.851,.009,.007), (.419,sign*.045,.852,.011,.008),
                               (.442,sign*.040,.845,.011,.007), (.461,sign*.032,.832,.006,.006)])

loft("Tail", [(*p,w,h) for p,w,h in zip(tail_path,
     [.032,.025,.019,.014,.011,.009,.007,.0045,.0013],
     [.030,.022,.016,.012,.009,.007,.006,.004,.0013])], sides=20)

for (kind, side), chain in legs.items():
    s = 1 if side == "L" else -1
    sign = lambda x,y,z: (x,s*(y+(.013 if kind=="Hind" else -.007)),z)
    if kind == "Fore":
        rows = [
            (*sign(.216,.060,.636),.029,.035), (*sign(.253,.073,.588),.051,.063),
            (*sign(.283,.082,.531),.052,.066), (*sign(.267,.092,.463),.042,.050),
            (*sign(.249,.083,.381),.026,.035), (*sign(.244,.079,.343),.024,.029),
            (*sign(.243,.074,.261),.018,.020), (*sign(.236,.073,.168),.013,.015),
            (*sign(.237,.073,.111),.017,.020), (*sign(.252,.074,.065),.013,.015),
            (*sign(.266,.074,.028),.025,.024)]
    else:
        rows = [
            (*sign(-.192,.049,.598),.027,.026), (*sign(-.222,.062,.551),.045,.056),
            (*sign(-.220,.071,.499),.041,.060), (*sign(-.205,.080,.436),.042,.049),
            (*sign(-.189,.083,.382),.028,.031), (*sign(-.225,.080,.318),.026,.041),
            (*sign(-.288,.077,.249),.019,.029), (*sign(-.342,.075,.194),.013,.018),
            (*sign(-.367,.073,.174),.015,.017), (*sign(-.369,.072,.149),.011,.012),
            (*sign(-.375,.072,.087),.010,.011), (*sign(-.380,.072,.049),.013,.013),
            (*sign(-.371,.074,.027),.018,.017)]
    if side == "R":
        rows = [(x+STANCE_OFFSET[kind]*max(0,min(1,(.53-z)/.31)),y,z,w,h) for x,y,z,w,h in rows]
    loft(kind+"."+side, rows, sides=28)
    toe = spec[chain[-1]][1]
    loft("Pastern and pad", [(toe.x-.067,toe.y,.027,.012,.014), (toe.x-.046,toe.y,.026,.019,.021),
                             (toe.x-.025,toe.y,.022,.021,.015),
                             (toe.x-.015,toe.y,.015,.016,.011)], squareness=.76)
    for j in range(4):
        y = toe.y + (j-1.5)*.0125
        x = toe.x + (.005 if j in (1,2) else -.006)
        loft("Arched toe", [(x-.033,y,.020,.0067,.009), (x-.021,y,.023,.007,.011),
                           (x-.007,y,.019,.006,.012), (x+.006,y,.011,.005,.007)],
             sides=14, subdivisions=4)


def select(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


for ob in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = "Coat"
body.data.remesh_voxel_size = .00165
bpy.ops.object.voxel_remesh()
smooth = body.modifiers.new("Merge anatomical volumes", "SMOOTH")
smooth.factor = .57
smooth.iterations = 5
bpy.ops.object.modifier_apply(modifier=smooth.name)
for p in body.data.polygons:
    p.use_smooth = True

# The dense unified mesh receives signed relief from two drawn anatomical views.
# Projection weights taper each drawing off around the side of the form.
body.data.update()
xyz = np.array([tuple(v.co) for v in body.data.vertices])
normals = np.array([tuple(v.normal) for v in body.data.vertices])
x,y,z = xyz.T
side_relief = sum(stroke(x,z,mark,np.exp) for mark in SIDE)
front_relief = sum(stroke(abs(y),z,mark,np.exp) for mark in FRONT)
depth = side_relief * abs(normals[:,1])**1.5
depth += front_relief * np.maximum(0,normals[:,0])**2 * np.clip((x-.19)/.12,0,1)
body.data.vertices.foreach_set("co",(xyz+normals*depth[:,None]).astype(np.float32).ravel())
body.data.update()


deps = bpy.context.evaluated_depsgraph_get()
surface = BVHTree.FromObject(body, deps)

# Every contact feature is modeled separately and attached to the corresponding bone.
details = []


def detail(ob, owner):
    details.append((ob, owner))
    return ob


def solid(name, xyz, scale, mat, owner, segments=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=12, location=xyz)
    ob = bpy.context.object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    ob.data.materials.append(mat)
    for f in ob.data.polygons:
        f.use_smooth = True
    return detail(ob, owner)


def line(name, points, radius, mat, owner):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 8
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    s = curve.splines.new("BEZIER")
    s.bezier_points.add(len(points)-1)
    for q, p in zip(s.bezier_points, points):
        q.co = p
        q.handle_left_type = q.handle_right_type = "AUTO"
    ob = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    select(ob)
    bpy.ops.object.convert(target="MESH")
    return detail(bpy.context.object, owner)


jaw = loft("Lower jaw", [
    (.370,0,.797,.023,.016), (.405,0,.792,.040,.017),
    (.453,0,.790,.033,.013), (.506,0,.790,.027,.010), (.550,0,.795,.018,.008),
], skin=False, squareness=.77)
detail(jaw, "Jaw")
detail(loft("Nasal leather", [
    (.531,0,.805,.019,.012), (.549,0,.801,.022,.016),
    (.563,0,.800,.020,.014), (.572,0,.800,.010,.009)], nose, skin=False, squareness=.69), "Skull")
for side, s in (("L",1),("R",-1)):
    solid("Nostril", (.564,s*.016,.805), (.007,.003,.004), pupil, "Skull")
    # A lens-shaped eyeball follows the tilt of the brow and wraps toward the muzzle.
    eye_center = V((.434,s*.046,.839))
    eye_axis = V((.91,-s*.41,-.25)).normalized()
    eye_normal = V((.41,s*.91,0)).normalized()
    eye_up = V((.24,-s*.10,.96)).normalized()

    def on_face(point, offset):
        hit,*_ = surface.ray_cast(point+eye_normal*.06,-eye_normal,.095)
        return (hit if hit is not None else point)+eye_normal*offset

    rim = [on_face(eye_center+eye_axis*(.018*math.cos(t))
                   +eye_up*(.008*math.sin(t)*abs(math.sin(t))**.6),.001)
           for t in np.linspace(0,math.tau,32,endpoint=False)]
    lens = on_face(eye_center,.0054)
    vertices = [lens,*rim]
    faces = [(0,i+1,(i+1)%len(rim)+1) for i in range(len(rim))]
    detail(mesh("Dark almond eye", vertices, faces if s<0 else [f[::-1] for f in faces], lid), "Skull")
    gaze = on_face(eye_center+eye_axis*.003,.0048)
    solid("Iris", gaze, (.0054,.0024,.0049), iris, "Skull")
    solid("Pupil", gaze+eye_normal*.002, (.0033,.0013,.0042), pupil, "Skull")
    solid("Eye glint", gaze+eye_normal*.003+eye_up*.002, (.001,.0008,.0011), glint, "Skull", 12)
    line("Upper eyelid", [tuple(rim[i]+eye_normal*.001) for i in (0,4,8,12,16)],
         .0025, lid, f"Eyelid.{side}")
    line("Lower eyelid", [tuple(rim[i]+eye_normal*.001) for i in (16,20,24,28,0)],
         .0016, lid, "Skull")
    detail(loft("Lip fold", [
        (.432,s*.041,.792,.001,.0008), (.450,s*.036,.789,.0028,.0027),
        (.477,s*.032,.788,.0028,.0022), (.514,s*.026,.790,.0023,.0018),
        (.549,s*.019,.794,.0017,.0014)], mouth, sides=12, skin=False), "Jaw")
    solid("Canine", (.477,s*.025,.789), (.003,.0024,.007), tooth, "Skull", 12)
    for i in range(7):
        x = .478 + (i//2)*.014
        z = .803 + (i%2)*.009 - (i//2)*.0034
        y = s*(.035-(i//2)*.0025-abs(z-.805)*.32)
        solid("Whisker follicle",(x,y,z),(.002,.0008,.0011),lid,"Skull",8)
    ear_root = f"EarRoot.{side}"
    ear_tip = f"EarFold.{side}"
    detail(loft("Rose ear", [
        (.379,s*.038,.863,.018,.013), (.354,s*.061,.883,.030,.008),
        (.328,s*.075,.876,.028,.009), (.309,s*.098,.857,.028,.006),
        (.300,s*.106,.834,.016,.004), (.295,s*.102,.816,.002,.002),
    ], skin=False, sides=24), (ear_root, ear_tip))
    detail(loft("Ear concha", [
        (.359,s*.063,.872,.012,.005), (.342,s*.081,.872,.014,.004),
        (.324,s*.099,.865,.012,.0035), (.307,s*.105,.849,.002,.001),
    ], ear, skin=False, sides=16), (ear_root, ear_tip))
    line("Folded pinna", [(.374,s*.065,.875),(.351,s*.091,.883),(.329,s*.106,.872)],
         .004, coat, (ear_root, ear_tip))

collar = []
axis = V((.43,0,.90)).normalized()
middle = V((.304,0,.676))
for i in range(64):
    a = math.tau*i/64
    radial = V((math.sin(a)*.90,math.cos(a),-math.sin(a)*.43)).normalized()
    for r,z in ((-.0008,-.009),(.0036,-.009),(.0036,.009),(-.0008,.009)):
        center = middle+axis*z
        p, normal, *_ = surface.ray_cast(center+radial*.18,-radial,.18)
        collar.append((p if p is not None else center+radial*.068)+radial*r)
faces = [(i*4+j, ((i+1)%64)*4+j, ((i+1)%64)*4+(j+1)%4, i*4+(j+1)%4)
         for i in range(64) for j in range(4)]
detail(mesh("Rolled red collar", collar, faces, leather), "Neck.2")
line("Brass hanger", [(.362,.002,.646),(.376,.002,.638),(.374,.002,.626)], .0028, brass, "Neck.2")
solid("Brass seal", (.380,0,.611), (.007,.019,.019), brass, "Neck.2", 28)
for i in range(5):
    t = math.tau*i/5
    solid("Stamped recess", (.386,math.cos(t)*.010,.611 + math.sin(t)*.010),
          (.0016,.002,.002), nose, "Neck.2", 12)

for (kind,side), chain in legs.items():
    toe = spec[chain[-1]][1]
    for j in range(4):
        y = toe.y + (j-1.5)*.0125
        x = toe.x + (.005 if j in (1,2) else -.006)
        detail(loft("Claw", [(x+.002,y,.013,.0032,.003), (x+.009,y,.011,.0026,.0026),
                            (x+.013,y,.007,.001,.001)], lid, sides=8, skin=False),chain[-1])
    if kind == "Fore":
        wrist = spec[chain[-2]][0]
        s = 1 if side == "L" else -1
        x,y,z = wrist.x+.006,wrist.y-s*.015,wrist.z-.030
        detail(loft("Dewclaw", [(x-.004,y,z+.009,.004,.004),
                               (x,y-s*.003,z,.004,.004),
                               (x+.004,y-s*.003,z-.006,.002,.002)],
                    coat,sides=10,skin=False), chain[-2])
        detail(loft("Dewclaw nail", [(x+.002,y-s*.003,z-.003,.002,.002),
                                    (x+.007,y-s*.003,z-.007,.0007,.0007)],
                    lid,sides=8,skin=False), chain[-2])


def coat_uv(ob):
    uv = ob.data.uv_layers.new(name="Coat projection")
    for loop in ob.data.loops:
        x,y,z = ob.data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((x+.52)/1.14, z/.92)


img = bpy.data.images.load(str(OUT/"coat.jpg"))
node = coat.node_tree.nodes.new("ShaderNodeTexImage")
node.image = img
coat.node_tree.links.new(node.outputs["Color"], coat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])


def fringe(name, rows, owner):
    points, faces = [], []
    for x,y,z,dx,dy,dz in rows:
        i = len(points)
        points.extend([(x,y-.0016,z), (x,y+.0016,z),
                       (x+dx,y+dy+.0004,z+dz*.85), (x+dx*1.18,y+dy,z+dz)])
        faces.append((i,i+1,i+2,i+3))
    detail(mesh(name, points, faces, coat), owner)


for s, side in ((1,"L"),(-1,"R")):
    fringe("Ear fringe", [(.311-i*.002,s*(.103+i*.0004),.838-i*.003,-.0015,s*.0007,-.003)
                          for i in range(5)], f"EarFold.{side}")

arm = bpy.data.armatures.new("Canine anatomy")
rig = bpy.data.objects.new("Hound rig", arm)
scene.collection.objects.link(rig)
select(rig)
bpy.ops.object.mode_set(mode="EDIT")
for name, (a,b,parent) in spec.items():
    bone = arm.edit_bones.new(name)
    bone.head, bone.tail = a,b
    if parent:
        bone.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
rest = {b.name:b.matrix_local.copy() for b in arm.bones}


def segment_distances(points, names):
    distances = []
    for name in names:
        a,b,_ = spec[name]
        a,b = np.array(a),np.array(b)
        d = b-a
        t = np.clip((points-a)@d/(d@d), .06, .94)
        distances.append(np.linalg.norm(points-a-t[:,None]*d,axis=1))
    return np.array(distances).T


def bind(ob, owner=None):
    ob.parent = rig
    mod = ob.modifiers.new("Canine skin", "ARMATURE")
    mod.object = rig
    if isinstance(owner,str):
        ob.vertex_groups.new(name=owner).add(list(range(len(ob.data.vertices))),1,"REPLACE")
        return
    names = list(owner or [*spine,*neck,*tail,*(n for c in legs.values() for n in c)])
    points = np.array([tuple(v.co) for v in ob.data.vertices])
    distances = segment_distances(points,names)
    if owner is None:
        x,y,z = points.T
        for j,name in enumerate(names):
            if any(name in c for c in legs.values()):
                distances[:,j] += np.maximum(0,.070-abs(y))*2.4
                wrong_side = np.maximum(0,-y if name.endswith(".L") else y)
                distances[:,j] += wrong_side*4
                hind = any(name in legs["Hind",side] for side in ("L","R"))
                distances[:,j] += (np.maximum(0,x+.085) if hind else np.maximum(0,.095-x))*1.6
                if name.startswith(("Radius","Metacarpus","Digits","Tibia","Metatarsus","Toes")):
                    distances[:,j] += np.maximum(0,z-.39)*1.5
                if name.startswith(("Humerus","Femur")):
                    # The skin above each muscle belly follows the scapula or pelvis.
                    distances[:,j] += np.maximum(0,z-.482)*1.05
            elif name in spine:
                distances[:,j] += np.maximum(0,.415-z)*1.8
            elif name in tail:
                distances[:,j] += np.maximum(0,x+.252)*2 + abs(y)*1.15
            elif name == "Skull":
                distances[:,j] *= .74
    minimum = distances.min(axis=1,keepdims=True)
    spread = np.full((len(points),1),.027 if owner else .038)
    if owner is None:
        spread[:,0] = np.where(z<.12,.013,np.where(z>.73,.023,.042))
        girdles = (z>.40) & (z<.63) & (abs(y)>.052) & ((x>.126) | (x<-.128))
        spread[girdles,0] = .055
    all_weights = np.exp(-((distances-minimum)/spread)**1.6)
    all_weights /= all_weights.sum(axis=1,keepdims=True)
    if owner is None:
        edges = np.array([tuple(e.vertices) for e in ob.data.edges])
        src,dst = np.concatenate((edges[:,0],edges[:,1])),np.concatenate((edges[:,1],edges[:,0]))
        counts = np.maximum(1,np.bincount(src,minlength=len(points)))[:,None]
        for _ in range(6):
            sums = np.zeros_like(all_weights)
            np.add.at(sums,src,all_weights[dst])
            all_weights = all_weights*.54+.46*sums/counts
        for chain in legs.values():
            foot = spec[chain[-1]][1]
            rigid = (z<.027) & (np.linalg.norm(points-np.array(foot),axis=1)<.065)
            all_weights[rigid] = 0
            all_weights[rigid,names.index(chain[-1])] = 1
    nearest = np.argsort(-all_weights,axis=1)[:,:min(4,len(names))]
    weights = np.take_along_axis(all_weights,nearest,axis=1)
    weights /= weights.sum(axis=1,keepdims=True)
    groups = [ob.vertex_groups.new(name=n) for n in names]
    for i,(indices,values) in enumerate(zip(nearest,weights)):
        for j,value in zip(indices,values):
            if value > .0002:
                groups[j].add([i],float(value),"REPLACE")


def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def decimate(ob, target):
    if tris(ob) > target:
        select(ob)
        mod = ob.modifiers.new("Game triangle budget", "DECIMATE")
        mod.ratio = target / tris(ob)
        bpy.ops.object.modifier_apply(modifier=mod.name)


def duplicate(ob):
    new = ob.copy()
    new.data = ob.data.copy()
    scene.collection.objects.link(new)
    return new


lods = [[], [], []]
for index, maximum in enumerate((25000,8000,1500)):
    selected = details if index == 0 else [(ob, owner) for ob,owner in details
               if index == 1 and ob.name.split(".")[0] not in ("Tail fringe","Ear fringe","Stamped recess","Canine")
               or index == 2 and ob.name.split(".")[0] in ("Rose ear","Lower jaw","Eye","Nasal leather","Rolled red collar","Brass seal")]
    running = 0
    for ob, owner in selected:
        dest = duplicate(ob)
        ratio = (.38,.20,.043)[index]
        decimate(dest, max(12,int(tris(dest)*ratio)))
        if coat in dest.data.materials[:]:
            coat_uv(dest)
        bind(dest,owner)
        lods[index].append(dest)
        running += tris(dest)
    dest = duplicate(body)
    decimate(dest,maximum-running)
    for face in dest.data.polygons:
        face.use_smooth = True
    coat_uv(dest)
    bind(dest)
    lods[index].insert(0,dest)
    print(f"LOD{index}: {sum(tris(o) for o in lods[index])} tris", flush=True)
for ob,_ in details:
    bpy.data.objects.remove(ob,do_unlink=True)
bpy.data.objects.remove(body,do_unlink=True)
# One skinned mesh per LOD, with surface groups for the different finishes.
for index, objects in enumerate(lods):
    select(objects[0])
    for ob in objects[1:]:
        ob.select_set(True)
    bpy.ops.object.join()
    objects[0].name = f"Hound_LOD{index}"
    objects[0].data.validate(clean_customdata=False)
    lods[index] = objects[0]


def turn(a):
    return Matrix.Rotation(a,4,"Y")


def aim(name,a,b):
    start,end,_ = spec[name]
    rotation = (end-start).rotation_difference(b-a).to_matrix().to_4x4()
    m = rotation @ rest[name]
    m.translation = a
    return m


def two_link(hip, target, a, b, forward):
    """Sagittal two-bone solve. Return the reachable endpoint and its knee."""
    d = (target-hip).normalized()
    r = min(max((target-hip).length,abs(a-b)+.0001),a+b-.0001)
    along = (a*a-b*b+r*r)/(2*r)
    orthogonal = V((-d.z,0,d.x)).normalized() * forward
    return hip+d*r, hip+d*along+orthogonal*math.sqrt(max(0,a*a-along*along))


GAITS = {
    "Walk": (1.2,148/240,.62, (.25,.75,0,.5)),
    "Trot": (3,116/240,.43, (0,.5,.5,0)),
    "Gallop": (11,105/240,.105, (.46,.56,.115,.025)),
}


# Samples run from toe-off to the next touchdown. X is relative to the
# midpoint of stance; pitch tips the distal chain in the sagittal plane.
GALLOP_SWING = {
    "Fore": ((-.253,0,-.12),(-.349,.110,.45),(-.156,.255,.94),
             (.072,.302,.76),(.320,.265,.14),(.390,.161,-.39),(.253,0,-.38)),
    "Hind": ((-.253,0,.64),(-.487,.134,.62),(-.286,.187,-.27),
             (.019,.208,-.90),(.185,.210,-1.06),(.279,.118,-.79),(.253,0,-.61)),
}


def swing_sample(rows,u):
    span = u*(len(rows)-1)
    i = min(len(rows)-2,int(span))
    t = span-i
    a,b = np.array(rows[i]),np.array(rows[i+1])
    p,n = np.array(rows[max(0,i-1)]),np.array(rows[min(i+2,len(rows)-1)])
    return .5*((2*a)+(b-p)*t+(2*p-5*a+4*b-n)*t*t+(3*a-p-3*b+n)*t*t*t)


def gait_target(name, phase, delay, toe, kind):
    speed, seconds, duty, _ = GAITS[name]
    u = (phase-delay)%1
    stride = speed*seconds
    swing = max(0,(u-duty)/(1-duty))
    pitch = 0
    if u < duty:
        travel,lift = stride*(duty/2-u),0
        if name == "Gallop":
            pitch = (-.38+.26*u/duty) if kind=="Fore" else (-.61+1.25*u/duty)
    elif name == "Gallop":
        travel,lift,pitch = swing_sample(GALLOP_SWING[kind],swing)
        # Keep the interpolant exactly on the support segment at the seam.
        travel += (stride*duty/2-.253)*(2*swing-1)
    else:
        eased = swing*swing*(3-2*swing)
        travel = stride*duty*(eased-.5)
        lift = math.sin(math.pi*swing)**1.5 * (.047 if name=="Walk" else .122)
        pitch = math.sin(math.pi*swing)*(.36 if kind=="Fore" else -.54)
    bias = (.272 if kind=="Hind" else -.057) if name=="Gallop" else 0
    return toe+V((travel+bias,0,lift)),u,pitch


def ramp(t):
    t = max(0,min(1,t))
    return t*t*(3-2*t)


stationary = {"Stand":3.6,"Sit":3,"Sniff":2.8,"Look up":2.8}
slip = {g:0.0 for g in GAITS}
tail_contact = set()


def keep_tail_above_floor(matrix, length, clearance):
    head = matrix.translation
    direction = matrix.to_3x3() @ V((0,length,0))
    if head.z+direction.z >= clearance:
        return matrix,False
    # Redirect the tip in the floor plane while retaining the joint's length and roll.
    rise = max(-length,min(length,clearance-head.z))
    horizontal = V((direction.x,direction.y,0)).normalized()
    aim_floor = horizontal*math.sqrt(length*length-rise*rise)+V((0,0,rise))
    rotation = direction.rotation_difference(aim_floor).to_matrix().to_4x4()
    return Matrix.Translation(head) @ rotation @ Matrix.Translation(-head) @ matrix,True


def pose(name, f):
    phase = f*math.tau
    bob, pitch, neck_pitch, jaw_pitch = 0,0,0,.01
    hunch,coil = 0,0
    if name == "Walk":
        bob,pitch = -.023+.007*math.cos(2*phase), .022*math.sin(phase)
        neck_pitch = .07+.065*math.sin(2*phase-.9)
    if name == "Trot":
        bob,pitch,neck_pitch = -.041-.018*math.cos(2*phase), .045*math.sin(phase), .10
    if name == "Gallop":
        coil = (.5+.5*math.cos(phase+.62))**1.8
        flight = math.sin(phase*2-2.55)
        bob,pitch = -.024+.042*flight, .16*math.sin(phase-1.5)
        neck_pitch,jaw_pitch = .80+.19*math.sin(phase-.38),.12
    if name == "Sit":
        hunch = ramp((f-.07)/.26)*ramp((.95-f)/.27)
        pitch,neck_pitch = -.21*hunch,.26*hunch
    if name == "Sniff":
        neck_pitch = .88+.09*math.sin(phase)
    if name == "Look up":
        neck_pitch,jaw_pitch = -.48+.06*math.sin(phase), .09
    breath = .007*math.sin(phase*(2 if name == "Gallop" else 1))
    result = {}
    def spine_point(p):
        u = max(0,min(1,(p.x+.205)/.483))
        pivot = V((.12,0,.57))
        rotated = pivot + turn(pitch).to_3x3() @ (p-pivot)
        sag = -.249*hunch*(1-u)**1.36
        flex = .086*coil*math.sin(math.pi*u)-.033*coil*(1-u)**2
        shortening = (.065*hunch+.146*coil)*(1-u)**2
        return rotated + V((shortening,0,bob+sag+flex+breath*u))

    if name == "Gallop":
        # Anchor the withers and curl caudally, rotating each segment at its
        # original length. The arc brings the pelvis under the lumbar spine.
        endpoint = spine_point(spec[spine[-1]][1])
        bend = (-1.28,-1.10,-.60,.32,.69,.58,.07)
        for name_bone, angle in reversed(list(zip(spine,bend))):
            a,b,_ = spec[name_bone]
            direction = turn(pitch+angle*(coil-.14)).to_3x3() @ (b-a)
            result[name_bone] = aim(name_bone,endpoint-direction,endpoint)
            endpoint -= direction
    else:
        for name_bone in spine:
            a,b,_ = spec[name_bone]
            result[name_bone] = aim(name_bone,spine_point(a),spine_point(b))
    for name_bone in [*neck,"Jaw",*tail,*(n for n in spec if n.startswith(("Ear","Eyelid")))]:
        a,b,parent = spec[name_bone]
        m = result[parent] @ rest[parent].inverted() @ rest[name_bone]
        local = Matrix.Identity(4)
        if name_bone in neck:
            roll = neck_pitch*.20+.014*math.sin(phase)
            if name == "Gallop" and name_bone == "Skull":
                roll = -.59*neck_pitch+.012*math.sin(phase)
            m = (Matrix.Translation(m.translation) @ turn(roll)
                 @ Matrix.Translation(-m.translation) @ m)
            local = Matrix.Rotation(.032*math.sin(phase+.4),4,"Y")
        if name_bone == "Jaw":
            m = Matrix.Translation(m.translation) @ turn(jaw_pitch) @ Matrix.Translation(-m.translation) @ m
        if name_bone in tail:
            i = tail.index(name_bone)
            raise_tail = .47*hunch if i<3 else 0
            if name == "Gallop" and i<4:
                raise_tail = .26+.17*coil if i==0 else .26
            m = Matrix.Translation(m.translation) @ turn(raise_tail) @ Matrix.Translation(-m.translation) @ m
            local = Matrix.Rotation(.086*math.sin(phase-i*.47),4,"X")
        if name_bone.startswith("Ear"):
            local = Matrix.Rotation(.15*math.sin(phase+(0 if name_bone.endswith("L") else .9)),4,"Y")
        if name_bone.startswith("Eyelid"):
            blink = ramp(1-abs(f-.66)*37) if name in stationary else 0
            m.translation.z -= blink*.008
        m = m @ local
        if name_bone in tail:
            clearance = .036-.026*i/(len(tail)-1)
            m,clamped = keep_tail_above_floor(m,(b-a).length,clearance)
            if clamped:
                tail_contact.add(name)
        result[name_bone] = m
    foot_order = (("Fore","L"),("Fore","R"),("Hind","L"),("Hind","R"))
    for index, (kind,side) in enumerate(foot_order):
        chain = legs[kind,side]
        attach, hip, knee, ankle, wrist = [spec[n][0] for n in chain]
        toe = spec[chain[-1]][1]
        parent = spec[chain[0]][2]
        transform = result[parent] @ rest[parent].inverted()
        attach, hip = transform @ attach, transform @ hip
        desired, cycle, fold = toe.copy(),1,0
        if name in GAITS:
            center = toe.copy()
            if side=="R":
                center.x -= STANCE_OFFSET[kind]
            desired,cycle,fold = gait_target(name,f,GAITS[name][3][index],center,kind)
            if name=="Gallop" and kind=="Hind":
                # Hind paws pass outside the forelimbs and keep that track during contact.
                desired.y += math.copysign(.024,desired.y)
        elif hunch and kind == "Hind":
            desired.x += .128*hunch
            desired.y *= 1+.28*hunch
            fold = -.82*hunch
        lower = ankle-wrist
        lower = turn(fold).to_3x3() @ lower
        # Angle the toes in flight. During support, the tip stays on its contact.
        foot_roll = (.66 if kind=="Fore" else -.43)*fold if name in GAITS else 0
        foot = turn(foot_roll).to_3x3() @ (wrist-toe)
        wrist_pos = desired+foot
        target = wrist_pos+lower
        if name in GAITS and kind == "Fore":
            protraction = max(-.70,min(.70,(desired.x-center.x)*3.2))
            hip = attach+(turn(-protraction).to_3x3() @ (hip-attach))
        a = (spec[chain[1]][1]-spec[chain[1]][0]).length
        b = (spec[chain[2]][1]-spec[chain[2]][0]).length
        if name in GAITS:
            # Increase distal flexion under load and move the proximal attachment slightly
            # toward the paw when the limb approaches full extension.
            offset = hip-wrist_pos
            extension = (target-hip).length-(a+b)*.985
            if extension > 0:
                bend = min(.78,extension*11)
                lean = max(-.94,min(.94,offset.x/.14))
                tilted = V((lean,0,math.sqrt(1-lean*lean)))*lower.length
                lower = lower.lerp(tilted,bend).normalized()*lower.length
                target = wrist_pos+lower
            reach = (target-hip).length
            if reach > (a+b)*.994:
                hip += (target-hip).normalized()*min(.097,reach-(a+b)*.994)
        ankle, knee = two_link(hip,target,a,b,-1 if kind=="Fore" else 1)
        correction = ankle-target
        if name in GAITS and cycle<GAITS[name][2]:
            slip[name] = max(slip[name],correction.length)
        wrist_pos += correction
        end = desired+correction
        for n,p,q in zip(chain,[attach,hip,knee,ankle,wrist_pos],[hip,knee,ankle,wrist_pos,end]):
            result[n] = aim(n,p,q)
    return result


names = list(spec)
actions = {}
for name, seconds in {**stationary,**{k:v[1] for k,v in GAITS.items()}}.items():
    action = bpy.data.actions.new(name)
    actions[name] = action
    rig.animation_data_create()
    rig.animation_data.action = action
    duration_frames = round(seconds*scene.render.fps)
    steps = duration_frames if name in GAITS else duration_frames//4
    old = {}
    for i in range(steps+1):
        matrices = pose(name,i/steps)
        frame = 1+i*duration_frames/steps
        for n in names:
            p = rig.pose.bones[n]
            parent = spec[n][2]
            local = rest[n].inverted() @ matrices[n]
            if parent:
                local = rest[n].inverted() @ rest[parent] @ matrices[parent].inverted() @ matrices[n]
            p.location, quat, p.scale = local.decompose()
            if n in old and quat.dot(old[n]) < 0:
                quat.negate()
            old[n] = quat
            p.rotation_quaternion = quat
            p.keyframe_insert("location",frame=frame,group=n)
            p.keyframe_insert("rotation_quaternion",frame=frame,group=n)
    for layer in action.layers:
        for strip in layer.strips:
            for slot in action.slots:
                curves = strip.channelbag(slot).fcurves
                for curve in curves:
                    for key in curve.keyframe_points:
                        key.interpolation = "LINEAR"
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name,1,action)
    track.mute = True
    rig.animation_data.action = None
print("Maximum stance reach error (metres):",slip,flush=True)
print("Tail floor correction:",sorted(tail_contact),flush=True)

for track in rig.animation_data.nla_tracks:
    track.mute = False
select(rig)
for o in lods:
    o.select_set(True)
rig["shoulder_height_m"] = .66
rig["walk_m_s"],rig["trot_m_s"],rig["gallop_m_s"] = 1.2,3.,11.
bpy.ops.export_scene.gltf(filepath=str(OUT/"hound.glb"), use_selection=True, export_format="GLB",
                          export_extras=True, export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True,
                          export_image_format="AUTO", export_optimize_animation_size=True)
for track in rig.animation_data.nla_tracks:
    track.mute = True
rig.animation_data.action = actions["Stand"]
for o in lods[1:]:
    o.hide_render = True
img.pack()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"hound.blend"))
