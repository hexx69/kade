"""Bake original artwork and scan-backed wear. Run from the repository root."""
import json
import math
from pathlib import Path
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

ART = Path(__file__).with_name("art")
OUT = Path("public/yard/dirt")
SCAN = OUT.parent / "tex"
FONT = Path("/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf")
if not FONT.exists():
    FONT = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
RNG = random.Random(602426)
NRNG = np.random.default_rng(602426)
OUT.mkdir(parents=True, exist_ok=True)
manifest = {"sheets": []}


def add(name, items, size):
    atlas = Image.new("RGBA", size)
    records = {}
    x, y, row = 8, 8, 0
    for key, kind, im, width, rough, strength in items:
        w, h = im.size
        if x + w + 8 > size[0]:
            x, y, row = 8, y + row + 16, 0
        if y + h + 8 > size[1]:
            raise ValueError(f"{name} is full at {key}")
        atlas.paste(im, (x, y))
        records[key] = dict(kind=kind, rect=[x, y, w, h], metres=[round(width, 3), round(width * h / w, 3)],
                            roughness=rough, strength=strength)
        x += w + 16
        row = max(row, h)
    atlas.save(OUT / f"{name}.webp", lossless=True, method=5, exact=True)
    if name == "paper":
        for key, record in records.items():
            if key.startswith(("paste-", "torn-", "layered-")):
                i = int(key.rsplit("-", 1)[1]) - 1
                record["artwork"] = [i, (i + 4) % 14] if key.startswith("layered-") else [i]
    manifest["sheets"].append(dict(file=f"{name}.webp", width=size[0], height=size[1], items=records))


def cells(file, xs, ys, floor):
    source = Image.open(ART / file).convert("RGBA")
    for a, b in zip(ys, ys[1:]):
        for c, d in zip(xs, xs[1:]):
            im = source.crop((c, a, d, b))
            mask = im.getchannel("A").point(lambda x: max(0, (x - floor) * 255 / (255 - floor)))
            # Suppress low-opacity background haze before detecting the isolated shape.
            bounds = mask.point(lambda x: 255 if x > 24 else 0).getbbox()
            if bounds is None:
                yield None
                continue
            im.putalpha(mask.point(lambda x: x if x > 12 else 0))
            yield ImageOps.expand(im.crop(bounds), border=3)


def art(key, kind, im, metres, px, rough=.85, strength=.91):
    im.thumbnail(px, Image.Resampling.LANCZOS)
    return key, kind, im, metres, rough, strength


paint = list(cells("paint.png", [0, 260, 520, 778, 1038, 1282, 1536],
                   [0, 161, 311, 462, 617, 760, 902, 1024], 9))
paints = []
groups = [
    ("tag", range(12), .85, (178, 82), .68),
    ("throw", [12, 14, 16, 17, 18, 19, 21, 22], 1.41, (214, 102), .80),
    ("piece", range(24, 28), 2.89, (278, 118), .82),
    ("stencil", range(30, 36), .35, (126, 84), .64),
]
for kind, entries, width, px, strength in groups:
    for i, index in enumerate(entries):
        im = paint[index].copy()
        paints.append(art(f"{kind}-{i+1:02}", kind, im, width * RNG.uniform(.8, 1.14), px, strength=strength))

for i, im in enumerate(cells("paint.png", [0, 388, 772, 1156, 1536], [902, 1024], 9)):
    paints.append(art(f"buff-{i+1:02}", "buff", im, 1.38 + i * .09, (218, 104), strength=.69))

# Two dry marker handstyles fill holes in the generated grid. Paths are original ink strokes.
paths = [
    [[(17,73),(38,27),(31,54),(51,37),(75,31),(49,75)],[(65,60),(91,23),(108,20),(115,41),(91,60),(69,56)],
     [(102,72),(141,28),(153,26),(149,39),(132,48),(156,51),(136,74)],[(35,80),(113,75),(168,60)]],
    [[(16,63),(72,26),(51,73),(35,70),(57,50),(78,54)],[(74,66),(98,26),(113,26),(95,45),(114,40),(120,26)],
     [(110,62),(143,27),(137,58),(157,39),(178,27)],[(65,76),(130,68),(172,52)]],
]
for i, strokes in enumerate(paths):
    mask = Image.new("L", (200, 94))
    pen = ImageDraw.Draw(mask)
    for j, stroke in enumerate(strokes):
        pen.line(stroke, fill=201 - 15*j, width=3 + (j % 2 == 0), joint="curve")
        for (x, y) in stroke[1:-1]:
            pen.ellipse((x-1,y-1,x+1,y+1),fill=175)
    mask = mask.filter(ImageFilter.GaussianBlur(.46))
    im = Image.new("RGBA", mask.size, ("#82614d", "#24252c")[i])
    im.putalpha(mask)
    paints.append(art(f"tag-{i+13:02}", "tag", im, .83, (186, 90), strength=.84))
add("paint", paints, (1536, 1024))

posters = list(cells("posters.png", [0, 319, 633, 944, 1266], [0, 310, 620, 932, 1242], 9))[:14]
stickers = list(cells("stickers.png", [0, 230, 458, 684, 919, 1140, 1374],
                     [0, 248, 473, 693, 920, 1145], 156))


