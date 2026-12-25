"""CPU Blender stage, run once. Fits the MakeHuman head, forearms and hands to the Bip01 bind and
saves them, with the whole body as a fitting form, for the numpy stages that make everything else."""
import gzip
import json
import os
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")

from fit import fit_all
from geometry import assign, clone, decimate, islands, occlusion, part, retain, table
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from human import INPUT, TARGETS, build_human, snapshot
from rig import Bind

OUT = Path(os.environ["KADE_OUT"])
ROOT = Path(os.environ["KADE_ROOT"])
OUT.mkdir(parents=True, exist_ok=True)
EYE = (.0300, -.132, 1.6685)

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
    for blend in SHAPES.values():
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
    group = body.vertex_groups["body"].index
    body_vertex = {v.index for v in m.vertices if any(g.group == group for g in v.groups)}
    head_keep, arm_keep, form_keep = set(), set(), set()
    for p in m.polygons:
        if not set(p.vertices).issubset(body_vertex):
            continue
        form_keep.add(p.index)
        c = p.center
        if c.z > 1.452 and abs(c.x) < .118:
            head_keep.add(p.index)
        side = "l" if c.x > 0 else "r"
        wrist = heads["hand_" + side]
        forearm = wrist - heads["lowerarm_" + side]
        # The rolled sleeve ends just below the elbow; skin starts a little above its edge.
        if abs(c.x) > .30 and (c - wrist).dot(forearm.normalized()) > -.74 * forearm.length:
            arm_keep.add(p.index)
    head = part(body, m, "Head")
    arms = part(body, m, "Arms")
    form = part(body, m, "Form")
    # Keep the MakeHuman vertex indices long enough to attach the expression deltas.
    source = head.data.attributes.new("sourceIndex", "INT", "POINT")
    source.data.foreach_set("value", range(len(head.data.vertices)))
    retain(head, head_keep)
    retain(arms, arm_keep)
    retain(form, form_keep)
    for obj, name in ((head, "Head"), (arms, "Skin"), (form, "Skin")):
        assign(obj, name)
    ids = np.array([x.value for x in head.data.attributes["sourceIndex"].data], dtype=int)
    deltas = morph_table(body)
    head.shape_key_add(name="Basis", from_mix=False)
    for name, values in zip(SHAPES, deltas):
        key = head.shape_key_add(name=name, from_mix=False)
        for v, delta in zip(head.data.vertices, values[ids]):
            key.data[v.index].co = v.co + Vector(delta)
    return head, arms, form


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
        center = Vector((side * EYE[0], EYE[1], EYE[2]))
        v.co = center + (co - center) * .96
        v.co.y += .0019
        (left if side == 1 else right).add([v.index], 1, "REPLACE")
    obj.vertex_groups.remove(obj.vertex_groups["head"])
    uv = obj.data.uv_layers.active.data
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        dx = p.x - (EYE[0] if p.x > 0 else -EYE[0])
        uv[loop.index].uv = (.5 + dx / .028, .5 + (p.z - EYE[2]) / .028)
    obj.data.update()
    return obj


def bind_weights(obj, bind):
    names = {g.index: g.name for g in obj.vertex_groups}
    return [bind.weights({names[g.group]: g.weight for g in v.groups}) for v in obj.data.vertices]


def build():
    body, rig, parts = build_human()
    bind = Bind(INPUT / "vera.glb", rig)
    teeth = part(parts["teeth"], snapshot(parts["teeth"]), "Teeth")
    assign(teeth, "Teeth")
    # Set the teeth back so the closed lips show no white specks.
    for v in teeth.data.vertices:
        v.co.y += .0045
    decimate(teeth, .16)
    eyes = actual_eyes(parts["eyes"])
    head, arms, form = skin_parts(body, bind.heads)
    # MakeHuman's vault is taller than the drawn head; lower it above the brow only.
    for key in head.data.shape_keys.key_blocks:
        for vertex in key.data:
            vertex.co.z -= .17 * max(0, vertex.co.z - 1.690)
    for vertex in head.data.vertices:
        vertex.co.z -= .17 * max(0, vertex.co.z - 1.690)
    head.data.update()
    for vertex in form.data.vertices:
        vertex.co.z -= .17 * max(0, vertex.co.z - 1.690)
    for mesh in (head, arms, form, eyes, teeth):
        bind.fit(mesh)
    save = {}

    def keep(tag, data):
        for k, value in data.items():
            save[f"{tag}_{k}"] = value

    # One subdivision keeps the near head round at one metre without moving its features.
    keep("form", table(form, bind_weights(form, bind)))
    keep("eyes", table(eyes, bind_weights(eyes, bind)))
    keep("teeth", table(teeth, bind_weights(teeth, bind)))
    head_ao, arm_ao = occlusion(head), occlusion(arms)
    for tag, head_ratio, arm_ratio in (("near", 1, 1), ("middle", .46, .34), ("far", .085, .10)):
        for obj, name, ratio, ao in ((head, "head", head_ratio, head_ao), (arms, "arms", arm_ratio, arm_ao)):
            low = clone(obj, f"{name}.{tag}")
            decimate(low, ratio, tag != "far")
            if low.data.shape_keys and tag == "far":
                low.shape_key_clear()
            values = ao if ratio >= 1 else occlusion(low)
            keep(f"{name}{tag}", table(low, bind_weights(low, bind), values))
    save["joints"] = np.array(bind.names)
    matrix = np.frombuffer(bind.matrix_bytes, dtype="<f4").reshape(-1, 4, 4).transpose(0, 2, 1)
    save["bind"] = np.linalg.inv(matrix)
    # Where the painted features have to land, in the bind.
    move = bind.transforms["head"]
    save["eyes_at"] = np.array([(move @ Vector((s * EYE[0], EYE[1], EYE[2])))[:] for s in (1, -1)])
    save["shape_names"] = np.array(list(SHAPES))
    spec = Path(__file__).resolve().parent / "pieces.json"
    fit_all(spec, body, form, bind, ROOT, keep)
    # The hair goes out as its raw strands; hair.py cuts it short.
    hair = json.loads(spec.read_text())["hair"]
    worn = HumanService.add_mhclo_asset(str(ROOT / hair["file"]), body, asset_type="Hair",
                                        material_type="GAMEENGINE", subdiv_levels=0)
    bpy.context.view_layer.update()
    mesh = snapshot(worn)
    move = bind.transforms["head"]
    for v in mesh.vertices:
        v.co.z -= .17 * max(0, v.co.z - 1.690)
        v.co = move @ v.co
    save["hair_p"] = np.array([v.co[:] for v in mesh.vertices], np.float32)
    save["hair_f"] = np.array([list(f.vertices) + [-1] * (4 - len(f.vertices)) for f in mesh.polygons], np.int32)
    np.savez_compressed(OUT / "body.npz", **save)
    for k in ("form", "headnear", "armsnear", "eyes", "teeth"):
        print(k, len(save[k + "_p"]), "verts", len(save[k + "_i"]), "tris")


build()
