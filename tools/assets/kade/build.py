"""CPU Blender entry point. Builds three weighted mesh sets and the skin bake inputs."""
import gzip
import os
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

sys.path.insert(0, str(Path(__file__).resolve().parent))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")

from geometry import apply, assign, islands, part, retain
from hair import make_hair
from human import INPUT, TARGETS, build_human, snapshot
from rig import Bind, to_gltf
from wardrobe import fittings, garment_layers

OUT = Path(os.environ["KADE_OUT"])
OUT.mkdir(parents=True, exist_ok=True)

# Visemes are composed from MakeHuman's anatomical expression units.
SHAPES = {
    "BlinkLeft": {"eye-left-closure": 1.14},
    "BlinkRight": {"eye-right-closure": 1.14},
    "JawOpen": {"mouth-open": .78, "mouth-depression": .30, "neck-platysma": .15},
    "Viseme_AA": {"mouth-open": .65, "mouth-depression": .43, "mouth-retraction": .18},
    "Viseme_E": {"mouth-open": .29, "mouth-retraction": .61, "mouth-corner-puller": .25},
    "Viseme_I": {"mouth-open": .19, "mouth-retraction": .78},
    "Viseme_O": {"mouth-open": .32, "mouth-pursing": .71, "mouth-protusion": .26},
    "Viseme_U": {"mouth-open": .17, "mouth-pursing": .94, "mouth-protusion": .45},
    "Viseme_MBP": {"mouth-compression": .72, "mouth-elevation": .18},
    "Viseme_FV": {"mouth-open": .22, "mouth-upward-retraction": .55},
    "Viseme_L": {"mouth-open": .38, "mouth-part-later": .26, "mouth-retraction": .25},
    "Viseme_WQ": {"mouth-pursing": .79, "mouth-protusion": .54},
    "Viseme_CH": {"mouth-open": .25, "mouth-pursing": .43, "mouth-corner-puller": .22},
    "BrowUpLeft": {"eyebrows-left-up": .74},
    "BrowUpRight": {"eyebrows-right-up": .74},
    "BrowTense": {"eyebrows-left-down": .65, "eyebrows-right-down": .65},
    "BrowConcern": {"eyebrows-left-inner-up": .82, "eyebrows-right-inner-up": .82},
    "SquintLeft": {"eye-left-slit": .7},
    "SquintRight": {"eye-right-slit": .7},
    "Grimace": {"mouth-depression-retraction": .63, "nose-compression": .32},
    "Smile": {"mouth-corner-puller": .57, "mouth-retraction": .15},
    "NoseWrinkle": {"nose-left-elevation": .56, "nose-right-elevation": .62},
}


def morph_table(obj):
    basis = np.array([k.co[:] for k in obj.data.shape_keys.reference_key.data], dtype=np.float32)
    columns = []
    for shape, blend in SHAPES.items():
        target = np.zeros_like(basis)
        for unit, amount in blend.items():
            source = TARGETS / "expression/units/caucasian" / f"{unit}.target.gz"
            with gzip.open(source, "rt", encoding="utf-8") as file:
                for line in file:
                    if not line.strip() or line.startswith("#"):
                        continue
                    i, x, y, z = line.split()[:4]
                    target[int(i)] += np.array((float(x), -float(z), float(y))) * (.1 * amount)
        columns.append(target)
    return np.stack(columns)


def skin_parts(body, heads):
    for mod in body.modifiers:
        mod.show_viewport = False
    bpy.context.view_layer.update()
    m = snapshot(body)
    obj = part(body, m, "Face and neck")
    hands = part(body, m, "Hands")
    group = body.vertex_groups["body"].index
    body_vertex = {v.index for v in m.vertices if any(g.group == group for g in v.groups)}
    face_keep, hand_keep = set(), set()
    for p in m.polygons:
        if not set(p.vertices).issubset(body_vertex):
            continue
        c = p.center
        if c.z > 1.462 and abs(c.x) < .115:
            face_keep.add(p.index)
        side = "l" if c.x > 0 else "r"
        wrist = heads["hand_" + side]
        along = (wrist - heads["lowerarm_" + side]).normalized()
        if abs(c.x) > .40 and (c - wrist).dot(along) > -.061:
            hand_keep.add(p.index)
    # Keep the MakeHuman vertex indices long enough to attach the expression deltas.
    src = obj.data.attributes.new("sourceIndex", "INT", "POINT")
    src.data.foreach_set("value", range(len(obj.data.vertices)))
    retain(obj, face_keep)
    retain(hands, hand_keep)
    assign(obj, "Skin")
    assign(hands, "Skin")
    ids = np.array([x.value for x in obj.data.attributes["sourceIndex"].data], dtype=int)
    deltas = morph_table(body)
    obj.shape_key_add(name="Basis", from_mix=False)
    for (name, _), values in zip(SHAPES.items(), deltas):
        shape = obj.shape_key_add(name=name, from_mix=False)
        for v, delta in zip(obj.data.vertices, values[ids]):
            shape.data[v.index].co = v.co + Vector(delta)
    return obj, hands


