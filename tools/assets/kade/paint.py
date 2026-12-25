"""Bake Kade's ink maps and assemble the skinned meshes at each detail level."""
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

import design
import hair
from ink import Surface, cloth, mips, noise, normalize, pad, sculpt, smooth, strokes

LEVELS = ("near", "middle", "far")
PALETTES = {
    "jacket": ("211916", "524237", "725d4e", "a48971"),
    "shirt": ("1d1918", "393030", "51413a", "756355"),
    "trousers": ("24221c", "42382f", "615142", "927c64"),
    "boots": ("1c1614", "44342b", "6e5240", "97765c"),
    "rag": ("351615", "783026", "ad4738", "c9765e"),
}
SWATCHES = {
    "Belt": "#32271e", "Metal": "#9c876e", "Cord": "#3a3025", "Card": "#c1a47b",
    "Lace": "#978066", "Watch": "#524b44", "Teeth": "#bba48c",
}


def rgb(hex_):
    return np.array([int(hex_[i:i + 2], 16) for i in (0, 2, 4)])


def texture(out, name, image):
    image.save(out / f"{name}.png")
    for i, level in enumerate(mips(image)):
        level.save(out / "mips" / f"{name}-{i}.png")


def mesh(data, prefix):
    return {k: data[f"{prefix}_{k}"] for k in ("p", "n", "u", "i", "j", "w", "ao")
            if f"{prefix}_{k}" in data}


def bake_cloth(name, row, size, maps=(None, None), details=()):
    print(f"Baking {name}", flush=True)
    surface = Surface([row], size)
    palette = list(zip((0, .28, .55, .78), map(rgb, PALETTES[name])))
    folds = getattr(design, name.upper(), None) if details else None
    relief = design.fold_ink(surface.pos, surface.nor, folds) if folds else None
    value = cloth(surface, {0: (None, None) if relief is not None else maps},
                  palette, grain=.74, lines=.42, folds=relief)
    if name == "boots":
        x, y, z = surface.pos.T
        side = smooth(.16, .56, np.abs(surface.nor[:, 0]) + np.abs(surface.nor[:, 1]) * .3)
        height = np.where(y < -.105, .021 + .14 * (-y - .105), .017)
        sole = smooth(.015, -.007, z - height)
        welt = np.exp(-((z - height) / .0035)**2) * side
        stitch = np.exp(-((z - height - .007) / .0022)**2) * side
        stitch *= smooth(.15, .65, np.sin(1140 * y + 880 * np.abs(x)))
        value += (rgb("312620") - value) * (sole * .79)[:, None]
        value += (rgb("1e1815") - value) * (welt * .82)[:, None]
        value += (rgb("ba9975") - value) * (stitch * .72)[:, None]
    if details:
        dark, light = design.seams(surface.pos, surface.nor, details)
        value += (palette[-1][1] - value) * (light * .54)[:, None]
        value += (palette[0][1] - value) * (dark * .90)[:, None]
    pixels = pad(surface.image(value, fill=np.median(value, axis=0)), surface.mask, rounds=18)
    return Image.fromarray(np.uint8(np.clip(pixels, 0, 255)))


