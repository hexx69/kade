"""Draw Halvar's tones and pack the fitted pieces with Kade's Bip01 bind."""
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path.cwd()
KADE = ROOT / "../kade2"
sys.path.insert(0, str(KADE))
from ink import Surface, noise, normalize, pad, smooth, strokes
from pack import MAT, Pack
from paint import face_ink, mesh, texture

OUT = ROOT / "out"
SLOT = {"mail": (0, 0, 1024), "skirt": (0, 0, 1024), "trousers": (1024, 0, 512),
        "boots": (1536, 0, 512), "leather": (1024, 512, 512), "fittings": (1536, 512, 512),
        "cloak": (0, 1024, 1024), "shield": (1024, 1024, 512), "sword": (1536, 1024, 512)}


def rgb(value):
    return np.array(tuple(bytes.fromhex(value)))


def plate(name, size):
    y, x = np.mgrid[0:1:complex(size), 0:1:complex(size)]
    rng = np.random.default_rng(58)
    if name == "mail":
        row = y * 91
        column = x * 109 + .5 * (np.floor(row) % 2)
        dx, dy = column % 1 - .5, row % 1 - .5
        ellipse = np.hypot(dx * .78 + .17 * dy * ((np.floor(row) % 2) * 2 - 1), dy * 1.2)
        lip = np.exp(-((ellipse - .35) / .076)**2)
        tone = 65 + 75 * lip + 39 * lip * (dy < -.13)
        tone += 12 * np.sin(x * 133 + y * 62)
        return Image.fromarray(np.uint8(np.clip(tone[..., None] * rgb("f2ede1") / 255, 0, 255)))

    colors = {"trousers": ("3d2e23", "907d69"), "boots": ("271f18", "7d5941"),
              "fittings": ("463125", "b49157"), "leather": ("3c2b21", "8d6950"),
              "cloak": ("531e16", "ab583e"), "shield": ("423129", "8c694a"),
              "sword": ("382923", "826450")}
    dark, light = map(rgb, colors[name])
    freq = 70 if name == "cloak" else 125
    folds = .43 + .18 * np.sin(freq * x + 8 * np.sin(y * 7)) + .10 * np.sin(x * 18 + y * 15)
    grain = .035 * np.sin(1630 * x + y * 125 + 3 * np.sin(10 * y))
    if name == "cloak":
        folds += .12 * np.sin(x * 52 - y * 13) + .10 * np.sin(y * 31 + x * 45)
        folds -= .18 * np.exp(-((y - .92) / .08)**2)
    if name in ("leather", "boots"):
        # Extract short engraved creases from the CC0 scan; keep the drawn palette.
        photo = np.asarray(Image.open(KADE / "packs/fabric_leather_02/diff.jpg")
                           .convert("L").resize((size, size)), dtype=np.float32) / 255
        grooves = photo - .5 * (np.roll(photo, 2, axis=0) + np.roll(photo, -2, axis=0))
        grain += .18 * np.tanh(grooves * 11)
    if name == "leather":
        folds += .21 * np.exp(-((abs(y - .5) - .40) / .015)**2)
        folds -= .19 * (np.sin(x * 300) > -.2) * np.exp(-((abs(y - .5) - .34) / .009)**2)
    if name == "fittings":
        folds += .2 + .12 * np.sin(x * 22 + y * 20)
    if name == "shield":
        folds = .51 + .13 * np.sin(x * 155 + 2 * np.sin(y * 14))
        folds -= .41 * np.exp(-((x * 6 + .4) % 1 - .5)**2 / .0008)
        folds += .10 * np.sin(x * 632 + 3 * np.sin(y * 41))
        metal = (1 - y) > .51
        dark = np.where(metal[..., None], rgb("35312e"), dark)
        light = np.where(metal[..., None], rgb("b5a691"), light)
        folds += metal * (.13 + .13 * np.cos(y * 23))
    if name == "sword":
        metal = (1 - y) > .38
        dark = np.where(metal[..., None], rgb("514130"), dark)
        light = np.where(metal[..., None], rgb("b89d76"), light)
        folds += (metal * .26 + .19 * np.exp(-((x - .25) / .09)**2))
    tone = np.clip(folds + grain, 0, 1)
    image = Image.fromarray(np.uint8(dark + (light - dark) * tone[..., None]))
    if name in ("cloak", "shield", "leather", "sword"):
        draw = ImageDraw.Draw(image)
        for _ in range(185 if name == "cloak" else 68):
            x, y = rng.uniform(.03, .97, 2) * size
            length = rng.uniform(3, size * .05)
            dx = length * (.15 if name == "cloak" else .75)
            shade = "#4b241c" if name == "cloak" else "#3a2a22"
            draw.line((x, y, x + dx, y + length), fill=shade, width=max(1, size // 768))
    return image


def head_shape(p):
    x, y, z = p.T
    front = smooth(.079, .126, -y)
    nose = front * np.exp(-((z - 1.587) / .024)**2 - (x / .025)**2)
    x += .0084 * nose
    y -= .0092 * nose
    chin = front * np.exp(-((z - 1.513) / .042)**2)
    x *= 1 + .105 * chin
    z -= .007 * chin


def skin(body):
    surface = Surface([mesh(body, "headnear"), mesh(body, "armsnear")], 1024)
    values = face_ink(surface, body["eyes_at"])
    x, y, z = surface.pos.T
    mark = z - 1.577 - .90 * (x - .045) - .003 * np.sin(z * 575)
    extent = smooth(1.539, 1.550, z) * smooth(1.660, 1.647, z)
    extent *= smooth(.021, .046, x) * smooth(.064, .093, -y)
    scar = extent * np.exp(-(mark / .0022)**2)
    edge = extent * np.exp(-((mark - .0024) / .0016)**2)
    values += scar[:, None] * (rgb("825344") - values) * .79
    values += edge[:, None] * (rgb("d8ada0") - values) * .73
    front = smooth(.059, .106, -y)
    cheeks = smooth(.024, .057, abs(x)) * smooth(1.539, 1.601, z)
    upper = smooth(1.620, 1.675, z) * smooth(1.706, 1.696, z)
    wrinkle = np.maximum(cheeks * smooth(1.642, 1.619, z), upper * smooth(.069, .023, abs(x)))
    finer = noise(surface.pos, .017, 172)
    direction = normalize(np.column_stack((np.ones(len(x)), x * 3, x * -11 + .20)))
    marks = strokes(surface, surface.flow(direction), front * wrinkle * (.3 + .7 * finer), .0021, .011, .00058, 74)
    values += (rgb("654b38") - values) * (.37 * marks)[:, None]
    image = pad(surface.image(values, fill=np.median(values, axis=0)), surface.mask, rounds=18)
    texture(OUT, "skin", Image.fromarray(np.uint8(np.clip(image, 0, 255))))


def hair_texture():
    y, x = np.mgrid[0:1:512j, 0:1:512j]
    lean = .016 * np.sin(y * 13 + x * 17) + .012 * np.sin(24 * y - 33 * x)
    channel = x + lean
    macro = .09 * np.sin(channel * 31 + np.sin(y * 9)) + .11 * np.sin(channel * 87)
    fibres = .09 * np.sin(channel * 260 + y * 4) + .09 * np.sin(channel * 480)
    ink = .10 * smooth(.26, .68, np.cos(y * 109 + 10 * np.cos(x * 37)))
    comb = np.clip(.53 + macro + fibres - ink, 0, 1)
    tone = rgb("40332b") + comb[..., None] * (rgb("c6b79c") - rgb("40332b"))
    return Image.fromarray(np.uint8(tone))


def scalp(head, joint, lod):
    p, n, i = (head[a] for a in ("p", "n", "i"))
    centre = p[i].mean(axis=1)
    x, y, z = centre.T
    phi = np.arctan2(x, -y - .006)
    recede = np.interp(abs(phi), (0, .45, .93, 1.37, 2.0, 3.15), (1.684, 1.674, 1.663, 1.640, 1.545, 1.535))
    recede += .004 * np.sin(phi * 16 + 1) + .008 * np.sin(phi * 2)
    top = (z > recede) & ((abs(x) < .081) | (z > 1.645))
    front = (y < -.038) & (abs(x) < .079)
    beard_top = 1.548 + .86 * np.maximum(0, abs(x) - .019) + .003 * np.sin(x * 239)
    beard_low = 1.459 + 7.4 * x * x
    beard = front & (z < beard_top) & (z > beard_low)
    beard |= front & (z < 1.569 - .36 * abs(x)) & (z > 1.553 - .12 * abs(x)) & (y < -.092)
    face = i[top | beard]
    ids, remap = np.unique(face, return_inverse=True)
    core = p[ids].copy()
    bx, by, bz = core.T
    lower = smooth(1.56, 1.489, bz) * smooth(.078, .020, abs(bx))
    core += n[ids] * (.003 + .012 * lower[:, None])
    core[:, 2] -= lower * .011
    core[:, 1] -= lower * .008
    points, faces = [core], [remap.reshape(-1, 3)]
    theta = np.arctan2(core[:, 0], -core[:, 1] - .004)
    flow = .54 + core[:, 0] * 4.3 + .16 * np.sin(8 * core[:, 2] + 24 * core[:, 0])
    wrap = .5 + theta / (2 * math.pi)
    uv = [np.stack((np.where(core[:, 2] < 1.57, flow, wrap), (core[:, 2] - 1.43) * 3), 1)]
    rng = np.random.default_rng(1428)
    picks = []
    for mask, count in ((top, (360, 85, 2)[lod]), (beard, (350, 76, 1)[lod])):
        triangles = i[mask]
        if len(triangles):
            area = np.linalg.norm(np.cross(p[triangles[:, 1]] - p[triangles[:, 0]], p[triangles[:, 2]] - p[triangles[:, 0]]), axis=1)
            picks.extend(rng.choice(np.flatnonzero(mask), count, p=area / area.sum()))
    steps = (8, 4, 3)[lod]
    offset = len(core)
    for idx in picks:
        tri = i[idx]
        weights = rng.dirichlet([1, 1, 1])
        a = weights @ p[tri]
        normal = weights @ n[tri]
        beard_lock = beard[idx]
        length = rng.uniform(.015, .047) if beard_lock else rng.uniform(.040, .096)
        width = rng.uniform(.0008, .0029) if beard_lock else rng.uniform(.0014, .006)
        direction = np.array((np.sign(a[0]) * rng.uniform(.07, .25), -.12 if beard_lock else .37, -.87 if beard_lock else -.48))
        across = np.cross(direction, normal)
        across /= max(np.linalg.norm(across), .001)
        bend = rng.uniform(.002, .007) if beard_lock else rng.uniform(.004, .015)
        phase = rng.uniform(0, 6.28)
        u0 = rng.uniform(.02, .90)
        path, coords, indices = [], [], []
        for k in range(steps + 1):
            t = k / steps
            wave = math.sin(t * 8 + phase) - math.sin(phase)
            lift = math.sin(t * 2.80) * (bend if beard_lock else .018 + bend)
            along = a + normal * (.004 + lift) + direction * length * t + across * bend * .55 * wave
            for j in (-1, 1):
                path.append(along + across * j * width * (1.03 - .98 * t**2))
                coords.append((u0 + j * .009, t))
            if k:
                v = offset + k * 2
                indices.extend(((v - 2, v - 1, v), (v - 1, v + 1, v)))
        points.append(np.array(path))
        uv.append(np.array(coords))
        faces.append(np.array(indices))
        offset += len(path)
    p, i, u = np.concatenate(points), np.concatenate(faces), np.concatenate(uv)
    normal = np.zeros_like(p)
    vec = np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]])
    for k in range(3):
        np.add.at(normal, i[:, k], vec)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    j, w = np.zeros((len(p), 4), np.uint8), np.zeros((len(p), 4), np.float32)
    j[:, 0], w[:, 0] = joint, 1
    return dict(p=p, n=normal, i=i, u=u, j=j, w=w)