def torn(im, i):
    im = im.copy()
    w, h = im.size
    mask = Image.new("L", im.size, 255)
    d = ImageDraw.Draw(mask)
    y = h * RNG.uniform(.74, .94)
    d.polygon([(0, h), (0, y - h * .18), *[(x, y + RNG.uniform(-.04, .04) * h)
                for x in range(0, w, 5)], (w, y), (w, h)], fill=0)
    for _ in range(4):
        x, y = RNG.randrange(w), RNG.randrange(h)
        d.polygon([(x, y), (x + 3, y - 2), (x + 8, y - 17)], fill=RNG.randrange(20, 110))
    im.putalpha(Image.fromarray(np.minimum(np.array(mask), np.array(im.getchannel("A")))))
    if i % 3 == 0:
        im = im.rotate(4, Image.Resampling.BICUBIC, expand=True)
    return im


paper = []
for i, im in enumerate(posters):
    paper.append(art(f"paste-{i+1:02}", "poster", im.copy(), .43 + (i % 3) * .07, (121, 171)))
    tear = torn(im, i)
    paper.append(art(f"torn-{i+1:02}", "torn", tear.copy(), .43, (114, 158), strength=.84))
    backing = Image.new("RGBA", (310, 355))
    old = torn(posters[(i + 4) % len(posters)], i + 1)
    old.thumbnail((248, 310))
    backing.alpha_composite(old, (4, 8))
    tear.thumbnail((220, 300))
    backing.alpha_composite(tear, (65, 49))
    paper.append(art(f"layered-{i+1:02}", "layered", backing, .60, (135, 170), strength=.92))
for i, im in enumerate(stickers[:24]):
    paper.append(art(f"sticker-{i+1:02}", "sticker", im, .10 + .014 * (i % 5), (88, 83), strength=.94))
for name, im in zip(("open", "hours", "gold", "sale", "hiring"), stickers[24:29]):
    paper.append(art(name, "notice", im, .27, (148, 105), .67, .95))
add("paper", paper, (1536, 1536))

# These masks use scale-dependent breakup sampled over project-registered Poly Haven CC0 scans.
def scan(key, size, offset=0):
    pic = Image.open(SCAN / key / "diff.jpg").convert("RGB")
    side = pic.width // 2
    x, y = (offset * 223) % side, (offset * 131) % side
    return pic.crop((x, y, x + side, y + side)).resize(size, Image.Resampling.LANCZOS)


