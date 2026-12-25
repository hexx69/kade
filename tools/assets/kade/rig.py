"""Fit the MPFB source mesh to the existing Bip01 bind and keep motion names."""
import json
import struct

import numpy as np
from mathutils import Matrix, Vector


TORSO = {"pelvis": -.024, "spine_01": -.012, "spine_02": -.004, "spine_03": .006, "neck_01": .022, "head": .034}


def read_glb(path):
    b = path.read_bytes()
    length = struct.unpack_from("<I", b, 12)[0]
    return json.loads(b[20:20 + length]), b[28 + length:]


def to_blender(p):
    return Vector((p[0], -p[2], p[1]))


def to_gltf(p):
    return p[0], p[2], -p[1]


class Bind:
    def __init__(self, source, rig):
        self.gltf, binary = read_glb(source)
        self.skin = self.gltf["skins"][0]
        a = self.gltf["accessors"][self.skin["inverseBindMatrices"]]
        view = self.gltf["bufferViews"][a["bufferView"]]
        at = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        self.matrix_bytes = binary[at:at + a["count"] * 64]
        matrix = np.frombuffer(self.matrix_bytes, dtype="<f4").reshape(-1, 4, 4).transpose(0, 2, 1)
        self.names = [self.gltf["nodes"][i]["name"] for i in self.skin["joints"]]
        self.joint_id = {n: i for i, n in enumerate(self.names)}
        goal = {n: to_blender(p[:3, 3]) for n, p in zip(self.names, np.linalg.inv(matrix))}
        names = {"pelvis": "Pelvis", "spine_01": "Spine", "spine_02": "Spine1", "spine_03": "Spine2",
                 "neck_01": "Neck", "head": "Head", "eye_l": "LEye", "eye_r": "REye"}
        end = {}
        for s in ("l", "r"):
            for a, b in [("clavicle", "Clavicle"), ("upperarm", "UpperArm"), ("lowerarm", "Forearm"),
                         ("hand", "Hand"), ("thigh", "Thigh"), ("calf", "Calf"), ("foot", "Foot"), ("ball", "Toe0")]:
                names[f"{a}_{s}"] = f"{s.upper()}_{b}"
            for a, b in [("upperarm", "lowerarm"), ("lowerarm", "hand"), ("hand", "middle_01"),
                         ("thigh", "calf"), ("calf", "foot"), ("foot", "ball")]:
                end[f"{a}_{s}"] = f"{b}_{s}"
            for i, finger in enumerate(("thumb", "index", "middle", "ring", "pinky")):
                for j in (1, 2, 3):
                    names[f"{finger}_0{j}_{s}"] = f"{s.upper()}_Finger{i}" + (str(j - 1) if j > 1 else "")
                    if j < 3:
                        end[f"{finger}_0{j}_{s}"] = f"{finger}_0{j + 1}_{s}"
        self.map = {k: self.joint_id["Bip01_" + v] for k, v in names.items()}
        self.heads = {b.name: rig.matrix_world @ b.head_local for b in rig.data.bones}
        self.transforms = {}
        for bone in sorted(rig.data.bones, key=lambda b: len(b.parent_recursive)):
            name = bone.name
            if name not in names:
                continue
            p = self.heads[name]
            q = goal["Bip01_" + names[name]]
            orient = Matrix.Identity(3)
            child = end.get(name)
            if child:
                a, b = self.heads[child] - p, goal["Bip01_" + names[child]] - q
                d = a.normalized()
                along = Matrix(tuple(tuple(d[i] * d[j] for j in range(3)) for i in range(3)))
                scale = max(.70, min(1.31, b.length / a.length))
                orient = d.rotation_difference(b.normalized()).to_matrix() @ (orient + along * (scale - 1))
            elif name.startswith(("thumb", "index", "middle", "ring", "pinky", "ball")):
                orient = self.transforms[bone.parent.name].to_3x3()
            if name in TORSO:
                # One height for the whole torso keeps it continuous; the depth follows each joint, so the
                # trunk sits over the spine and the head carries slightly forward.
                self.transforms[name] = Matrix.Translation(Vector((0, TORSO[name], -.048)))
            elif name.startswith("clavicle"):
                self.transforms[name] = Matrix.Translation(Vector((0, .012, -.048)))
            else:
                self.transforms[name] = Matrix.Translation(q) @ orient.to_4x4() @ Matrix.Translation(-p)
        self.transforms["eye_l"] = self.transforms["head"]
        self.transforms["eye_r"] = self.transforms["head"]

    def weights(self, raw):
        top = sorted(((self.map[n], w, self.transforms[n]) for n, w in raw.items() if n in self.map and w > .00001),
                     key=lambda item: -item[1])[:4]
        if not top:
            raise ValueError("A visible vertex is missing rig weights")
        total = sum(w for _, w, _ in top)
        return [(i, w / total, matrix) for i, w, matrix in top]

    def fit(self, obj):
        names = {g.index: g.name for g in obj.vertex_groups}
        key = obj.data.shape_keys
        for v in obj.data.vertices:
            weights = self.weights({names[g.group]: g.weight for g in v.groups})
            matrix = sum((matrix * w for _, w, matrix in weights), Matrix(((0, 0, 0, 0),) * 4))
            p = matrix @ v.co
            if key:
                targets = [matrix @ k.data[v.index].co for k in key.key_blocks]
                for k, target in zip(key.key_blocks, targets):
                    k.data[v.index].co = target
            v.co = p
        obj.data.update()
