"""Pack Kade meshes and the original rig in a portable glTF binary."""
import json
from pathlib import Path
import struct
import sys

import numpy as np
def read_glb(path):
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + length]), data[28 + length:]

MAT = {
    "Skin": ("skin", "#ffffff"),
    "Eyes": ("eyes", "#ffffff"),
    "Teeth": (None, "#bbac93"),
    "Jacket": ("fabric", "#ffffff"),
    "Collar": ("fabric", "#dfd6c7"),
    "Shirt": ("fabric", "#998d80"),
    "Trousers": ("fabric", "#ffffff"),
    "Boots": ("boots", "#ffffff"),
    "Thread": (None, "#71634f"),
    "Cord": (None, "#39352d"),
    "Metal": (None, "#968575"),
    "Card case": (None, "#383332"),
    "Card": (None, "#bfb092"),
    "Dial": (None, "#5b6260"),
    "Rag": ("fabric", "#ffffff"),
    "Hair core": ("hair", "#ffffff"),
    "Hair": (None, "#302620"),
    "Hair warm": (None, "#46382d"),
    "Hair light": (None, "#554334"),
}


def linear(color):
    rgb = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in rgb] + [1]


class Pack:
    def __init__(self, path):
        self.g, old = read_glb(path)
        self.skins = self.g["skins"]
        sk = self.skins[0]
        a = self.g["accessors"][sk["inverseBindMatrices"]]
        v = self.g["bufferViews"][a["bufferView"]]
        o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        matrix = np.frombuffer(old, dtype="<f4", count=a["count"] * 16, offset=o).reshape(-1, 16)
        self.blob = bytearray()
        self.views, self.accessors = [], []
        self.nodes = [n for n in self.g["nodes"] if "mesh" not in n]
        assert "mesh" not in self.nodes[-1] and all(j < len(self.nodes) for j in sk["joints"])
        for n in self.nodes:
            n.pop("extras", None)
        self.nodes[0]["name"] = "Kade"
        self.nodes[0]["children"] = [j for j in self.nodes[0]["children"] if j < len(self.nodes)]
        sk["inverseBindMatrices"] = self.access(matrix, "MAT4")
        self.meshes, self.textures, self.images, self.materials, self.animations = [], [], [], [], []
        self.material_id, self.texture_id = {}, {}

    def view(self, data, target=None):
        self.blob.extend(b"\0" * (-len(self.blob) % 4))
        v = {"buffer": 0, "byteOffset": len(self.blob), "byteLength": len(data)}
        if target is not None:
            v["target"] = target
        self.blob.extend(data)
        self.views.append(v)
        return len(self.views) - 1

    def access(self, data, typ, target=None, bound=False):
        component = {"f": 5126, "B": 5121, "H": 5123, "I": 5125}[data.dtype.char]
        d = {"bufferView": self.view(data.tobytes(), target), "componentType": component,
             "count": len(data), "type": typ}
        if bound:
            d.update(min=data.min(axis=0).tolist(), max=data.max(axis=0).tolist())
        self.accessors.append(d)
        return len(self.accessors) - 1

    def material(self, name, directory):
        if name in self.material_id:
            return self.material_id[name]
        texture, color = MAT[name]
        pbr = {"baseColorFactor": linear(color), "metallicFactor": 0, "roughnessFactor": 1}
        if texture:
            if texture not in self.texture_id:
                data = (directory / f"{texture}.png").read_bytes()
                self.images.append({"name": texture, "mimeType": "image/png", "bufferView": self.view(data)})
                self.textures.append({"source": len(self.images) - 1, "sampler": 0})
                self.texture_id[texture] = len(self.textures) - 1
            pbr["baseColorTexture"] = {"index": self.texture_id[texture]}
        self.materials.append({"name": name, "pbrMetallicRoughness": pbr, "doubleSided": name in {
            "Jacket", "Collar", "Shirt", "Trousers", "Rag", "Thread", "Card", "Cord",
        }})
        self.material_id[name] = len(self.materials) - 1
        return self.material_id[name]

    def add_mesh(self, material, rows, data, group):
        attr = {}
        for id_, name, typ in [("p", "POSITION", "VEC3"), ("n", "NORMAL", "VEC3"), ("u", "TEXCOORD_0", "VEC2"),
                               ("w", "WEIGHTS_0", "VEC4"), ("j", "JOINTS_0", "VEC4")]:
            attr[name] = self.access(np.concatenate([data[f"{i}_{id_}"] for i in rows]), typ, 34962, id_ == "p")
        indices, start = [], 0
        for i in rows:
            indices.append(data[f"{i}_i"].astype("uint32") + start)
            start += len(data[f"{i}_p"])
        indices = np.concatenate(indices).astype("uint16" if start <= 65535 else "uint32")
        prim = {"attributes": attr, "indices": self.access(indices, "SCALAR", 34963), "material": material}
        mesh = {"name": str(data[f"{rows[0]}_name"]), "primitives": [prim]}
        names = [k.split("_m_", 1)[1] for k in data.files if k.startswith(f"{rows[0]}_m_")]
        if names:
            mesh["weights"] = [0] * len(names)
            mesh["extras"] = {"targetNames": names}
            prim["targets"] = [{"POSITION": self.access(data[f"{rows[0]}_m_{name}"], "VEC3", 34962, True)}
                               for name in names]
        self.meshes.append(mesh)
        self.nodes[group]["children"].append(len(self.nodes))
        self.nodes.append({"name": mesh["name"], "mesh": len(self.meshes) - 1, "skin": 0})
        return len(indices) // 3

    def add_lod(self, tag, directory):
        data = np.load(directory / f"{tag}.npz")
        batches = {}
        for id_ in [k.split("_", 1)[0] for k in data.files if k.endswith("_name")]:
            name = str(data[f"{id_}_mat"])
            key = (name, any(k.startswith(f"{id_}_m_") for k in data.files))
            batches.setdefault(key, []).append(id_)
        group = len(self.nodes)
        self.nodes[0]["children"].append(group)
        self.nodes.append({"name": tag, "children": [], "extras": {"lod": tag, "initiallyHidden": tag != "near"}})
        triangles = sum(self.add_mesh(self.material(name, directory), ids, data, group)
                        for (name, _), ids in batches.items())
        print(f"{tag}: {triangles:,} triangles, {len(batches)} primitives")

    def motion(self, source):
        moves = json.loads(source.read_text())
        j = {n["name"]: i for i, n in enumerate(self.nodes)}
        for name in ("idle", "walk", "fastWalk", "run"):
            take = moves["takes"][name]
            samples = np.asarray(take["pose"], dtype="<f4").reshape(take["frames"], -1)
            times = np.linspace(0, take["seconds"], take["frames"], dtype="<f4")
            clock = self.access(times, "SCALAR", bound=True)
            anim = {"name": name, "channels": [], "samplers": [], "extras": {"speed": take.get("speed", 0)}}
            for i, bone in enumerate(moves["joints"]):
                stream = samples[:, 1 + i * 4:5 + i * 4].copy()
                for f in range(1, len(stream)):
                    if np.dot(stream[f], stream[f - 1]) < 0:
                        stream[f] *= -1
                anim["channels"].append({"sampler": i, "target": {"node": j[bone], "path": "rotation"}})
                anim["samplers"].append({"input": clock, "output": self.access(stream, "VEC4"), "interpolation": "LINEAR"})
            root = self.nodes[j["Bip01"]]["translation"]
            translation = np.tile(np.asarray(root, dtype="<f4"), (len(samples), 1))
            translation[:, 1] += samples[:, 0]
            anim["channels"].append({"sampler": len(anim["samplers"]), "target": {"node": j["Bip01"], "path": "translation"}})
            anim["samplers"].append({"input": clock, "output": self.access(translation, "VEC3"), "interpolation": "LINEAR"})
            self.animations.append(anim)

    def write(self, output):
        self.blob.extend(b"\0" * (-len(self.blob) % 4))
        self.g.update(asset={"version": "2.0", "generator": "After Kade character builder"}, nodes=self.nodes,
                      accessors=self.accessors, bufferViews=self.views, buffers=[{"byteLength": len(self.blob)}],
                      meshes=self.meshes, materials=self.materials, textures=self.textures, images=self.images,
                      animations=self.animations, samplers=[{"magFilter": 9729, "minFilter": 9987}])
        j = json.dumps(self.g, separators=(",", ":")).encode()
        j += b" " * (-len(j) % 4)
        header = struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(self.blob))
        output.write_bytes(header + struct.pack("<I4s", len(j), b"JSON") + j
                           + struct.pack("<I4s", len(self.blob), b"BIN\0") + self.blob)


if __name__ == "__main__":
    source, directory, output = (Path(p) for p in sys.argv[1:])
    bundle = Pack(source / "vera.glb")
    for lod in ("near", "middle", "far"):
        bundle.add_lod(lod, directory)
    bundle.motion(source / "vera.json")
    bundle.write(output)