def bake_skin(objects):
    positions, normal, uv = [], [], []
    for obj in objects:
        m = obj.data
        m.calc_loop_triangles()
        layer = m.uv_layers.active.data
        for tri in m.loop_triangles:
            positions.append([m.vertices[i].co[:] for i in tri.vertices])
            normal.append([m.corner_normals[i].vector[:] for i in tri.loops])
            uv.append([(layer[i].uv.x, 1 - layer[i].uv.y) for i in tri.loops])
    np.savez(OUT / "skin-source.npz", position=positions, normal=normal, uv=uv)


def actual_eyes(original):
    m = snapshot(original)
    obj = part(original, m, "Eyes")
    tag = islands(m)
    retain(obj, {i for i, count in tag.items() if count == 276})
    assign(obj, "Eyes")
    left = obj.vertex_groups.new(name="eye_l")
    right = obj.vertex_groups.new(name="eye_r")
    for v in obj.data.vertices:
        co = v.co
        side = 1 if co.x > 0 else -1
        center = Vector((side * .0300, -.132, 1.6685))
        v.co = center + (co - center) * .96
        v.co.y += .0019
        (left if side == 1 else right).add([v.index], 1, "REPLACE")
    obj.vertex_groups.remove(obj.vertex_groups["head"])
    uv = obj.data.uv_layers.active.data
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        dx = p.x - (.0300 if p.x > 0 else -.0300)
        uv[loop.index].uv = (.5 + dx / .028, .5 + (p.z - 1.6685) / .028)
    obj.data.update()
    return obj


