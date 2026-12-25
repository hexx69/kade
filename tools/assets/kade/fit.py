"""Fit a finished garment to Kade and give it Bip01 weights. Runs inside body.py, driven by pieces.json.

Two sources are understood:
  mhclo  a MakeHuman asset: MPFB fits it to the body and carries its weights over.
  mesh   any OBJ, glTF, FBX or blend file: landmarks named after Kade's joints place it, a smooth warp
         takes up the difference, and weights come from the body underneath. A garment made with the
         arms at another angle is fitted to the body posed that way and then taken back to the bind.
Both then go through the same edits (trim, hem, ease, roll) and the same three detail levels."""
import json
import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from bl_ext.user_default.mpfb.services.humanservice import HumanService

import design
from geometry import apply, assign, clone, decimate, islands, occlusion, part, retain, table, triangles_of
import props
from human import snapshot
from rig import to_blender

LEVELS = ("near", "middle", "far")


class Body:
    """The fitted body: what garments are pushed out of and take their weights from."""

    def __init__(self, form, bind):
        self.bind = bind
        mesh = form.data
        mesh.calc_loop_triangles()
        names = {g.index: g.name for g in form.vertex_groups}
        self.weights = [bind.weights({names[g.group]: g.weight for g in v.groups}) for v in mesh.vertices]
        self.p = np.array([v.co[:] for v in mesh.vertices])
        self.faces = [tuple(t.vertices) for t in mesh.loop_triangles]
        self.w = np.zeros((len(self.p), len(bind.names)))
        for i, ws in enumerate(self.weights):
            for j, weight, _ in ws:
                self.w[i, j] = weight
        matrix = np.frombuffer(bind.matrix_bytes, dtype="<f4").reshape(-1, 4, 4).transpose(0, 2, 1)
        self.joints = {n.replace("Bip01_", ""): np.array(to_blender(m[:3, 3]))
                       for n, m in zip(bind.names, np.linalg.inv(matrix))}

    def landmark(self, name):
        side = {"l": "L", "r": "R"}.get(name[-1]) if name[-2] == "_" else None
        base = name[:-2] if side else name
        joint = {"shoulder": "UpperArm", "elbow": "Forearm", "wrist": "Hand", "hip": "Thigh", "knee": "Calf",
                 "ankle": "Foot", "toe": "Toe0", "neck": "Neck", "head": "Head", "pelvis": "Pelvis",
                 "chest": "Spine2"}[base]
        return self.joints[f"{side}_{joint}" if side else joint].copy()

    def pose(self, arm, leg):
        """Per-joint transforms that swing the arms and legs to a garment's modelling pose."""
        out = np.tile(np.eye(4), (len(self.bind.names), 1, 1))
        for side, sign in (("L", 1), ("R", -1)):
            for root, child, angle, members in (
                    ("UpperArm", "Forearm", arm, ("UpperArm", "Forearm", "Hand", "Finger")),
                    ("Thigh", "Calf", leg, ("Thigh", "Calf", "Foot", "Toe"))):
                if angle is None:
                    continue
                a, b = self.joints[f"{side}_{root}"], self.joints[f"{side}_{child}"]
                d = b - a
                now = math.atan2(sign * d[0], -d[2])
                turn = np.array(Matrix.Translation(Vector(a)) @ Matrix.Rotation(-sign * (math.radians(angle) - now), 4, "Y")
                                @ Matrix.Translation(-Vector(a)))
                for i, name in enumerate(self.bind.names):
                    if name.startswith(f"Bip01_{side}_") and any(k in name for k in members):
                        out[i] = turn
        return out

    def posed(self, transforms):
        m = np.einsum("vj,jab->vab", self.w, transforms)
        return np.einsum("vab,vb->va", m[:, :3, :3], self.p) + m[:, :3, 3]


