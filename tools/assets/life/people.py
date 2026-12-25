"""Prepare two low-poly Quaternius rigs with recolourable cloth, skin and trim."""
import bpy
import glob
import json
from math import sin
import sys
from pathlib import Path

free, out = map(Path, sys.argv[sys.argv.index("--") + 1:])


def source(pattern):
    return glob.glob(str(free / pattern))[0]


def load(pattern):
    before = set(bpy.data.objects)
    src = Path(source(pattern))
    data = json.loads(src.read_text())
    for key in ("materials", "images", "textures", "samplers"):
        data.pop(key, None)
    for mesh in data["meshes"]:
        for prim in mesh["primitives"]:
            prim.pop("material", None)
    staged = out / (src.stem + ".gltf")
    for buffer in data["buffers"]:
        original = src.parent / buffer["uri"]
        local = out / original.name
        if not local.exists():
            local.symlink_to(original.resolve())
    staged.write_text(json.dumps(data))
    bpy.ops.import_scene.gltf(filepath=str(staged))
    staged.unlink()
    for buffer in data["buffers"]:
        (out / buffer["uri"]).unlink()
    return sorted(set(bpy.data.objects) - before, key=lambda obj: obj.name)


def active(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def simplify(obj, count):
    active(obj)
    if obj.data.shape_keys:
        obj.shape_key_clear()
    mod = obj.modifiers.new("Harbour silhouette budget", 'DECIMATE')
    mod.ratio = min(1, count / max(1, len(obj.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tint(obj, face=False):
    mesh = obj.data
    attr = mesh.color_attributes.new(name="Ink", type='FLOAT_COLOR', domain='CORNER')
    mesh.color_attributes.active_color = attr
    for polygon in mesh.polygons:
        for idx in polygon.loop_indices:
            vertex = mesh.vertices[mesh.loops[idx].vertex_index]
            x, z, y = obj.matrix_world @ vertex.co
            tone = .87 + .07 * sin(y * 18 + x * 13) + .04 * sin(z * 41 - y * 68)
            if face:
                if "Eyes" in obj.name:
                    value = (.13, .10, .076)
                elif "Eyebrows" in obj.name:
                    value = (.19, .12, .08)
                else:
                    # Keep the nose, ear hollows and lips from the base; remove its makeup colours.
                    value = (.68 * tone, .41 * tone, .27 * tone)
            elif "Arms" in obj.name and abs(x) > (.37 if body == 'male' else .25):
                value = (.61 * tone, .37 * tone, .25 * tone)
            elif "Feet" in obj.name or y < .62:
                value = (.27 * tone, .23 * tone, .18 * tone)
            else:
                # Cool channel marks cloth for the runtime dye, warm channels are skin and leather.
                value = (.43 * tone, .55 * tone, .72 * tone)
            attr.data[idx].color = (*value, 1)
    obj.data.materials.clear()
    obj.data.materials.append(ink)


def attach_head(obj, rig, donor, cutoff=None):
    import bmesh
    if obj.data.shape_keys:
        obj.shape_key_clear()
    if cutoff is not None:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if (obj.matrix_world @ v.co).z < cutoff],
                         context='VERTS')
        bm.to_mesh(obj.data)
        bm.free()
    old = donor.matrix_world @ donor.data.bones['Head'].head_local
    new = rig.matrix_world @ rig.data.bones['Head'].head_local
    delta = new - old
    matrix = obj.matrix_world.copy()
    for vertex in obj.data.vertices:
        p = matrix @ vertex.co + delta
        # A slightly uneven jaw and nose keep the two source heads from reading as mannequins.
        p.x += .004 * (p.z - new.z) / .12
        vertex.co = matrix.inverted() @ p
    active(obj)
    obj.parent = rig
    obj.matrix_world = matrix
    obj.vertex_groups.clear()
    obj.vertex_groups.new(name='Head').add(list(range(len(obj.data.vertices))), 1, 'REPLACE')
    for mod in list(obj.modifiers):
        if mod.type == 'ARMATURE':
            mod.object = rig


def bare_arms(obj, rig, donor, start):
    """The free men's outfit ends below the elbow, so the base body lends its forearms and hands."""
    import bmesh
    arms = obj.copy()
    arms.data = obj.data.copy()
    bpy.context.collection.objects.link(arms)
    arms.name = "Bare_Arms"
    if arms.data.shape_keys:
        arms.shape_key_clear()
    matrix = arms.matrix_world.copy()
    bm = bmesh.new()
    bm.from_mesh(arms.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs((matrix @ v.co).x) < start], context='VERTS')
    bm.to_mesh(arms.data)
    bm.free()
    shift = {side: rig.matrix_world @ rig.data.bones['hand_' + side].head_local -
             donor.matrix_world @ donor.data.bones['hand_' + side].head_local for side in 'lr'}
    left = (donor.matrix_world @ donor.data.bones['hand_l'].head_local).x > 0
    for vertex in arms.data.vertices:
        p = matrix @ vertex.co
        vertex.co = matrix.inverted() @ (p + shift['l' if (p.x > 0) == left else 'r'])
    print("ARMS", len(arms.data.vertices), shift, [g.name for g in arms.vertex_groups if 'hand' in g.name])
    arms.parent = rig
    arms.matrix_world = matrix
    for mod in arms.modifiers:
        if mod.type == 'ARMATURE':
            mod.object = rig
    return arms


for body in ('male', 'female'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ink = bpy.data.materials.new("Quay ink")
    ink.use_nodes = True
    outfit = load(f'modular-character-outfits-fantasy/files/*/Exports/glTF*/Outfits/{body.title()}_Peasant.gltf')
    rig = next(o for o in outfit if o.type == 'ARMATURE')
    parts = [o for o in outfit if o.type == 'MESH']
    donor_objects = load(f'universal-base-characters/files/*/Base Characters/Godot*/Superhero_{body.title()}_FullBody.gltf')
    donor = next(o for o in donor_objects if o.type == 'ARMATURE')
    donor_meshes = [o for o in donor_objects if o.type == 'MESH']
    bpy.context.view_layer.update()
    for obj in parts:
        simplify(obj, 675 if 'Body' in obj.name else 400)
        tint(obj)
    if body == 'male':
        arms = bare_arms(next(o for o in donor_meshes if 'superhero' in o.name.lower()), rig, donor, .47)
        simplify(arms, 760)
        tint(arms)
        parts.append(arms)
    for obj in donor_meshes:
        main = 'superhero' in obj.name.lower()
        attach_head(obj, rig, donor, (1.56 if body == 'male' else 1.49) if main else None)
        simplify(obj, 850 if main else 155)
        tint(obj, face=True)
        parts.append(obj)
    bpy.data.objects.remove(donor, do_unlink=True)
    bpy.context.view_layer.update()
    active(next(obj for obj in parts if "Peasant_Body" in obj.name))
    for obj in parts:
        obj.select_set(True)
    if bpy.ops.object.join() != {'FINISHED'}:
        raise RuntimeError("Resident parts did not join")
    obj = bpy.context.object
    obj.name = "Quay resident"
    for polygon in obj.data.polygons:
        polygon.material_index = 0
        polygon.use_smooth = True
    while len(obj.data.materials) > 1:
        obj.data.materials.pop()
    bpy.ops.export_scene.gltf(filepath=str(out / (body + ".glb")), export_format='GLB',
                              export_vertex_color='NAME', export_vertex_color_name='Ink', export_all_vertex_colors=False,
                              export_texcoords=False, export_normals=True, export_animations=False)