def noise(size, step):
    w, h = size
    values = NRNG.integers(18, 238, (max(2, h // step), max(2, w // step)), dtype=np.uint8)
    return np.array(Image.fromarray(values).resize(size, Image.Resampling.BICUBIC)) / 255


def wear(key, kind, size, width, tint, rough, strength, mode, variation=0):
    w, h = size
    yy, xx = np.mgrid[-1:1:h*1j, -1:1:w*1j]
    coarse, fine = noise(size, 18), noise(size, 3)
    edge = np.clip((1 - np.maximum(abs(xx), abs(yy))) * 12, 0, 1)
    blob = np.clip((.80 - (xx * xx + yy * yy) + (coarse - .5) * .54) * 2, 0, 1)
    im = Image.new("RGB", size, tint)
    mask = blob * (.23 + .69 * fine)
    if mode == "run":
        column = noise((w, 1), 6)[0]
        drift = xx + (coarse - .5) * .08 + yy * yy * .035
        ridges = np.interp(drift, np.linspace(-1, 1, w), column)
        streak = np.clip((ridges - .38) * 2.3, 0, 1)
        reach = .23 + np.interp(drift, np.linspace(-1, 1, w), noise((w, 1), 12)[0]) * .72
        runoff = np.clip((reach - (yy + 1) / 2) * 3.4, 0, 1)
        mask = streak ** 1.5 * runoff * (1 - xx * xx) * (.47 + coarse * .7)
    if mode == "tyre":
        mask = np.maximum(0, 1 - abs(xx + yy * .14 + yy * yy * .11) * 2.6) * (1 - yy * yy) * (coarse * fine * 1.85)
    if mode in {"seal", "utility", "road"}:
        stencil = Image.new("L", size)
        d = ImageDraw.Draw(stencil)
        if mode == "seal":
            points = [(j * w / 27, h * (.42 + .23 * math.sin(j / 6) + RNG.uniform(-.042, .042))) for j in range(28)]
            d.line(points, fill=242, width=3, joint="curve")
            for j in (4, 11, 18, 22):
                x, y = points[j]
                d.line([(x,y),(x+w*.07,y+h*.12),(x+w*.10,y+h*.21)],fill=188,width=2)
        elif mode == "utility":
            d.line([(w*.09,h*.64),(w*.53,h*.52),(w*.88,h*.33)], fill=211,width=5)
            d.line([(w*.40,h*.25),(w*.52,h*.74)], fill=235,width=5)
            d.line([(w*.68,h*.52),(w*.73,h*.79)], fill=211,width=3)
        elif key == "arrow":
            d.polygon([(w*.42,h*.89),(w*.58,h*.89),(w*.58,h*.39),(w*.79,h*.39),
                       (w*.51,h*.09),(w*.23,h*.39),(w*.42,h*.39)], fill=240)
        else:
            word = {"bus": "BUS", "stopText": "STOP", "only": "ONLY"}[key]
            f = ImageFont.truetype(str(FONT), 92)
            left, top, right, bottom = f.getbbox(word)
            ink = Image.new("L", (right - left, bottom - top))
            ImageDraw.Draw(ink).text((-left, -top), word, font=f, fill=248)
            stencil.paste(ink.resize((int(w*.88),int(h*.83)),Image.Resampling.LANCZOS),(int(w*.06),int(h*.08)))
        mask = np.array(stencil) / 255 * np.clip((fine + coarse * .45 - .36) * 2.4, 0, 1)
    if mode in {"repair", "brick", "manhole"}:
        im = scan("brick_wall_001" if mode == "brick" else "asphalt_02", size, variation)
        im = Image.blend(im, Image.new("RGB", size, tint), .33)
        border = np.sqrt((xx + yy * .045) ** 2 + (yy - .03) ** 2) if mode == "manhole" else np.maximum(abs(xx + .045 * yy), abs(yy + .13 * np.sin(xx * 4.5)))
        border += (noise(size, 6) - .5) * .10
        mask = np.clip((.87 - border + (coarse - .5) * .17) * 23, 0, 1) * (.44 + fine * .56)
        if mode == "manhole":
            mask *= np.where(border < .67, .13, 1)
    if mode == "blob" and kind in {"damp", "drain", "spill"}:
        spots = np.clip((.10 + coarse * 1.12 - (xx * xx * .56 + (yy + .17 * xx) ** 2)) * 1.24, 0, 1)
        mask = spots * (.35 + fine * .55)
    if mode == "leaves":
        im = scan("forest_leaves_03", size, variation)
        stipple = np.array(ImageOps.grayscale(im)) / 255
        mask = np.clip((stipple + fine * .27 - .32) * 4, 0, 1) * blob * np.clip((coarse - .39) * 4, 0, 1)
    im.putalpha(Image.fromarray(np.uint8(np.clip(mask * edge, 0, 1) * 255)))
    return art(key, kind, im, width, size, rough, strength)


ground = []
samples = [
    ("oil", 4, (132, 98), .92, (38, 35, 31), .34, .48, "blob"),
    ("tyre", 4, (74, 193), .34, (40, 40, 37), .72, .52, "tyre"),
    ("gum", 12, (30, 27), .039, (91, 82, 73), .83, .79, "blob"),
    ("spill", 3, (124, 82), .62, (57, 40, 27), .46, .57, "blob"),
    ("damp", 3, (152, 84), 1.42, (51, 48, 41), .36, .52, "blob"),
    ("leaves", 5, (180, 90), 1.44, (70, 49, 26), .93, .78, "leaves"),
    ("drain", 3, (133, 53), 1.08, (35, 33, 28), .55, .61, "blob"),
    ("manhole", 2, (128, 128), 1.16, (45, 42, 38), .86, .75, "manhole"),
    ("strip", 2, (228, 74), 3.36, (48, 46, 42), .80, .78, "repair"),
    ("square", 3, (147, 116), .96, (58, 54, 51), .91, .79, "repair"),
    ("seal", 5, (177, 85), 1.78, (30, 29, 27), .58, .85, "seal"),
    ("water", 5, (115, 197), .85, (43, 36, 29), .66, .45, "run"),
    ("rust", 4, (93, 187), .42, (81, 43, 28), .85, .59, "run"),
    ("salt", 4, (85, 174), .42, (137, 122, 108), .96, .52, "run"),
    ("soot", 3, (124, 148), .73, (39, 36, 33), .94, .67, "run"),
    ("brick", 3, (133, 107), .67, (110, 73, 57), .94, .64, "brick"),
]
for kind, count, size, width, tint, rough, strength, mode in samples:
    for i in range(count):
        variation = RNG.uniform(.70, 1.22)
        ground.append(wear(f"{kind}-{i+1:02}", kind, size, width * variation, tint, rough, strength, mode, i))
for name, shade in zip(("orange", "blue", "white"), [(186, 95, 35), (66, 111, 142), (154, 154, 146)]):
    ground.append(wear(name, "utility", (123, 83), .46, shade, .86, .7, "utility"))
for kind in ("arrow", "bus", "stopText", "only"):
    width = .95 if kind == "arrow" else 2.62
    ground.append(wear(kind, kind, (164, 208) if kind == "arrow" else (241, 138), width,
                       (169, 165, 152), .88, .84, "road"))
ghost = stickers[-1]
ghost.putalpha(ghost.getchannel("A").point(lambda a: a * .76))
ground.append(art("wickwell-soap", "ghost", ghost, 3.55, (280, 142), .92, .41))
add("wear", ground, (1536, 1536))
(OUT / "atlas.json").write_text(json.dumps(manifest, indent=2) + "\n")
print("Baked", [(s["file"], len(s["items"])) for s in manifest["sheets"]])