def rbf_warp(points, source, target):
    """Similarity fit, then a smooth correction that passes through every landmark."""
    a, b = np.array(source, float), np.array(target, float)
    ca, cb = a.mean(0), b.mean(0)
    u, s, vt = np.linalg.svd((b - cb).T @ (a - ca))
    d = np.sign(np.linalg.det(u @ vt))
    r = u @ np.diag([1, 1, d]) @ vt
    scale = (s * [1, 1, d]).sum() / ((a - ca) ** 2).sum()

    def similar(x):
        return (x - ca) @ r.T * scale + cb
    moved = similar(a)
    kernel = np.linalg.norm(moved[:, None] - moved[None], axis=-1)
    coefficients = np.linalg.solve(kernel + np.eye(len(a)) * 1e-6, b - moved)
    p = similar(np.asarray(points, float))
    return p + np.linalg.norm(p[:, None] - moved[None], axis=-1) @ coefficients


def body_weights(body, points, mesh, allow, at=None, rounds=8):
    """Inverse-distance blend of the nearest body vertices, smoothed over the garment."""
    source = body.p if at is None else at
    allowed = np.array([any(k in n for k in allow) for n in body.bind.names]) if allow else None
    w = body.w * allowed if allow else body.w
    usable = w.sum(1) > .5
    src, w = source[usable], w[usable]
    out = np.zeros((len(points), w.shape[1]))
    for start in range(0, len(points), 512):
        q = points[start:start + 512]
        d = np.linalg.norm(q[:, None] - src[None], axis=-1)
        near = np.argpartition(d, 8, axis=1)[:, :8]
        k = 1 / (np.take_along_axis(d, near, 1) + .006) ** 3
        out[start:start + 512] = np.einsum("qk,qkj->qj", k, w[near]) / k.sum(1, keepdims=True)
    edges = np.array([e.vertices[:] for e in mesh.edges])
    for _ in range(rounds):
        total, count = out.copy(), np.ones(len(out))
        np.add.at(total, edges[:, 0], out[edges[:, 1]])
        np.add.at(total, edges[:, 1], out[edges[:, 0]])
        np.add.at(count, edges[:, 0], 1)
        np.add.at(count, edges[:, 1], 1)
        out = total / count[:, None]
    return out


def four(dense):
    top = np.argsort(-dense, axis=1)[:, :4]
    value = np.take_along_axis(dense, top, 1)
    value /= value.sum(1, keepdims=True)
    return [[(int(j), float(w), None) for j, w in zip(a, b)] for a, b in zip(top, value)]


def group_weights(obj, bind):
    names = {g.index: g.name for g in obj.vertex_groups}
    return [bind.weights({names[g.group]: g.weight for g in v.groups}) for v in obj.data.vertices]


def dense_of(weights, count):
    out = np.zeros((len(weights), count))
    for i, ws in enumerate(weights):
        for j, w, *_ in ws:
            out[i, j] += w
    return out


def set_groups(obj, weights, bind):
    """Keep weights as vertex groups named by joint, so that Blender's decimation carries them."""
    obj.vertex_groups.clear()
    groups = {}
    for i, ws in enumerate(weights):
        for j, w, *_ in ws:
            if w < 1e-4:
                continue
            name = bind.names[j]
            if name not in groups:
                groups[name] = obj.vertex_groups.new(name=name)
            groups[name].add([i], w, "REPLACE")


def read_groups(obj, bind):
    names = {g.index: g.name for g in obj.vertex_groups}
    out = []
    for v in obj.data.vertices:
        ws = sorted(((bind.joint_id[names[g.group]], g.weight) for g in v.groups), key=lambda x: -x[1])[:4]
        total = sum(w for _, w in ws) or 1
        out.append([(j, w / total) for j, w in ws])
    return out