class HalvarPack(Pack):
    def __init__(self, path):
        super().__init__(path)
        self.nodes[0]["name"] = "Halvar"

    def material(self, name, directory):
        index = super().material(name, directory)
        if name in ("Wardrobe", "Cloak", "Shield", "Sword", "Locks"):
            self.materials[index]["doubleSided"] = True
        return index

    def attach(self, bone, name, point, body):
        joint_names = list(body["joints"])
        index = joint_names.index("Bip01_" + bone)
        local = np.linalg.inv(body["bind"][index]) @ np.array((*point, 1))
        parent = next(node for node in self.nodes if node["name"] == joint_names[index])
        parent.setdefault("children", []).append(len(self.nodes))
        self.nodes.append({"name": name, "translation": local[:3].tolist()})


def run():
    OUT.mkdir(exist_ok=True)
    (OUT / "mips").mkdir(exist_ok=True)
    body = np.load(KADE / "out/body.npz")
    pieces = np.load(OUT / "tailored.npz")
    atlas = Image.new("RGB", (2048, 2048), "#573d2e")
    for name, (x, y, size) in SLOT.items():
        if name != "skirt":
            atlas.paste(plate(name, size), (x, y))
    texture(OUT, "wardrobe", atlas)
    texture(OUT, "locks", hair_texture())
    skin(body)
    from paint import bake_eyes
    bake_eyes(OUT)
    for lod_index, lod in enumerate(("near", "middle", "far")):
        rows = {}

        def add(name, material, row, maps=(), morph=None):
            key = str(len([key for key in rows if key.endswith("_name")]))
            rows[key + "_name"], rows[key + "_mat"] = name, material
            for attr in "pnuijw":
                value = row[attr]
                if attr in "pn":
                    value = value[:, [0, 2, 1]] * (1, 1, -1)
                if attr == "u":
                    value = value * (1, -1) + (0, 1)
                    if maps:
                        x, y, size = maps
                        value = (value * (size - 4) + (x + 2, y + 2)) / 2048
                rows[f"{key}_{attr}"] = value.astype({"j": "uint8", "i": "uint32"}.get(attr, "float32"))
            if morph is not None:
                for name, delta in morph.items():
                    rows[f"{key}_m_{name}"] = np.float32(delta[:, [0, 2, 1]] * (1, 1, -1))

        key = "head" + lod
        head = mesh(body, key)
        head["p"] = head["p"].copy()
        head_shape(head["p"])
        morph = dict(zip(body["shape_names"], body[key + "_m"])) if key + "_m" in body else None
        add("Head", "Skin", head, morph=morph)
        arms = mesh(body, "arms" + lod)
        arms["i"] = arms["i"][np.abs(arms["p"][arms["i"], 0].mean(1)) > .495]
        add("Hands", "Skin", arms)
        add("Locks", "Locks", scalp(head, list(body["joints"]).index("Bip01_Head"), lod_index))
        if lod != "far":
            add("Eyes", "Eyes", mesh(body, "eyes"))
        for part in SLOT:
            row = mesh(pieces, f"{part}_{lod}")
            material = part.capitalize() if part in ("cloak", "shield", "sword") else "Wardrobe"
            morph = None
            if part == "cloak":
                y, z = row["p"][:, 1:].T
                hem = smooth(1.28, .62, z) * smooth(.08, .29, y)
                sway = np.zeros_like(row["p"])
                sway[:, 0] = .035 * hem
                under_shield = smooth(.33, .20, abs(row["p"][:, 0] + .027)) * smooth(.79, .96, z)
                sway[:, 1] = .153 * hem * (1 - under_shield)
                sway[:, 2] = .06 * hem
                morph = {"CloakLift": sway}
            if part == "sword":
                add("Scabbard", "Wardrobe", mesh(pieces, f"sheath_{lod}"), SLOT["sword"])
            add(part.capitalize(), material, row, SLOT[part], morph)
        budget = (65000, 22000, 5000)[lod_index]
        count = sum(len(v) for k, v in rows.items() if k.endswith("_i"))
        if count > budget:
            raise ValueError(f"{lod}: {count} triangles exceeds {budget}")
        np.savez_compressed(OUT / f"{lod}.npz", **rows)

    MAT.update({n: ("wardrobe", "#ffffff") for n in ("Cloak", "Shield", "Sword")})
    MAT["Locks"] = ("locks", "#ffffff")
    pack = HalvarPack(KADE / "inputs/vera.glb")
    for lod in ("near", "middle", "far"):
        pack.add_lod(lod, OUT)
    pack.attach("Spine2", "ShieldBack", (-.027, 1.182, -.211), body)
    pack.attach("Pelvis", "SwordHip", (-.217, 1.062, .092), body)
    pack.attach("R_Hand", "SwordHand", (-.557, 1.039, .078), body)
    pack.attach("L_Hand", "ShieldHand", (.556, 1.039, .078), body)
    pack.motion(KADE / "inputs/vera.json")
    pack.write(OUT / "halvar-raw.glb")


if __name__ == "__main__":
    run()