def face_ink(surface, eye, weathered=False):
    x, y, z = surface.pos.T
    nx, ny, nz = surface.nor.T
    ex, _, ez = eye[0]
    front = smooth(.20, .64, -ny) * smooth(.062, .098, -y)
    offset = abs(x) - ex
    h = z - ez
    side = np.sign(x)

    def line(distance, width):
        return smooth(width, width * .30, abs(distance))

    span = smooth(.024, .015, abs(offset))
    arch = 1 - np.clip((offset / .019)**2, 0, 1)
    lid = front * span * line(h - .004 * arch + .123 * offset, .00145)
    lid *= smooth(.105, .117, -y)
    lower = front * span * line(h + .011 + .003 * arch + .12 * offset, .0011)
    brow_arch = h - .015 + .24 * offset + 7 * offset**2 + .0031 * side
    brow = front * smooth(.026, .017, abs(offset)) * line(brow_arch, .0043)
    brow *= .78 + .22 * np.cos(2250 * offset + brow_arch * 1650)

    tired = front * span * smooth(.025, .010, abs(h + .015 + 4 * offset**2))
    cheek = front * np.exp(-((abs(x) - .045 - (h + .042) * .38) / .015)**2
                           - ((h + .047) / .029)**2)
    jaw = smooth(-.128, -.108, h) * smooth(-.044, -.065, h) * smooth(.048, .089, -y)
    shade = .66 * (1 - surface.open) + .16 * (1 - nz) + .13 * tired + .15 * cheek
    shade += .055 * smooth(.17, .82, nx) + .070 * jaw
    light, middle, dark = map(rgb, ("cfaa86", "b18b72", "7f5e4d"))
    value = light + (middle - light) * smooth(.268, .325, shade)[:, None]
    value += (dark - value) * smooth(.49, .59, shade)[:, None]

    direction = normalize(np.column_stack((np.ones(len(x)), x * 2, -x * 11 + .34)))
    flow = surface.flow(direction)
    facial = smooth(1.467, 1.535, z) * (surface.piece == 0)
    shadow_side = smooth(.24, .47, shade) * smooth(.15, .60, nx * .76 - nz * .5)
    hatch = strokes(surface, flow, facial * shadow_side, .0029, .009, .00055, 22, scale=1)
    whiskers = np.maximum(jaw * smooth(.062, .040, abs(x)),
                          front * smooth(.033, .018, abs(x)) * line(h + .068, .012))
    beard = strokes(surface, flow, whiskers * (.45 + .55 * noise(surface.pos, .020, 42)),
                    .00285, .0020, .00048, 80, angle=1.18, scale=1)
    fold = h - .039 - .006 * (x / .05)**2 + .0015 * np.sin(x * 110)
    wrinkles = (line(fold, .0012) + .56 * line(fold - .011, .00092))
    wrinkles *= front * smooth(.058, .014, abs(x)) * smooth(.27, .46, shade)
    lip = h + .081 + .0016 * np.tanh(x / .009) - 2.2 * x**2
    mouth = front * smooth(.029, .020, abs(x)) * line(lip, .00155)
    lip_plane = front * smooth(.026, .013, abs(x)) * line(lip + .0040, .0048)
    inside = smooth(.105, .079, -y) * smooth(.021, .012, abs(x)) * line(lip, .016)
    mouth = np.maximum(mouth, inside)
    nostril = line(h + .053 + .19 * (abs(x) - .012), .0019)
    nostril *= smooth(.006, .002, abs(abs(x) - .012)) * smooth(.111, .124, -y)
    if weathered:
        mouth *= .70
        beard *= .12
    value += (rgb("996b59") - value) * (.48 * lip_plane)[:, None]
    ink = np.clip(.64 * hatch + .82 * beard + .89 * brow + .76 * lid + .16 * lower
                  + .81 * nostril + .71 * mouth + .64 * wrinkles, 0, 1)
    return value + (rgb("33251e") - value) * ink[:, None]


def bake_skin(out, data):
    print("Baking skin", flush=True)
    surface = Surface([rest_face(data, "headnear"), mesh(data, "armsnear")], 3584, dtype=np.float32)
    values = face_ink(surface, data["eyes_at"])
    image = pad(surface.image(values, fill=np.median(values, axis=0)), surface.mask, rounds=24)
    del surface, values
    texture(out, "skin", Image.fromarray(np.uint8(np.clip(image, 0, 255))))


def bake_eyes(out):
    size = 128
    y, x = np.mgrid[-1:1:complex(size), -1:1:complex(size)]
    radius = np.hypot(x + .02, y + .03)
    iris = smooth(.43, .37, radius)
    pupil = smooth(.22, .18, radius)
    fibres = .5 + .5 * np.cos(37 * np.arctan2(y, x) + 9 * radius)
    value = rgb("bca891") + (rgb("705136") - rgb("bca891")) * iris[..., None]
    value += (fibres * iris * 14)[..., None]
    value += (rgb("1b1714") - value) * pupil[..., None]
    value += (rgb("fff5df") - value) * smooth(.072, .055, np.hypot(x + .12, y + .14))[..., None]
    texture(out, "eyes", Image.fromarray(value.astype(np.uint8)))