def load_mhclo(body_object, spec, root, bind):
    worn = HumanService.add_mhclo_asset(str(root / spec["file"]), body_object, asset_type=spec.get("type", "Clothes"),
                                        material_type="GAMEENGINE", subdiv_levels=0)
    bpy.context.view_layer.update()
    mesh = snapshot(worn)
    obj = part(worn, mesh, spec["name"])
    if "islands" in spec:
        tag = islands(mesh)
        retain(obj, {i for i, size in tag.items() if size in spec["islands"]})
    bind.fit(obj)
    set_groups(obj, group_weights(obj, bind), bind)
    return obj


def import_mesh(path):
    before = set(bpy.data.objects)
    suffix = path.suffix.lower()
    if suffix in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif suffix == ".obj":
        bpy.ops.wm.obj_import(filepath=str(path))
    elif suffix == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif suffix == ".blend":
        with bpy.data.libraries.load(str(path)) as (source, target):
            target.objects = source.objects
        for o in target.objects:
            bpy.context.collection.objects.link(o)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    graph = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        data = bpy.data.meshes.new_from_object(o.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
        data.transform(o.matrix_world)
        o.modifiers.clear()
        o.parent = None
        o.data = data
        o.matrix_world = Matrix.Identity(4)
        if data.uv_layers:
            data.uv_layers.active.name = "UVMap"
    others = [o.name for o in new if o != meshes[0]]
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    result = meshes[0]
    for name in others:
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name])
    return result


def load_mesh(body, spec, root, bind):
    obj = import_mesh(root / spec["file"])
    obj.name = spec["name"]
    points = np.array([v.co[:] for v in obj.data.vertices])
    if "spin" in spec:
        points = points @ np.array(Matrix.Rotation(math.radians(spec["spin"]), 3, "Z")).T
    pose = body.pose(spec.get("arm_angle"), spec.get("leg_angle"))
    at = body.posed(pose)
    names = list(spec["landmarks"])
    target = []
    for name in names:
        p = body.landmark(name)
        j = body.joints
        # Landmarks move with the posed limb they belong to.
        owner = np.argmin(np.linalg.norm(np.array(list(j.values())) - p, axis=1))
        m = pose[list(j).index(list(j)[owner])]
        target.append(m[:3, :3] @ p + m[:3, 3] + np.array(spec.get("offsets", {}).get(name, (0, 0, 0))))
    points = rbf_warp(points, [spec["landmarks"][n] for n in names], target)
    for v, p in zip(obj.data.vertices, points):
        v.co = p
    obj.data.update()
    dense = body_weights(body, points, obj.data, spec.get("bones"), at=at)
    back = np.linalg.inv(np.einsum("vj,jab->vab", dense, pose))
    points = np.einsum("vab,vb->va", back[:, :3, :3], points) + back[:, :3, 3]
    for v, p in zip(obj.data.vertices, points):
        v.co = p
    obj.data.update()
    set_groups(obj, four(dense), bind)
    return obj


def cut(obj, inside):
    """Remove faces whose centre fails the test."""
    retain(obj, {p.index for p in obj.data.polygons if inside(np.array(p.center))})


