"""Grey front, side and back pictures of the fitted meshes, without a browser or the graphics card.
Run in the build folder: python3 preview.py <level> <picture> [name ...]   (names are npz key prefixes)"""
import sys

import numpy as np
from PIL import Image

COLOURS = {"jacket": (120, 140, 170), "trousers": (150, 140, 110), "boots": (130, 100, 80), "head": (210, 170, 140),
           "arms": (210, 170, 140), "eyes": (240, 240, 240), "hair": (80, 60, 50), "form": (190, 150, 130),
           "teeth": (230, 225, 200), "shirt": (70, 70, 80)}


def draw(canvas, depth, p, tri, colour, view, scale, centre, light=(-.45, .75, .5)):
    """view 0 front, 1 left side, 2 back. Blender coordinates, z up."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    h, w = depth.shape
    across = (x, y, -x)[view]
    near = (-y, x, y)[view]
    q = np.column_stack((w / 2 + (across - centre[0]) * scale, h / 2 - (z - centre[1]) * scale))
    world = np.column_stack((across, z, near))
    light = np.array(light) / np.linalg.norm(light)
    for a, b, c in tri:
        pa, pb, pc = q[a], q[b], q[c]
        low = np.maximum(np.floor(np.minimum(np.minimum(pa, pb), pc)).astype(int), 0)
        high = np.minimum(np.ceil(np.maximum(np.maximum(pa, pb), pc)).astype(int), (w - 1, h - 1))
        if (high < low).any():
            continue
        det = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (pb[1] - pa[1])
        if abs(det) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        v = ((X - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (Y - pa[1])) / det
        u = ((pb[0] - pa[0]) * (Y - pa[1]) - (X - pa[0]) * (pb[1] - pa[1])) / det
        s = 1 - u - v
        inside = (s >= -.001) & (u >= -.001) & (v >= -.001)
        if not inside.any():
            continue
        d = s * near[a] + v * near[b] + u * near[c]
        hit = inside & (d > depth[Y, X])
        if not hit.any():
            continue
        normal = np.cross(world[b] - world[a], world[c] - world[a])
        normal /= np.linalg.norm(normal) + 1e-12
        if normal[2] < 0:
            normal = -normal
        shade = .25 + .75 * max(0, float(normal @ light))
        depth[Y[hit], X[hit]] = d[hit]
        canvas[Y[hit], X[hit]] = np.clip(np.array(colour) * shade, 0, 255)


def render(meshes, size=(420, 900), scale=470, centre=(0, .88), views=(0, 1, 2)):
    out = []
    for view in views:
        canvas = np.full((size[1], size[0], 3), 205, np.uint8)
        depth = np.full((size[1], size[0]), -1e9)
        for p, tri, colour in meshes:
            draw(canvas, depth, p, tri, colour, view, scale, centre)
        out.append(canvas)
    return Image.fromarray(np.concatenate(out, 1))


if __name__ == "__main__":
    level, target, names = sys.argv[1], sys.argv[2], sys.argv[3:]
    data = np.load("out/body.npz")
    meshes = []
    for name in names:
        if name in ("form", "eyes", "teeth"):
            keys = [name]
        elif name in ("head", "arms"):
            keys = [name + level]
        else:
            keys = sorted({k.rsplit("_", 1)[0] for k in data.files
                           if k.startswith(f"piece_{name}_") and k.rsplit("_", 1)[0].endswith("_" + level)})
        for key in keys:
            meshes.append((data[key + "_p"], data[key + "_i"], COLOURS[name]))
    render(meshes).save(target)