def bake_hair(out):
    # Long engraved channels on each lock and short marks in the scalp's dark gaps.
    y, x = np.mgrid[:512, :512] / 512
    channel = (x * 12) % 1
    gloss = smooth(.065, .43, channel) * smooth(.92, .62, channel)
    grooves = smooth(.78, .99, np.cos(channel * 52 + .34 * np.sin(y * 21)))
    sheen = .14 + .59 * gloss + .10 * np.sin(10 * y + np.floor(x * 12)) - .20 * grooves
    tint = rgb("251812") + (rgb("94704b") - rgb("251812")) * np.clip(sheen, 0, 1)[..., None]
    atlas = Image.new("RGB", (1024, 512), "#30221a")
    atlas.paste(Image.fromarray(tint.astype(np.uint8)), (0, 0))
    draw = ImageDraw.Draw(atlas)
    rng = np.random.default_rng(68)
    for row in range(17):
        for column in range(17):
            size = rng.uniform(20, 40)
            height = size * rng.uniform(.63, 1.08)
            x = 511 + ((column + .45 * (row % 2)) * 29 + rng.uniform(-11, 11)) % 450
            y = (row * 32 + rng.uniform(-12, 12)) % 512
            turn = rng.uniform(24, 170)
            for shift in (0, 450):
                left = x + shift
                if left >= 1023:
                    continue
                box = (left, y, left + size, y + height)
                draw.arc(box, turn, turn + 242, fill="#1d1410", width=5)
                draw.arc((left + 2, y + 2, left + size - 1, y + height - 1),
                         turn + 11, turn + 194, fill="#78583e", width=2)
                draw.arc((left + 6, y + 5, left + size - 6, y + height - 6),
                         turn + 20, turn + 170, fill="#55402f", width=2)
    texture(out, "hair", atlas)


def assembled_hair(data):
    near = mesh(data, "headnear")
    scalp = hair.Scalp(near["p"], near["i"])
    joint = list(data["joints"]).index("Bip01_Head")
    for lod, count, steps, edge in zip(LEVELS, (92, 20, 0), (9, 7, 0), (13, 6, 0)):
        head = mesh(data, "head" + lod)
        p, n, u, i = hair.cap(head["p"], head["n"], head["i"])
        if count:
            cp, cn, cu, ci = hair.sculpted_curls(scalp, count, steps, edge)
            i = np.concatenate((i, ci + len(p)))
            p, n, u = np.concatenate((p, cp)), np.concatenate((n, cn)), np.concatenate((u, cu * (.5, 1)))
        j = np.zeros((len(p), 4), np.uint8)
        w = np.zeros((len(p), 4), np.float32)
        j[:, 0], w[:, 0] = joint, 1
        yield dict(p=p, n=n, u=u, i=i, j=j, w=w)


def transform_uv(row, rect, size):
    x, y, w, h = rect
    row["u"] = (np.clip(row["u"], 0, 1) * (w - 1, h - 1) + (x + .5, size - y - h + .5)) / size


def rest_face(data, key):
    row = mesh(data, key)
    p = row["p"]
    if key + "_m" in data:
        names = list(data["shape_names"])
        p = p + .070 * data[key + "_m"][names.index("JawOpen")]
    return sculpt({**row, "p": p}, lambda points: face_planes(points, data["eyes_at"][0, 2]))


def face_planes(p, eye_height):
    x, y, z = p.T
    front = smooth(.063, .108, -y)
    mouth = front * np.exp(-((z - (eye_height - .081)) / .020)**2)
    corner = np.exp(-((abs(x) - .024) / .009)**2)
    p[:, 2] += mouth * corner * np.where(x > 0, .0029, -.0013)
    cheek = front * np.exp(-((z - (eye_height - .046)) / .029)**2 - ((abs(x) - .042) / .014)**2)
    p[:, 1] -= cheek * np.where(x > 0, .0034, .0017)
    jaw = front * np.exp(-((z - 1.519) / .027)**2)
    p[:, 0] *= 1 - .066 * jaw
    p[:, 2] -= .0035 * jaw * np.exp(-(x / .034)**2)
    nose = front * np.exp(-((z - 1.577) / .023)**2 - (x / .021)**2)
    p[:, 1] -= .0046 * nose
    p[:, 0] += .0015 * nose
    ridge = front * np.exp(-((z - 1.639 + .0021 * np.sign(x)) / .007)**2
                           - ((abs(x) - .032) / .022)**2)
    p[:, 1] -= ridge * np.where(x > 0, .0037, .0021)
    return p


def lighten_boot_toes(row):
    p = row["p"].copy()
    x, y, z = p.T
    toe = smooth(.112, .216, -y)
    # Keep the ball, heel, and bottom of the sole in the existing contact plane.
    upper = smooth(-.018, .051, z)
    x -= (x - np.sign(x) * .118) * toe * .15
    z -= toe * upper * .012
    return {**row, "p": p}