def trim_sleeves(obj, body, fraction):
    """Cut both sleeves square across the forearm, `fraction` of the way from elbow to wrist."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for side, sign in (("L", 1), ("R", -1)):
        a, b = body.joints[f"{side}_Forearm"], body.joints[f"{side}_Hand"]
        axis = Vector(b - a).normalized()
        at = Vector(a + (b - a) * fraction)
        arm = [f for f in bm.faces if sign * f.calc_center_median().x > .28]
        geometry = arm + list({e for f in arm for e in f.edges}) + list({v for f in arm for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geometry, plane_co=at, plane_no=axis)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if sign * f.calc_center_median().x > .28
                                   and (f.calc_center_median() - at).dot(axis) > 0], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def shape_hem(obj, spec):
    """Bring a long coat up to a short work jacket: raise the skirt and draw the waist in."""
    low = min(v.co.z for v in obj.data.vertices if abs(v.co.x) < .26)
    start, end = spec["from"], spec["z"]
    for v in obj.data.vertices:
        x, y, z = v.co
        if z >= start or abs(x) > .27:
            continue
        t = (start - z) / (start - low)
        v.co.z = start - t * (start - end)
    centre = spec.get("centre", -.048)
    for v in obj.data.vertices:
        x, y, z = v.co
        k = max(0, 1 - abs(z - (end + .035)) / .09)
        if k and abs(x) < .27:
            v.co.x = x * (1 - spec.get("cinch", 0) * k)
            v.co.y = centre + (y - centre) * (1 - spec.get("cinch", 0) * k)


def raise_waist(obj, spec):
    """Lift a low-slung waistband without moving the seat or the legs."""
    top = max(v.co.z for v in obj.data.vertices)
    for v in obj.data.vertices:
        if v.co.z > spec["from"]:
            v.co.z += spec["by"] * min(1, (v.co.z - spec["from"]) / (top - spec["from"]))


def close_front(obj, spec):
    """Draw the two front edges of an open jacket together below the collar."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    edge = [v for v in bm.verts if v.is_boundary and v.co.z < spec["below"] and v.co.y < -.05 and abs(v.co.x) < .09]
    anchors = [(v.co.z, v.co.x) for v in edge]
    bm.free()
    for side in (1, -1):
        rows = sorted((z, x) for z, x in anchors if x * side > 0)
        if len(rows) < 2:
            continue
        zs, xs = zip(*rows)
        for v in obj.data.vertices:
            x, y, z = v.co
            if x * side <= 0 or y > -.03 or z > spec["below"] + .07 or abs(x) > .17:
                continue
            gap = abs(float(np.interp(z, zs, xs)))
            fade = min(1, max(0, (spec["below"] + .07 - z) / .07))
            v.co.x = x - side * min(gap + .004, abs(x) + .004) * fade * max(0, 1 - max(0, abs(x) - gap) / .12)


def lift(obj, rows):
    """Move features up or down a garment: rows of [height now, height wanted]."""
    now, wanted = zip(*rows)
    for v in obj.data.vertices:
        if now[0] < v.co.z < now[-1]:
            # The sleeves hang beside the torso and must stay where the cuffs will go.
            fade = min(1, max(0, (.215 - abs(v.co.x)) / .06))
            v.co.z += (float(np.interp(v.co.z, now, wanted)) - v.co.z) * fade


def gather(obj, body, spec):
    """Stack a trouser leg on the boot: shorten below the knee and flare the hem over the boot top."""
    low = min(v.co.z for v in obj.data.vertices)
    top, hem, flare = spec["from"], spec["z"], spec["flare"]
    for v in obj.data.vertices:
        x, y, z = v.co
        if z >= top:
            continue
        t = (top - z) / (top - low)
        v.co.z = top - t * (top - hem)
        side = "L" if x > 0 else "R"
        knee, foot = body.joints[f"{side}_Calf"], body.joints[f"{side}_Foot"]
        k = (v.co.z - foot[2]) / (knee[2] - foot[2])
        cx, cy = foot[0] + (knee[0] - foot[0]) * k, foot[1] + (knee[1] - foot[1]) * k
        ang = math.atan2(x - cx, -(y - cy))
        hem_shape = .009 * math.sin(2 * ang + .7) + .004 * math.cos(3 * ang + (x > 0))
        v.co.z += hem_shape * t ** 3
        grow = 1 + (flare - 1) * math.sin(min(1, t * 1.15) * math.pi * .62)
        v.co.x, v.co.y = cx + (x - cx) * grow, cy + (y - cy) * grow


