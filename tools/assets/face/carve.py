"""Project the badge sitter into the cliff and bake the same cuts into an ink plate.

Usage (on the build host): carve.py source.json rock_face_01-tone.webp maker.json OUTPUT
"""
import json
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

source, stone, layout, output = map(Path, sys.argv[1:])
parts = json.loads(source.read_text())
output.mkdir(parents=True, exist_ok=True)
layout = json.loads(layout.read_text())
slab = layout["slab"]
WIDTH, HEIGHT = layout["window"]["size"]
X, Y = layout["window"]["center"]
W, H = 640, 640
U, V = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
xx, yy = X + (U - .5) * WIDTH, Y + (V - .5) * HEIGHT


def raster(part, bounds, transform):
    """Return frontmost depth and the scan's UVs in an orthographic grid."""
    vertices = transform(np.array(part["positions"]).reshape(-1, 3))
    uv = np.array(part["uvs"]).reshape(-1, 2)
    left, bottom, width, height = bounds
    vertices[:, :2] = (vertices[:, :2] - [left, bottom]) / [width, height] * [W - 1, H - 1]
    z = np.full((H, W), -np.inf)
    tex = np.zeros((H, W, 2))
    for ids in np.array(part["indices"]).reshape(-1, 3):
        a, b, c = vertices[ids]
        lo = np.maximum(np.ceil(np.minimum(np.minimum(a[:2], b[:2]), c[:2])).astype(int), 0)
        hi = np.minimum(np.floor(np.maximum(np.maximum(a[:2], b[:2]), c[:2])).astype(int), [W - 1, H - 1])
        if np.any(lo > hi):
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        ab, ac = b - a, c - a
        det = ab[0] * ac[1] - ab[1] * ac[0]
        if abs(det) < 1e-9:
            continue
        p = ((x - a[0]) * ac[1] - (y - a[1]) * ac[0]) / det
        q = ((y - a[1]) * ab[0] - (x - a[0]) * ab[1]) / det
        depth = a[2] + p * ab[2] + q * ac[2]
        keep = (p >= 0) & (q >= 0) & (p + q <= 1) & (depth > z[y, x])
        z[y[keep], x[keep]] = depth[keep]
        tex[y[keep], x[keep]] = uv[ids[0]] + p[keep, None] * (uv[ids[1]] - uv[ids[0]]) + q[keep, None] * (uv[ids[2]] - uv[ids[0]])
    return z, tex


def shell(p):
    mid = (p.max(axis=0) + p.min(axis=0)) / 2
    mid[1] = p.min(axis=0)[1]
    p = (p - mid) * (np.array(slab["size"]) / np.ptp(p, axis=0))
    c, s = np.cos(slab["roll"]), np.sin(slab["roll"])
    x, y, z = p.T
    p = np.stack([x * c - y * s, x * s + y * c, z], axis=1)
    c, s = np.cos(slab["yaw"]), np.sin(slab["yaw"])
    x, y, z = p.T
    return np.stack([x * c + z * s, y, -x * s + z * c], axis=1) + slab["at"]


bounds = (X - WIDTH / 2, Y - HEIGHT / 2, WIDTH, HEIGHT)
rock, uv = raster(parts["far"], bounds, shell)
near, _ = raster(parts["near"], bounds, shell)
valid = np.isfinite(rock)
closest = nd.distance_transform_edt(~valid, return_distances=False, return_indices=True)
rock = rock[tuple(closest)]
uv = uv[tuple(closest)]
scan = np.asarray(Image.open(stone).convert("L")) / 255
scanned = nd.map_coordinates(scan, [uv[:, :, 1] * (scan.shape[0] - 1), uv[:, :, 0] * (scan.shape[1] - 1)], order=1, mode="nearest")

# The head occupies 45 m from chin to hair. Discard the neck before projection.
def head(p):
    return np.stack([p[:, 0] * 168 + X, (p[:, 1] - 1.63) * 180 + Y + 2, p[:, 2]], axis=1)


skin, _ = raster(parts["head"], bounds, head)
hair, _ = raster(parts["curls"], bounds, head)
eye, _ = raster(parts["eyes"], bounds, head)