def run(root, out):
    (out / "mips").mkdir(parents=True, exist_ok=True)
    data = np.load(out / "body.npz")
    spec = json.loads((root / "pieces.json").read_text())
    specs = {p["name"]: p for p in spec["pieces"]}
    wardrobe = Image.new("RGB", (2048, 2048), "#48382d")
    slots = {"jacket": (0, 0, 1024, 1024), "trousers": (1024, 0, 1024, 1024),
             "shirt": (0, 1024, 512, 512), "rag": (512, 1024, 512, 512),
             "cuff": (1024, 1024, 256, 256)}
    for name in ("jacket", "trousers", "shirt", "boots", "rag"):
        prefix = "prop_Rag_7_near" if name == "rag" else f"piece_{name}_0_near"
        maps = specs.get(name, {}).get("maps", {})
        # Boot panel construction and cargo seams also live in the source maps.
        plates = tuple(Image.open(root / maps[k]).convert("RGB").resize((1024, 1024)) if k in maps else None
                       for k in ("normal", "colour"))
        details = getattr(design, name.upper() + "_SEAMS", ())
        size = slots[name][2] if name in slots else 1024
        image = bake_cloth(name, mesh(data, prefix), size, plates, details)
        if name == "boots":
            texture(out, "boots", image)
        else:
            wardrobe.paste(image, slots[name][:2])
    wardrobe.paste(bake_cloth("jacket", mesh(data, "piece_jacket_1_near"), 256), slots["cuff"][:2])
    draw = ImageDraw.Draw(wardrobe)
    for k, (name, color) in enumerate(SWATCHES.items()):
        slots[name] = (k * 128, 1664, 128, 128)
        x, y, w, h = slots[name]
        draw.rectangle((x, y, x + w - 1, y + h - 1), fill=color)
        if name == "Card":
            draw.rectangle((x + 10, y + 10, x + 117, y + 117), outline="#5f4b3e", width=4)
            draw.rectangle((x + 40, y + 27, x + 88, y + 69), outline="#655044", width=4)
            draw.line((x + 45, y + 61, x + 74, y + 35, x + 81, y + 59), fill="#655044", width=5)
            for length, height in ((69, 84), (47, 95), (57, 105)):
                draw.line((x + 26, y + height, x + 26 + length, y + height), fill="#776252", width=3)
    texture(out, "wardrobe", wardrobe)
    bake_skin(out, data)
    bake_eyes(out)
    bake_hair(out)

    for lod, curls in zip(LEVELS, assembled_hair(data)):
        rows = {}
        def add(name, material, row, morph=None):
            k = str(len([k for k in rows if k.endswith("_name")]))
            rows[f"{k}_name"], rows[f"{k}_mat"] = name, material
            for attr in ("p", "n", "u", "i", "j", "w"):
                a = row[attr]
                if attr in ("p", "n"):
                    a = a[:, [0, 2, 1]] * (1, 1, -1)
                if attr == "u":
                    a = a * (1, -1) + (0, 1)
                dtype = {"j": "uint8", "i": "uint32"}.get(attr, "float32")
                rows[f"{k}_{attr}"] = a.astype(dtype)
            if morph is not None:
                for key, displacement in zip(data["shape_names"], morph):
                    rows[f"{k}_m_{key}"] = np.float32(displacement[:, [0, 2, 1]] * (1, 1, -1))

        head = "head" + lod
        add("Head", "Skin", rest_face(data, head),
            data[head + "_m"] if head + "_m" in data else None)
        add("Hands", "Skin", mesh(data, "arms" + lod))
        add("Curls", "Hair", curls)
        if lod != "far":
            add("Eyes", "Eyes", mesh(data, "eyes"))
        if lod == "near":
            teeth = mesh(data, "teeth")
            transform_uv(teeth, slots["Teeth"], 2048)
            add("Teeth", "Wardrobe", teeth)
        for key in data.files:
            if not key.endswith(f"_{lod}_p") or not key.startswith(("piece_", "prop_")):
                continue
            kind, name, index, _ = key[:-2].split("_")
            row = mesh(data, key[:-2])
            if name == "boots":
                add(name, "Boots", lighten_boot_toes(row))
            else:
                slot = "cuff" if name == "jacket" and index != "0" else ("rag" if name == "Rag" else name)
                transform_uv(row, slots[slot], 2048)
                add(name, "Wardrobe", row)
        budget = dict(zip(LEVELS, (65000, 22000, 5000)))[lod]
        triangles = sum(len(v) for k, v in rows.items() if k.endswith("_i"))
        if triangles > budget:
            raise ValueError(f"{lod}: {triangles} triangles exceeds {budget}")
        np.savez_compressed(out / f"{lod}.npz", **rows)


if __name__ == "__main__":
    run(*(Path(arg) for arg in sys.argv[1:]))