def decimate(obj, ratio, keep_morphs=False):
    if ratio >= 1:
        return
    keys = obj.data.shape_keys
    if keys and keep_morphs:
        mesh = obj.data
        mesh.calc_loop_triangles()
        source = [v.co.copy() for v in mesh.vertices]
        triangles = [t.vertices[:] for t in mesh.loop_triangles]
        tree = BVHTree.FromPolygons(source, triangles, all_triangles=True)
        basis = np.array([v.co[:] for v in keys.key_blocks[0].data])
        shapes = [(k.name, np.array([v.co[:] for v in k.data]) - basis) for k in list(keys.key_blocks)[1:]]
    if keys:
        obj.shape_key_clear()
    mod = obj.modifiers.new("LOD reduction", "DECIMATE")
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    apply(obj, mod)
    if not keys or not keep_morphs:
        return
    ids, weights = [], []
    for v in obj.data.vertices:
        p, _, face, _ = tree.find_nearest(v.co)
        tri = triangles[face]
        abc = barycentric_transform(p, *(source[i] for i in tri),
                                    Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        ids.append(tri)
        weights.append(abc[:])
    obj.shape_key_add(name="Basis", from_mix=False)
    for name, shape in shapes:
        key = obj.shape_key_add(name=name, from_mix=False)
        delta = np.einsum("ij,ijk->ik", weights, shape[ids])
        for v, d in zip(obj.data.vertices, delta):
            key.data[v.index].co = v.co + Vector(d)


def clone(original, name):
    obj = original.copy()
    obj.data = original.data.copy()
    obj.name = name
    bpy.context.collection.objects.link(obj)
    return obj


def export_objects(objects, tag, bind):
    archive = {}
    for i, obj in enumerate(objects):
        mesh = obj.data
        mesh.calc_loop_triangles()
        colors = mesh.uv_layers.active.data
        names = {g.index: g.name for g in obj.vertex_groups}
        weights = [bind.weights({names[g.group]: g.weight for g in v.groups}) for v in mesh.vertices]
        shape_keys = mesh.shape_keys.key_blocks if mesh.shape_keys else []
        positions, normals, uv, skin, joint, source = [], [], [], [], [], []
        seen = {}
        indices = []
        for triangle in mesh.loop_triangles:
            for loop in triangle.loops:
                vi = mesh.loops[loop].vertex_index
                p = mesh.vertices[vi].co
                n = mesh.corner_normals[loop].vector
                s = colors[loop].uv
                key = (vi, round(s.x, 6), round(s.y, 6), *(round(k, 4) for k in n))
                if key not in seen:
                    seen[key] = len(positions)
                    positions.append(to_gltf(p))
                    normals.append(to_gltf(n))
                    uv.append((s.x, 1 - s.y))
                    ws = weights[vi]
                    joint.append([j for j, _, _ in ws] + [0] * (4 - len(ws)))
                    skin.append([w for _, w, _ in ws] + [0] * (4 - len(ws)))
                    source.append(vi)
                indices.append(seen[key])
        prefix = str(i) + "_"
        archive[prefix + "p"] = np.array(positions, dtype="<f4")
        archive[prefix + "n"] = np.array(normals, dtype="<f4")
        archive[prefix + "u"] = np.array(uv, dtype="<f4")
        archive[prefix + "j"] = np.array(joint, dtype=np.uint8)
        archive[prefix + "w"] = np.array(skin, dtype="<f4")
        archive[prefix + "i"] = np.array(indices, dtype="<u2" if len(positions) <= 65535 else "<u4")
        archive[prefix + "name"] = obj.name.split(".")[0]
        archive[prefix + "mat"] = mesh.materials[0].name
        for k in list(shape_keys)[1:]:
            basis = shape_keys[0]
            archive[prefix + "m_" + k.name] = np.asarray(
                [to_gltf(k.data[j].co - basis.data[j].co) for j in source], dtype="<f4"
            )
    np.savez(OUT / f"{tag}.npz", **archive)
    print(tag, sum(archive[k].size for k in archive if k.endswith("_i")) // 3, flush=True)


def build():
    body, rig, parts = build_human()
    bind = Bind(INPUT / "vera.glb", rig)
    workwear = garment_layers(parts["workwear"], snapshot(parts["workwear"]), bind.heads)
    for piece in workwear.values():
        sub = piece.modifiers.new("Refined fold surface", "SUBSURF")
        sub.levels = 1
        apply(piece, sub)
        rim = piece.modifiers.new("Seam allowance", "SOLIDIFY")
        rim.thickness = .003
        rim.use_rim_only = True
        apply(piece, rim)
    boots = part(parts["boots"], snapshot(parts["boots"]), "Boots")
    assign(boots, "Boots")
    details = fittings(workwear, bind.heads, boots)
    teeth = part(parts["teeth"], snapshot(parts["teeth"]), "Teeth")
    assign(teeth, "Teeth")
    decimate(teeth, .19)
    eyes = actual_eyes(parts["eyes"])
    face, hands = skin_parts(body, bind.heads)
    bake_skin([face, hands])
    hair = make_hair(face)
    # Register the taller MakeHuman vault to the sheet above the brow, preserving the lower face.
    for obj in [face, *hair]:
        if obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                for vertex in key.data:
                    vertex.co.z -= .19 * max(0, vertex.co.z - 1.688)
        for vertex in obj.data.vertices:
            vertex.co.z -= .19 * max(0, vertex.co.z - 1.688)
        obj.data.update()
    near = [face, hands, eyes, teeth, *workwear.values(), boots, *details, *hair]
    for mesh in near:
        bind.fit(mesh)
    for tag in ("near", "middle", "far"):
        objects = []
        for obj in near:
            name = obj.name
            if tag == "far" and (obj in details and name not in {"Red shop rag", "Badge case", "Woven cord"}
                                 or name.startswith("Curl groups") or obj in (eyes, teeth)):
                continue
            if obj is face:
                ratio = {"near": 1, "middle": .45, "far": .055}[tag]
            elif obj in hair[1:]:
                ratio = {"near": .69, "middle": .12}[tag]
            elif obj is hair[0]:
                ratio = {"near": .78, "middle": .45, "far": .12}[tag]
            elif obj is hands:
                ratio = {"near": .47, "middle": .23, "far": .061}[tag]
            elif obj in details:
                ratio = {"near": .83, "middle": .33, "far": .12}[tag]
            else:
                ratio = {"near": .82, "middle": .29, "far": .091}[tag]
            low = clone(obj, f"{name}.{tag}")
            decimate(low, ratio, keep_morphs=tag != "far")
            objects.append(low)
        export_objects(objects, tag, bind)


build()