def ramp(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


x, y = xx - X, yy - Y
neck = ramp(y, -23.6 + .022 * x * x, -19.9 + .023 * x * x)
skin = np.where(np.isfinite(skin), skin, .015)
hair = np.where(np.isfinite(hair), hair, .015)
hair_mix = ramp(hair - skin, -.016, .012) * ramp(y, 2, 10)
hair = .006 * np.round(hair / .006)
raw = np.maximum(skin, hair * hair_mix) - .037
raw = nd.gaussian_filter(np.maximum(raw, 0) * neck, 2.1)
# The frontal recess is levelled just under the original ridges, with stepped cheeks and tapering edges.
plate = ramp(np.maximum(raw, 0), 0, .047)
land = nd.gaussian_filter(rock, 46)
# Work back from a low-order fit, so the sitter's eyes stay on the same bed even
# where the original scan has ridges. The contact skirt retains the scan geometry.
envelope = nd.gaussian_filter(nd.maximum_filter(np.maximum(rock, near), size=31), 39)
face_floor = np.maximum(land + .3, envelope - 1.1)
relief = np.maximum(0, raw) * 44

# At billboard distance the closed lid needs a wider cut than a natural eyelid.
bx = x - 5.25
lid_y = 0.15 + .030 * bx * bx + .085 * bx
shut = np.exp(-((y - lid_y) / .25) ** 2 - (bx / 3.1) ** 6)
lid = np.exp(-((y - lid_y - .7) / 1.18) ** 2 - (bx / 3.55) ** 6)
open_x = x + 5.2
open_y = y - .50 + .12 * open_x
eye_span = np.maximum(0, 1 - (open_x / 3.4) ** 2)
upper = .95 * eye_span
lower = -.67 * eye_span
aperture = ramp(eye_span, .0, .22) * ramp(open_y - lower, -.18, .14) * (1 - ramp(open_y - upper, -.12, .16))
rim = np.exp(-((open_y - upper) / .26) ** 2) * ramp(eye_span, .0, .38)
socket = np.exp(-(open_x / 4.4) ** 4 - (open_y / 1.9) ** 2)
globe = np.isfinite(eye) & (x < 0) & (skin < eye + .001)
relief += lid * .78 - shut * .48 - socket * .60 + rim * .37 - aperture * .27 + nd.gaussian_filter(globe.astype(float), 1.0) * .28
relief += .65 * np.exp(-((x + 5.5) / 4.6) ** 4 - ((y - 3.4 + x * .12) / 1.1) ** 2)

# The same fault cuts the carving and the surrounding stone.
def cut(points, width):
    distance = np.full(xx.shape, 1e3)
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        distance = np.minimum(distance, np.hypot(x - ax - t * dx, y - ay - t * dy))
    return 1 - ramp(distance, width * .37, width)


fault = cut([(-16, 26), (-14, 19), (-9, 17), (-9, 12), (-6, 9), (-7, 5), (-11, 1), (-10, -4), (-14, -8), (-15, -16), (-19, -23)], .40)
fault = np.maximum(fault, cut([(21, 16), (18, 12), (18, 7), (15, 3), (12, 1), (10, -4), (7, -6), (6, -10), (2, -14), (2, -18), (0, -24)], .32))
fault = np.maximum(fault, cut([(-24, -13), (-18, -12), (-14, -8), (-10, -9), (-6, -10), (-2, -9)], .23))
chip = ramp(.95 - ((x - 8.4) / 3.2) ** 2 - ((y + 6.3 + .24 * x) / 3.2) ** 2 + .2 * np.sin(x * 2 + y * 1.4), .05, .42)
terraces = np.sin((y + .07 * x + .36 * np.sin(x * .42)) * 5.2) * .018
# Scalloped blocks follow the crown of the head, with wedge cuts on their lower side.
hair_bed = y - 12.5 + .028 * (x + .7) ** 2
locks = np.sin(x * 1.76 + np.sin(hair_bed * .95) * 1.65 + hair_bed * .49)
lock_mask = ramp(hair_bed, -.75, 2.1) * (1 - ramp(hair_bed, 9.4, 12)) * ramp(13.4 - np.abs(x), .2, 2.3) * plate
lock_cut = ramp(locks, .39, .91) * lock_mask
nose = np.exp(-((x - .48 + y * .12) / 1.35) ** 2 - ((y + 4.1) / 4.4) ** 4)
mouth_x = x + .10
mouth = np.exp(-((y + 12.05 + .035 * mouth_x * mouth_x - .08 * mouth_x) / .28) ** 2 - (mouth_x / 4.55) ** 6)
brow_l = np.exp(-((y - (3.3 + .056 * open_x ** 2 - open_x * .15)) / .37) ** 2 - (open_x / 3.7) ** 6)
brow_r = np.exp(-((y - (2.8 + .036 * bx ** 2 + bx * .14)) / .46) ** 2 - (bx / 3.5) ** 6)
relief += .28 * brow_l + .17 * brow_r
relief += .70 * nose - .35 * mouth + .33 * lock_mask - .54 * lock_cut
relief += terraces * plate - fault * .66 - chip * 1.45

# The border sinks back into both game LOD shells. No hanging perimeter or isolated bust silhouette.
embed = ramp(np.minimum(np.minimum(U, 1-U), np.minimum(V, 1-V)), .025, .16)
link = ramp(nd.gaussian_filter(plate, 21), .045, .57) * embed * ramp(nd.distance_transform_edt(valid), 2, 38)
along = np.where(np.isfinite(near), np.maximum(rock, near), rock)
height = rock - .82 + link * (np.maximum(face_floor + relief, nd.gaussian_filter(along, 7) - .35) - rock + .82)

# Flat white, warm shadow and ink, made from the same tool marks and breaks as the relief.
dy, dx = np.gradient(nd.gaussian_filter(height, 2), HEIGHT / (H - 1), WIDTH / (W - 1))
sun = (.45 * dx - .76 * dy + .47) / np.sqrt(1 + dx * dx + dy * dy)
shade = .45 + .36 * ramp(sun, -.06, .17) + .19 * ramp(sun, .31, .46)
rng = np.random.default_rng(103)
grain = nd.gaussian_filter(rng.normal(size=height.shape), 1.2)
courses = np.sin((y + .35 * x + .23 * np.sin(.49 * x) + .42 * np.sin(y * .56)) * 7.5 + grain * 2.2)
strokes = ramp(courses, .79, .985) * ramp(np.sin(x * 2.1 + y * 1.32) + grain * 2, .03, .81)
stain = np.exp(-((x + .21 * y + 1.3 * np.sin(y * .18) - 12) / 1.06) ** 2) * ramp(y, -23, -7)
iris = np.exp(-((open_x + .16) / .83) ** 4 - ((open_y - .08) / .75) ** 4) * aperture
open_ink = np.maximum(aperture * .49, np.maximum(rim * .59, iris * .98))
cuts = np.maximum.reduce([fault, shut * .97, open_ink, mouth * .68, lock_cut * .60, brow_l * .37, brow_r * .30])
curl_cuts = ramp(np.sin(x * 1.7 + y * 1.15 + 1.8 * np.sin(y * .86 - x * .43)), .71, .95)
drawn = shade * (1 - .31 * strokes - .19 * stain - hair_mix * (.14 + curl_cuts * .44)) * (1 - .45 * chip)
drawn *= 1 - .98 * cuts
tone = scanned * (1 - link) + drawn * link
Image.fromarray(np.uint8(np.clip(tone[::-1], 0, 1) * 255)).save(output / "maker-tone.webp", quality=76, method=6)

# A single indexed grid is enough for the deep shapes, with the thin cuts on the map.
cols, rows = 70, 68
i, j = np.meshgrid(np.linspace(0, W - 1, cols), np.linspace(0, H - 1, rows))
grid = np.stack([j, i])
z = nd.map_coordinates(height, grid, order=1)
u, v = i / (W - 1), j / (H - 1)
positions = np.stack([X + WIDTH * (u - .5), Y + HEIGHT * (v - .5), z], axis=2)
gy, gx = np.gradient(z, HEIGHT / (rows - 1), WIDTH / (cols - 1))
normals = np.stack([-gx, -gy, np.ones_like(gx)], axis=2)
normals /= np.linalg.norm(normals, axis=2, keepdims=True)
uvs = np.stack([u, 1 - v], axis=2)

indices = []
for row in range(rows - 1):
    for col in range(cols - 1):
        a = row * cols + col
        b = a + cols
        # Below the feathered border, the scan itself is the finished surface.
        if nd.map_coordinates(link, [[j[row, col]], [i[row, col]]], order=1)[0] > .013:
            indices.extend([a, a + 1, b, b, a + 1, b + 1])


def glb(path, positions, normals, uvs, indices):
    data = bytearray()
    model = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}],
             "nodes": [{"mesh": 0}], "meshes": [], "bufferViews": [], "accessors": []}
    attrs = {}
    for name, array, kind in [("POSITION", positions, "VEC3"), ("NORMAL", normals, "VEC3"),
                              ("TEXCOORD_0", uvs, "VEC2"), ("index", indices, "SCALAR")]:
        dtype = "<u2" if name == "index" else "<f4"
        values = np.asarray(array, dtype=dtype)
        byte_length = values.nbytes
        view = {"buffer": 0, "byteOffset": len(data), "byteLength": byte_length}
        accessor = {"bufferView": len(model["bufferViews"]), "componentType": 5123 if name == "index" else 5126,
                    "count": int(values.size // (1 if name == "index" else values.shape[-1])), "type": kind}
        if name == "POSITION":
            accessor.update(min=values.min(axis=(0, 1)).tolist(), max=values.max(axis=(0, 1)).tolist())
        attrs[name] = len(model["accessors"])
        model["accessors"].append(accessor)
        model["bufferViews"].append(view)
        data.extend(values.tobytes())
        data.extend(b"\0" * (-len(data) % 4))
    model["meshes"] = [{"primitives": [{"attributes": {key: value for key, value in attrs.items() if key != "index"},
                                       "indices": attrs["index"]}]}]
    model["buffers"] = [{"byteLength": len(data)}]
    desc = json.dumps(model, separators=(",", ":")).encode()
    desc += b" " * (-len(desc) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(desc) + len(data)) +
                     struct.pack("<I4s", len(desc), b"JSON") + desc +
                     struct.pack("<I4s", len(data), b"BIN\0") + data)


glb(output / "maker.glb", positions, normals, uvs, indices)
print(f"Maker relief: {len(indices) // 3} triangles, enclosing scan height {np.round(np.percentile(rock[valid], [5, 50, 95]), 2)}")