def add_folds(obj, folds, jacket=False):
    mesh = obj.data
    mesh.update()
    p = np.array([v.co[:] for v in mesh.vertices])
    n = np.array([v.normal[:] for v in mesh.vertices])
    # Split seams share a height so that no fold opens a gap.
    _, ids = np.unique(np.round(p * 2e4).astype(np.int64), axis=0, return_inverse=True)
    ids = ids.ravel()
    mean = np.zeros((ids.max() + 1, 3))
    np.add.at(mean, ids, n)
    mean /= np.maximum(np.linalg.norm(mean, axis=1), 1e-9)[:, None]
    n = mean[ids]
    relief = design.displacement(p, n, folds)
    if jacket:
        relief += design.jacket_panels(p, n)
    out = p + n * relief[:, None]
    for v, q in zip(mesh.vertices, out):
        v.co = q
    mesh.update()


def reshape(obj, body, spec):
    """Scale the cross-section of a limb or the torso by height: rows of [z, width, depth]."""
    rows = np.array(spec)
    for v in obj.data.vertices:
        x, y, z = v.co
        if z > rows[-1, 0] or z < rows[0, 0]:
            continue
        sx, sy = np.interp(z, rows[:, 0], rows[:, 1]), np.interp(z, rows[:, 0], rows[:, 2])
        side = "L" if x > 0 else "R"
        hip, knee, foot = (body.joints[f"{side}_{n}"] for n in ("Thigh", "Calf", "Foot"))
        if z > hip[2] - .02:
            cx, cy = 0, -.045
        else:
            a, b = (hip, knee) if z > knee[2] else (knee, foot)
            t = (z - a[2]) / (b[2] - a[2])
            cx, cy = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        v.co.x, v.co.y = cx + (x - cx) * sx, cy + (y - cy) * sy


def keep_clear(obj, body, gap):
    """Push anything that sank into the body back out by `gap` along the skin."""
    tree = BVHTree.FromPolygons([Vector(p) for p in body.p], body.faces, all_triangles=True)
    for v in obj.data.vertices:
        p, n, _, d = tree.find_nearest(v.co)
        side = (v.co - p).dot(n)
        if side < gap and d < .05:
            v.co = p + n * gap
    obj.data.update()


def rolled_cuffs(body, garment, spec, bind):
    """A sleeve turned back twice: a flattened, slightly uneven band over the cut edge."""
    edges = {}
    bm = bmesh.new()
    bm.from_mesh(garment.data)
    boundary = [v.co.copy() for v in bm.verts if v.is_boundary]
    bm.free()
    out = []
    for side, sign in (("L", 1), ("R", -1)):
        a, b = body.joints[f"{side}_Forearm"], body.joints[f"{side}_Hand"]
        axis = Vector(b - a).normalized()
        centre = Vector(a + (b - a) * spec["fraction"])
        ring = [p for p in boundary if sign * p.x > .28 and abs((p - centre).dot(axis)) < .02]
        e1 = axis.orthogonal().normalized()
        e2 = axis.cross(e1)
        polar = sorted((math.atan2((p - centre).dot(e2), (p - centre).dot(e1)),
                        ((p - centre) - axis * (p - centre).dot(axis)).length) for p in ring)
        angles = [x for x, _ in polar]
        radii = [r for _, r in polar]
        segments, profile = 28, ((-.052, .000), (-.046, .0085), (-.030, .0095), (-.022, .0045),
                                 (-.014, .0100), (.000, .0105), (.006, .0030), (.000, -.004))
        verts, faces = [], []
        for i in range(segments + 1):
            angle = -math.pi + math.tau * i / segments
            radius = float(np.interp(angle, angles, radii, period=math.tau))
            radial = e1 * math.cos(angle) + e2 * math.sin(angle)
            wobble = .0022 * math.sin(3 * angle + sign) + .0012 * math.sin(7 * angle)
            for k, (along, out_) in enumerate(profile):
                verts.append(centre + axis * (along + wobble * (1 + (k % 3))) + radial * (radius + out_))
        n = len(profile)
        for i in range(segments):
            faces += [(i * n + k, (i + 1) * n + k, (i + 1) * n + k + 1, i * n + k + 1) for k in range(n - 1)]
        mesh = bpy.data.meshes.new(f"Cuff {side}")
        mesh.from_pydata(verts, [], faces)
        uv = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            i, k = divmod(loop.vertex_index, n)
            uv.data[loop.index].uv = (i / segments + (1.1 if side == "R" else 0), k / (n - 1) * .25)
        obj = bpy.data.objects.new(f"Cuff {side}", mesh)
        bpy.context.collection.objects.link(obj)
        assign(obj, garment.data.materials[0].name)
        for p in mesh.polygons:
            p.use_smooth = True
        w = dense_of(read_groups(garment, bind), len(bind.names))
        pts = np.array([v.co[:] for v in garment.data.vertices])
        nearest = [int(np.argmin(((pts - np.array(v)) ** 2).sum(1))) for v in verts]
        set_groups(obj, four(w[nearest]), bind)
        out.append(obj)
    return out


