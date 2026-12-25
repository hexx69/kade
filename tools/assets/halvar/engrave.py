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
        "panels": (1024, 1536, 512), "collar": (1536, 1536, 512), "shafts": (1536, 0, 512), "boots": (1536, 0, 512), "leather": (1024, 512, 512), "fittings": (1536, 512, 512),
        "cloak": (0, 1024, 1024), "mantle": (0, 1024, 1024), "shield": (1024, 1024, 512), "sword": (1536, 1024, 512)}


def rgb(value):
    return np.array(tuple(bytes.fromhex(value)))


def plate(name, size):
    y, x = np.mgrid[0:1:complex(size), 0:1:complex(size)]
    rng = np.random.default_rng(58)
    if name == "mail":
        row = y * 55
        column = x * 78 + .5 * (np.floor(row) % 2)
        dx, dy = column % 1 - .5, row % 1 - .5
        ellipse = np.hypot(dx * .85 + .14 * dy * ((np.floor(row) % 2) * 2 - 1), dy * 1.22)
        ring = smooth(.23, .29, ellipse) * smooth(.49, .40, ellipse)
        shine = ring * smooth(.08, -.26, dy)
        group = smooth(-.42, .34, np.sin(x * 22 + y * 4) + .36 * np.cos(y * 22))
        tone = 81 + 27 * group + 62 * ring + 55 * shine
        return Image.fromarray(np.uint8(tone[..., None] * rgb("fffaed") / 255))

    colors = {
        "trousers": ("302823", "a29179"), "boots": ("271e1a", "987450"),
        "fittings": ("533c24", "d2ae6a"), "leather": ("36271e", "a57a51"),
        "panels": ("382720", "a77951"), "collar": ("231c18", "665342"), "cloak": ("59251d", "b96045"),
        "shield": ("46332a", "ae8c63"), "sword": ("382923", "9f8561"),
    }
    dark, light = map(rgb, colors[name])
    tone = np.full_like(x, .66)
    if name in ("boots", "leather", "panels", "collar"):
        edges = np.minimum(y, 1 - y)
        if name == "panels":
            edges = np.minimum(edges, np.minimum(x, 1 - x))
        tone -= .51 * smooth(.04, .009, edges)
        tone += .28 * smooth(.018, .023, edges) * smooth(.062, .042, edges)
        tone -= .26 * smooth(.088, .072, edges) * smooth(.050, .067, edges) * (np.cos(x * 136) > -.18)
    if name in ("boots", "leather", "panels", "collar"):
        taper = np.sin(math.pi * x)**.6
        fold = np.sin(y * 29 + 1.3 * np.sin(x * 7) + x * 3)
        tone -= (.13 * smooth(.58, .91, fold) + .19 * smooth(.94, .99, fold)) * taper
    if name == "panels":
        for u in (.16, .84):
            for v in (.18, .49, .80):
                d = np.hypot(x - u, y - v)
                tone -= .42 * smooth(.041, .027, d)
                tone += .86 * smooth(.024, .016, d) * smooth(v + .02, v - .008, y)
    if name == "trousers":
        for center, slope, length in ((.17, .31, .34), (.46, -.19, .28), (.76, .22, .44)):
            crease = y - center - slope * (x - .5) - .05 * np.sin(x * 6)
            tone -= .44 * np.exp(-(crease / .018)**2 - ((x - .53) / length)**4)
            tone += .13 * np.exp(-((crease - .032) / .020)**2 - ((x - .53) / length)**4)
    if name == "cloak":
        fall = np.cos(x * 44 - (1 - y) * 9) + .53 * np.sin(x * 19 + (1 - y) * 4)
        tone -= .26 * smooth(.17, .39, fall) + .28 * smooth(.96, 1.12, fall)
        tone -= .10 * smooth(.16, .02, y)
    if name == "shield":
        grain = x + .006 * np.sin(y * 13 + x * 19)
        tone -= .34 * smooth(.12, .025, abs((grain * 7 + .4) % 1 - .5))
        tone -= .12 * smooth(.50, .75, np.sin(grain * 128))
        metal = y < .23
        dark = np.where(metal[..., None], rgb("45382b"), dark)
        light = np.where(metal[..., None], rgb("cdb48a"), light)
        spun = .51 + .33 * smooth(.15, .055, y) + .10 * np.sin(x * 2 * math.pi)
        spun -= .32 * smooth(.028, .014, abs(y - .216))
        spun += .26 * smooth(.023, .010, abs(y - .151))
        tone = np.where(metal, spun, tone)
        shaft = (y > .30) & (y < .44)
        dark = np.where(shaft[..., None], rgb("2a1b14"), dark)
        light = np.where(shaft[..., None], rgb("988261"), light)
        tone = np.where(shaft, .34 + .22 * np.cos(x * 90) + .25 * smooth(.33, .30, y), tone)
    if name == "sword":
        tone += .19 * smooth(.18, .035, abs(x - .25))
        light = np.where((y < .62)[..., None], rgb("c1ae8c"), light)
    image = Image.fromarray(np.uint8(dark + (light - dark) * np.clip(tone, 0, 1)[..., None]))
    if name != "fittings":
        draw = ImageDraw.Draw(image)
        for _ in range(230 if name in ("cloak", "shield") else 100):
            px, py = rng.uniform(.02, .97, 2) * size
            length = rng.uniform(4, size * .028)
            vertical = name in ("cloak", "shield", "panels")
            shade = tuple(np.uint8(dark if dark.ndim == 1 else dark[int(py), int(px)]))
            dx, dy = (length * .11, length) if vertical else (length, length * .34)
            draw.line((px, py, px + dx, py + dy), fill=shade, width=max(1, size // 512))
    return image


def head_shape(p):
    x, y, z = p.T
    front = smooth(.079, .126, -y)
    nose = front * np.exp(-((z - 1.587) / .024)**2 - (x / .025)**2)
    x += .011 * nose
    y -= .013 * nose
    chin = front * np.exp(-((z - 1.513) / .042)**2)
    x *= 1 + .105 * chin
    z += .012 * chin
    neck = smooth(1.55, 1.47, z)
    x *= 1 + .14 * neck


def skin(body):
    head = mesh(body, "headnear")
    head_shape(head["p"])
    surface = Surface([head, mesh(body, "armsnear")], 1024)
    values = face_ink(surface, body["eyes_at"])
    x, y, z = surface.pos.T
    mark = z - 1.587 + 1.60 * (x - .045) - .003 * np.sin(z * 575)
    extent = smooth(1.549, 1.566, z) * smooth(1.660, 1.647, z)
    extent *= smooth(.012, .024, x) * smooth(.048, .078, -y)
    scar = extent * np.exp(-(mark / .0022)**2)
    edge = extent * np.exp(-((mark - .0024) / .0016)**2)
    values += scar[:, None] * (rgb("654037") - values) * .79
    values += edge[:, None] * (rgb("d8ada0") - values) * .73
    front = smooth(.059, .106, -y)
    cheeks = smooth(.024, .057, abs(x)) * smooth(1.539, 1.601, z)
    upper = smooth(1.620, 1.675, z) * smooth(1.706, 1.696, z)
    wrinkle = np.maximum(cheeks * smooth(1.642, 1.619, z), upper * smooth(.069, .023, abs(x)))
    finer = noise(surface.pos, .017, 172)
    direction = normalize(np.column_stack((np.ones(len(x)), x * 3, x * -11 + .20)))
    marks = strokes(surface, surface.flow(direction), front * wrinkle * (.3 + .7 * finer), .0021, .011, .00058, 74)
    lid_fold = z - (1.614 + .004 * np.exp(-((abs(x) - .032) / .012)**2))
    hood = front * smooth(.014, .020, abs(x)) * smooth(.057, .044, abs(x))
    hood *= np.exp(-(lid_fold / .0025)**2)
    brow = hood * smooth(.017, .026, abs(x))
    values += (rgb("4a3527") - values) * (.44 * marks + .52 * hood + .10 * brow)[:, None]
    image = pad(surface.image(values, fill=np.median(values, axis=0)), surface.mask, rounds=18)
    texture(OUT, "skin", Image.fromarray(np.uint8(np.clip(image, 0, 255))))


def hair_texture():
    y, x = np.mgrid[0:1:512j, 0:1:512j]
    lean = .016 * np.sin(y * 13 + x * 17) + .012 * np.sin(24 * y - 33 * x)
    channel = x + lean
    macro = .13 * np.sin(channel * 31 + np.sin(y * 9)) + .13 * np.sin(channel * 87)
    fibres = .15 * np.sin(channel * 260 + y * 4) + .09 * np.sin(channel * 437)
    ink = .10 * smooth(.26, .68, np.cos(y * 109 + 10 * np.cos(x * 37)))
    comb = np.clip(.53 + macro + fibres - ink, 0, 1)
    shadow = rgb("28231c")
    highlight = rgb("cbbb9f")
    tone = shadow + comb[..., None] * (highlight - shadow)
    return Image.fromarray(np.uint8(tone))


def scalp(head, joint, lod):
    p, n, i = (head[a] for a in ("p", "n", "i"))
    centre = p[i].mean(axis=1)
    x, y, z = centre.T
    phi = np.arctan2(x, -y - .006)
    recede = np.interp(abs(phi), (0, .45, .93, 1.37, 2.0, 3.15), (1.684, 1.674, 1.663, 1.640, 1.545, 1.535))
    recede += .002 * np.sin(phi * 16 + 1) + .007 * np.sin(phi * 2)
    top = (z > recede) & ((abs(x) < .081) | (z > 1.645))
    front = (y < -.038) & (abs(x) < .079)
    beard_top = 1.548 + .86 * np.maximum(0, abs(x) - .019) + .003 * np.sin(x * 239)
    beard_low = 1.494 + 6.3 * x * x + .008 * np.sin(x * 236)
    beard = front & (z < beard_top) & (z > beard_low)
    beard |= front & (z < 1.569 - .36 * abs(x)) & (z > 1.553 - .12 * abs(x)) & (y < -.092)
    face = i[top | beard]
    ids, remap = np.unique(face, return_inverse=True)
    core = p[ids].copy()
    bx, by, bz = core.T
    lower = smooth(1.56, 1.489, bz) * smooth(.078, .020, abs(bx))
    core += n[ids] * (.004 + .007 * lower[:, None])
    core[:, 2] -= lower * .004
    core[:, 1] -= lower * .008
    points, faces = [core], [remap.reshape(-1, 3)]
    theta = np.arctan2(core[:, 0], -core[:, 1] - .004)
    flow = .49 + core[:, 0] * 5.1 + .043 * np.sin(34 * core[:, 2] + 91 * core[:, 0])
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
        length = rng.uniform(.009, .026) if beard_lock else rng.uniform(.045, .108)
        width = rng.uniform(.0011, .0030) if beard_lock else rng.uniform(.0007, .0037)
        spread = rng.uniform(.08, .39)
        direction = np.array((np.sign(a[0]) * spread, -.30 if beard_lock else .37,
                              rng.uniform(-.93, -.62) if beard_lock else -.48))
        across = np.cross(direction, normal)
        across /= max(np.linalg.norm(across), .001)
        bend = rng.uniform(.002, .008) if beard_lock else rng.uniform(.004, .015)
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
        if name not in ("skirt", "shafts", "mantle"):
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
