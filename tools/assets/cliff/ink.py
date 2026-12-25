# The ink recipe: what a printer would cut into the plate for each scan and each stone face.
# One grey tone (0 ink, 1 bare paper) built from the scan's own relief and colour, plus its normals.
# venv/bin/python -I ink.py BAKE_DIR DL_DIR OUT_DIR [name...]
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

bake_dir, dl, out = (Path(p) for p in sys.argv[1:4])
wanted = sys.argv[4:]
out.mkdir(exist_ok=True)
LEVELS = 1


def noise(x, y, z, seed=0):
    """Value noise in -1..1 on arrays of coordinates, so marks carry on across atlas islands."""
    ix, iy, iz = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64), np.floor(z).astype(np.int64)
    fx, fy, fz = (a - b for a, b in ((x, ix), (y, iy), (z, iz)))
    fx, fy, fz = (a * a * (3 - 2 * a) for a in (fx, fy, fz))

    def corner(dx, dy, dz):
        h = ((ix + dx) * 374761393 + (iy + dy) * 668265263 + (iz + dz) * 1440662683 + seed * 1013904223) & 0xffffffff
        h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
        return ((h ^ (h >> 16)) & 0xffff).astype(np.float32) / 32767.5 - 1

    total = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                total = total + corner(dx, dy, dz) * (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
    return total.astype(np.float32)


def local(value, mask, radius):
    """Mean of value around each texel, ignoring the empty space between atlas islands."""
    weight = nd.gaussian_filter(mask.astype(np.float32), radius)
    return nd.gaussian_filter(value * mask, radius) / np.maximum(weight, 1e-4)


def relative(value, mask, radius):
    """Local contrast in standard deviations: the scan's own marks, free of its overall colour."""
    d = value - local(value, mask, radius)
    return d / (d[mask].std() + 1e-5)


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bleed(image, mask):
    """Spread island edges outward so mip levels never pull in black or blank paper."""
    if mask.all():
        return image
    _, (row, col) = nd.distance_transform_edt(~mask, return_indices=True)
    return image[row, col]


def half(a):
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def shrink(a, times):
    for _ in range(times):
        a = half(a)
    return a


def keep_cover(mask_level0, level):
    """A thin black crack averaged down turns grey and vanishes. Cut the average so the same share stays black."""
    share = float(mask_level0.mean())
    small = shrink(mask_level0, level)
    if share <= 0:
        return small * 0
    cut = np.quantile(small, max(0.0, 1 - share))
    return step(small, cut - .06, cut + .06) * (small > .08)


def grey(array, path):
    Image.fromarray((np.clip(array, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=88, method=6)


def strokes(x, y, z, up, seed, level):
    """Cuts down the fall of the stone and along its beds. x, y, z are in level-0 stroke units."""
    # Level lines of noise stretched along one axis give long, broken, hand-cut looking strokes.
    # Each coarser level keeps the same pattern at twice the size, so lines stay as wide on screen.
    k = 2.0 ** level
    x, y, z = x / k, y / k, z / k
    warp = noise(x / 9, y / 9, z / 9, seed + 1) * 2.2
    fall = noise((x + warp) / 2.3, (y + warp) / 2.3, z / 17, seed + 2)
    run = noise(x / 11, y / 11, z / 11, seed + 3)
    bed = noise(x / 21, y / 21, (z + warp) / 1.8, seed + 4)
    cut_fall = (1 - step(np.abs(fall), .045, .14)) * step(run, -.25, .1)
    cut_bed = (1 - step(np.abs(bed), .04, .11)) * step(noise(x / 16, y / 16, z / 16, seed + 5), .1, .4)
    side = 1 - step(np.abs(up), .55, .85)
    cuts = np.maximum(cut_fall * side, cut_bed * .9)
    gate = noise(x / 5, y / 5, z / 5, seed + 6) * .5 + .5
    return cuts, gate


def compose(flat, black, fleck, x, y, z, up, seed, level, density):
    cuts, gate = strokes(x, y, z, up, seed, level)
    need = np.clip((1.02 - flat) * 2.3 + density, 0, 1)        # shaded stone takes many strokes, lit a few
    tone = flat * (1 - cuts * step(gate, 1 - need - .1, 1 - need + .1) * .84)
    tone = tone * (1 - .74 * fleck)
    return np.clip(tone, 0, 1) * (1 - .97 * black)


def rock(name, seed):
    data = np.load(bake_dir / f'{name}.npz')
    facing, position = (data[k].astype(np.float32) for k in ('facing', 'position'))
    crease, hollow = data['crease'].astype(np.float32), data['hollow'].astype(np.float32)
    mask = position[:, :, 3] > .5
    size = mask.shape[0]

    def scanned(key):
        path = next((dl / name / 'textures').glob(f'*_{key}_*.jpg'))
        picture = Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS)
        return np.flipud(np.asarray(picture, np.float32) / 255)       # the bakes count rows from the bottom

    normal = scanned('nor_gl')
    n = normal * 2 - 1
    up = facing[:, :, 2] * 2 - 1                                  # Blender is Z up
    colour = scanned('diff')
    albedo = colour @ np.array([.3, .6, .1], np.float32)
    # Texel size in scan units, from neighbouring texels of the same island.
    across = np.linalg.norm(position[:, 1:, :3] - position[:, :-1, :3], axis=2)[mask[:, 1:] & mask[:, :-1]]
    texel = float(np.median(across))
    x, y, z = (position[:, :, i] / (texel * 3.0) for i in range(3))

    crease = local(crease, mask, .8)
    hollow = local(hollow, mask, 2.2)
    soft = np.stack([local(n[:, :, i], mask, 1.2) for i in range(2)], axis=2)
    bend = np.gradient(soft[:, :, 0], axis=1) + np.gradient(soft[:, :, 1], axis=0)
    marks = relative(albedo, mask, 14)
    patches = local(relative(albedo, mask, 90), mask, 6)
    grain = noise(x / 14, y / 14, z / 14, seed) * .65 + noise(x / 5, y / 5, z / 5, seed + 9) * .35

    # Flat tones laid as patches with hard edges, as a printer lays them.
    flat = np.full(mask.shape, .98, np.float32)
    blot = patches * .5 + grain
    flat -= .13 * step(-blot, .16, .22)
    flat -= .17 * step(-blot, .6, .66)
    open_air = hollow / np.percentile(hollow[mask], 80)
    flat -= .15 * step(-(open_air + grain * .12), -.78, -.72)
    flat -= .18 * step(-(open_air + grain * .1), -.55, -.50)
    flat -= .13 * step(-up, .12, .3)                              # undersides
    chip = step(bend, .24, .5)                                    # sharp arrises stay bare paper
    flat = np.clip(flat + chip * .22, 0, 1)
    # Deep cracks and undercuts are solid ink.
    tight = crease / np.percentile(crease[mask], 75)
    black = 1 - step(tight + grain * .05, .46, .58)
    black = np.maximum(black, 1 - step(open_air + grain * .06, .26, .36))
    black = np.maximum(black, step(-bend, .32, .5))
    # The scan's own pits and lichen become small marks.
    fleck = step(-marks, 1.3, 1.8) * step(noise(x / 3, y / 3, z / 3, seed + 11), -.3, .2)

    flat, black, fleck, up, x, y, z = (bleed(a, mask) for a in (flat, black, fleck, up, x, y, z))
    levels = []
    for level in range(LEVELS):
        f, u, px, py, pz = (shrink(a, level) for a in (flat, up, x, y, z))
        b = keep_cover(black, level) if level else black
        # Flecks smaller than a pixel become an even tint of the same weight.
        s = shrink(fleck, level)
        if level > 1:
            f = f * (1 - .74 * s)
            s = s * 0
        levels.append(compose(f, b, s, px, py, pz, u, seed, level, .08))
        grey(np.flipud(levels[-1]), out / f'{name}-tone.webp')

for i, name in enumerate(wanted):
    rock(name, 10 + i * 13)
