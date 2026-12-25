"""Rasterize head-space projections onto the retained MakeHuman UV islands."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sample(image, x, y):
    x = np.clip(x * (image.shape[1] - 1), 0, image.shape[1] - 1.001)
    y = np.clip(y * (image.shape[0] - 1), 0, image.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    a, b = (x - i)[..., None], (y - j)[..., None]
    return (1 - b) * (image[j, i] * (1 - a) + image[j, i + 1] * a) + b * (image[j + 1, i] * (1 - a) + image[j + 1, i + 1] * a)


def rgb(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)


def image(array, path):
    Image.fromarray(np.uint8(np.clip(array, 0, 255)), "RGB").save(path)


def skin(source, data, out):
    face = rgb(source / "face.png")
    profile = rgb(source / "profile.png") if (source / "profile.png").exists() else None
    z = np.load(data)
    size = 2048
    atlas = np.full((size, size, 3), (177, 132, 102), dtype=np.uint8)
    covered = np.zeros((size, size), dtype=bool)
    # Drawn plate landmarks from chin, lip seam, nostril, eye line and brow.
    heights = [1.469, 1.551, 1.566, 1.598, 1.620, 1.666, 1.685, 1.727, 1.778]
    rows = [1.09, .951, .878, .718, .614, .415, .358, .213, .006]
    rng = np.random.default_rng(44)
    for uv, positions, normals in zip(z["uv"], z["position"], z["normal"]):
        uv = uv * (size - 1)
        low = np.maximum(0, np.floor(uv.min(0)).astype(int))
        high = np.minimum(size - 1, np.ceil(uv.max(0)).astype(int))
        if np.any(high < low):
            continue
        u, v = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        m = (uv[1:] - uv[0]).T
        if abs(np.linalg.det(m)) < 1e-5:
            continue
        ab = (np.stack((u - uv[0, 0], v - uv[0, 1]), axis=-1) @ np.linalg.inv(m).T)
        w = np.concatenate((1 - ab.sum(-1, keepdims=True), ab), axis=-1)
        where = (w >= -.00001).all(-1)
        if not where.any():
            continue
        x, y, h = (w[where] @ positions).T
        nx, ny, nz = (w[where] @ normals).T
        px = .50 + x * (4.52 + .52 * np.exp(-((h - 1.568) / .05) ** 2))
        py = np.interp(h, heights, rows)
        # Let the real eye and mouth geometry own their edges and avoid painting an iris on a lid.
        eye = np.exp(-((np.abs(x) - .031) / .017) ** 4 - ((h - 1.667) / .008) ** 4)
        px = px + .007 * smooth(1.59, 1.645, h) * (1 - smooth(1.665, 1.69, h))
        painted = sample(face, px, py)
        neutral = sample(face, px, py + .027)
        painted = painted * (1 - eye[:, None] * .78) + neutral * eye[:, None] * .78
        front = smooth(.12, .63, -ny) * smooth(.057, .113, -y) * smooth(1.47, 1.55, h)
        scratch = np.sin((x * 2280 + h * 3040 + y * 751) + np.sin(h * 422 + y * 900) * 1.2)
        stubble = smooth(1.532, 1.561, h) * (1 - smooth(1.607, 1.648, h)) * smooth(.024, .107, -y)
        grains = (scratch ** 13 * 14 * stubble + rng.normal(0, .95, len(x)))
        throat = (1 - smooth(1.53, 1.59, h)) * smooth(1.448, 1.48, h)
        fold = .012 * np.sin((np.abs(x) * 123 + h * 23) + np.sin(h * 48))
        lines = np.maximum(0, np.sin(h * 1312 - np.abs(x) * 1232 + np.sin(h * 108) * 1.8)) ** 15
        veins = (lines * 11 + fold * 270) * throat
        base = np.column_stack((193 - 15 * stubble, 149 - 17 * stubble, 115 - 14 * stubble)) - (grains + veins)[:, None]
        if profile is not None:
            # Sweep the profile along the sagging jaw; the front plate still owns nose and lips.
            sy = np.interp(h, [1.48, 1.55, 1.60, 1.623, 1.667, 1.782], [1.03, .84, .69, .60, .42, .035])
            sx = .16 + (y + .175) * 3.16
            side = smooth(.37, .81, np.abs(nx)) * smooth(1.50, 1.57, h) * (1 - smooth(1.679, 1.733, h)) * .64
            base = base * (1 - side[:, None]) + sample(profile, sx, sy) * side[:, None]
        c = base * (1 - front[:, None]) + painted * front[:, None]
        atlas[v[where], u[where]] = np.uint8(np.clip(c, 0, 255))
        covered[v[where], u[where]] = True
    # Extend islands for the mip chain, without sampling blank pixels across seams.
    for _ in range(9):
        for axis, delta in ((0, 1), (0, -1), (1, 1), (1, -1)):
            want = np.roll(covered, delta, axis=axis) & ~covered
            atlas[want] = np.roll(atlas, delta, axis=axis)[want]
            covered |= want
    image(atlas, out / "skin.png")


def fabric(source, out):
    sheet = Image.open(source / "fabric.png").convert("RGB")
    w, h = sheet.size
    colors = [(81, 71, 55), (71, 67, 58), (66, 52, 43), (136, 64, 52)]
    atlas = Image.new("RGB", (2048, 2048))
    for i, color in enumerate(colors):
        col, row = i % 2, i // 2
        crop = sheet.crop((w * col // 2 + 18, h * row // 2 + 18, w * (col + 1) // 2 - 18, h * (row + 1) // 2 - 18))
        gray = crop.resize((1024, 1024), Image.Resampling.LANCZOS).convert("L")
        low = np.asarray(gray.filter(ImageFilter.GaussianBlur(15)), dtype=np.float32)
        fine = np.asarray(gray, dtype=np.float32) - low
        c = np.asarray(color)[None, None, :] + ((low - np.median(low)) * .27 + fine * .93)[..., None]
        atlas.paste(Image.fromarray(np.uint8(np.clip(c, 0, 255))), (col * 1024, row * 1024))
    atlas.save(out / "fabric.png")


def boots(source, out):
    p = source / "clothes/shoes03/shoes03_diffuse.png"
    im = Image.open(p).convert("L").resize((1024, 1024))
    g = np.asarray(im, dtype=np.float32)
    image(np.array([70, 58, 47]) + ((g - 37) * .84)[..., None], out / "boots.png")


def eyes(out):
    u, v = np.meshgrid(np.linspace(-1, 1, 256), np.linspace(-1, 1, 256))
    x, y = u - .045, v + .055
    r = np.sqrt(x*x + y*y)
    iris = smooth(.393, .433, r)
    pupil = smooth(.204, .222, r)
    fibers = np.cos(np.arctan2(y, x) * 61 + np.sin(r * 40) * .78) * .22
    pigment = np.array([50, 43, 32]) + ((fibers + .8) * smooth(.40, .24, r) * 39)[..., None]
    c = pigment * (1 - iris[..., None]) + np.array([153, 136, 117]) * iris[..., None]
    c = c * pupil[..., None] + np.array([27, 21, 17]) * (1 - pupil[..., None])
    glint = 1 - smooth(.026, .052, np.sqrt((x + .103) ** 2 + (y + .124) ** 2))
    image(c * (1 - glint[..., None]) + np.array([211, 199, 179]) * glint[..., None], out / "eyes.png")



def hair(out):
    rng = np.random.default_rng(82)
    im = Image.new("RGB", (1024, 512), "#342920")
    draw = ImageDraw.Draw(im)
    for _ in range(2600):
        x, y = rng.uniform(0, im.width), rng.uniform(-30, im.height)
        r, step, slant = rng.uniform(2, 7), rng.uniform(2, 5), rng.uniform(.4, 1.4)
        tint = int(rng.integers(-11, 27))
        pigment = (52 + tint, 40 + tint, 32 + tint)
        path = [(x + i * slant + r * np.sin(i * .71), y + i * step + r * np.cos(i * .69)) for i in range(15)]
        for shift in (-im.width, 0, im.width):
            draw.line([(a + shift, b) for a, b in path], fill=pigment, width=1 + (tint < 0))
    im.save(out / "hair.png")


if __name__ == "__main__":
    source, out = [Path(p) for p in sys.argv[1:]]
    skin(source, out / "skin-source.npz", out)
    fabric(source, out)
    boots(source, out)
    eyes(out)
    hair(out)