def prepare(piece, body, body_object, bind, root):
    obj = load_mhclo(body_object, piece, root, bind) if piece["source"] == "mhclo" else load_mesh(body, piece, root, bind)
    assign(obj, piece["material"])
    for modifier in ([] if "subdivide" not in piece else [obj.modifiers.new("Detail", "SUBSURF")]):
        modifier.levels = modifier.render_levels = piece["subdivide"]
        apply(obj, modifier)
    if "sleeves" in piece:
        trim_sleeves(obj, body, piece["sleeves"]["fraction"])
    if "hem" in piece:
        shape_hem(obj, piece["hem"])
    if "close" in piece:
        close_front(obj, piece["close"])
    if "raise" in piece:
        raise_waist(obj, piece["raise"])
    if "lift" in piece:
        lift(obj, piece["lift"])
    if "gather" in piece:
        gather(obj, body, piece["gather"])
    if "top" in piece:
        cut(obj, lambda c: c[2] < piece["top"])
    if "profile" in piece:
        reshape(obj, body, piece["profile"])
    if "ease" in piece:
        keep_clear(obj, body, piece["ease"])
    if "folds" in piece:
        add_folds(obj, getattr(design, piece["folds"]), piece["name"] == "jacket")
    obj.data.update()
    parts = [obj]
    if "sleeves" in piece:
        parts += rolled_cuffs(body, obj, piece["sleeves"], bind)
    return parts


def export(parts, piece, bind, keep):
    """Three detail levels of one garment, each with its source UVs."""
    total = sum(triangles_of(o) for o in parts)
    for level, goal in zip(LEVELS, piece["triangles"]):
        for k, obj in enumerate(parts):
            low = clone(obj, f"{obj.name}.{level}")
            decimate(low, min(1, goal / total))
            low.data.update()
            keep(f"piece_{piece['name']}_{k}_{level}", table(low, read_groups(low, bind), occlusion(low)))
            bpy.data.objects.remove(low)


def fit_all(spec_path, body_object, form, bind, root, keep):
    spec = json.loads(Path(spec_path).read_text())
    body = Body(form, bind)
    built = {}
    for piece in spec["pieces"]:
        parts = prepare(piece, body, body_object, bind, root)
        built[piece["name"]] = parts
        export(parts, piece, bind, keep)
        print(piece["name"], [triangles_of(o) for o in parts], flush=True)
    # Props are built on the fitted near garments, in Bip01-named weights like theirs.
    watch = import_mesh(root / spec["watch"])
    decimate(watch, min(1, 900 / triangles_of(watch)))
    for k, (kind, obj) in enumerate(props.build(built, body, watch)):
        for level, ratio in zip(LEVELS, (1, .42, .16)):
            if level == "far" and kind in ("Lace", "Metal", "Watch"):
                continue
            low = clone(obj, f"{obj.name}.{level}")
            if len(low.data.polygons) > 40:
                decimate(low, ratio)
            low.data.update()
            keep(f"prop_{kind}_{k}_{level}", table(low, read_groups(low, bind), occlusion(low)))
    return body, built
