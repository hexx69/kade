"""Halvar tailoring on the existing, fitted MakeHuman body. Run on the build host."""
from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path.cwd() / "../kade2"))
from geometry import decimate, mesh_object, table

sys.path.insert(0, str(Path.cwd()))
from kit import make_kit

root = Path.cwd()
source = np.load(root / "../kade2/out/body.npz")
names = list(source["joints"])
joint = lambda name: names.index("Bip01_" + name)
out = {}


def reduce(name, row, goals):
    # Preserve the source weights and UV seams through the same collapse stage as Kade.
    obj = mesh_object(name, row["p"].tolist(), row["i"].tolist(), name, row["u"].tolist())
    groups = [obj.vertex_groups.new(name=n) for n in names]
    for i, (js, ws) in enumerate(zip(row["j"], row["w"])):
        for j, w in zip(js, ws):
            if w > 0:
                groups[j].add([i], float(w), "REPLACE")
    for lod, limit in zip(("near", "middle", "far"), goals):
        decimate(obj, min(1, limit / len(obj.data.polygons)))
        obj.data.update()
        data = table(obj, [sorted(((g.group, g.weight) for g in v.groups), key=lambda t: -t[1]) for v in obj.data.vertices])
        weight = data["w"]
        weight /= np.maximum(weight.sum(axis=1, keepdims=True), 1e-8)
        for key, value in data.items():
            out[f"{name}_{lod}_{key}"] = value
    bpy.data.objects.remove(obj, do_unlink=True)


def body_part(prefix):
    return {key: source[f"{prefix}_{key}"].copy() for key in ("p", "i", "u", "n", "j", "w")}


form = body_part("form")
p, tri = form["p"], form["i"]
x, y, z = p.T
shoulder, wrist = source["bind"][[joint("L_UpperArm"), joint("L_Hand")], :3, 3][:, [0, 2, 1]] * (1, -1, 1)
dist = np.abs(x)
centre = p[tri].mean(1)
end = .508
# Use a continuous shoulder transition so the old torso/sleeve boundary stays closed.
cx = np.clip((dist - shoulder[0]) / (wrist[0] - shoulder[0]), 0, 1)
axis = shoulder + cx[:, None] * (wrist - shoulder)
arm = np.clip((dist - .168) / .15, 0, 1)
arm = arm * arm * (3 - 2 * arm)
ease = np.interp(dist, [.17, .28, .40, end, .55], [.22, .38, .30, .13, 0])
p[:, 1:] += (p[:, 1:] - axis[:, 1:]) * (ease * arm)[:, None]
p += form["n"] * (.010 * arm * np.clip((.55 - dist) / .12, 0, 1))[:, None]
width = np.interp(z, [.88, 1.03, 1.15, 1.32, 1.42, 1.50], [1.10, 1.02, 1.13, 1.32, 1.34, 1.10])
p[:, 0] *= 1 + (width - 1) * (1 - arm)
p[:, 1] *= 1 + np.interp(z, [.88, 1.04, 1.28, 1.46], [.15, .06, .15, .08]) * (1 - arm)
use = (centre[:, 2] > .884) & (centre[:, 2] < 1.475) & (np.abs(centre[:, 0]) < end)
form["i"] = tri[use]
# Cylindrical coordinates split at the back seam. Sleeves are unwrapped around their long axes.
face = form["i"]
right = np.abs(p[face, 0]).mean(1) > .237
az = np.arctan2(p[:, 0], -p[:, 1] - .037) / (2 * np.pi) + .5
shoulder_az = np.arctan2(p[:, 2] - axis[:, 2], p[:, 1] - axis[:, 1]) / (2 * np.pi) + .5
uv = np.stack((az[face], (p[face, 2] - .72) / .78), axis=-1)
uv[right, :, 0] = shoulder_az[face[right]] * .31
uv[right, :, 1] = .29 + (np.abs(p[face[right], 0]) - .22) * 1.27
seam = np.ptp(uv[:, :, 0], axis=1) > .5
uv[seam, :, 0] += (uv[seam, :, 0] < .5)
# Fold both seam sides onto a padded texture strip.
uv[:, :, 0] = (uv[:, :, 0] + .04) / 1.22
form = {key: value[face.ravel()] for key, value in form.items() if key != "i"}
form["i"] = np.arange(face.size).reshape(-1, 3)
form["u"] = uv.reshape(-1, 2)
# Weld within each UV island before collapse so the far mesh keeps continuous contours.
paired = np.column_stack((face.ravel(), np.round(form["u"] * 100000).astype(int)))
_, used, inv = np.unique(paired, axis=0, return_index=True, return_inverse=True)
form = {key: value[used] for key, value in form.items() if key != "i"}
form["i"] = inv.reshape(-1, 3)
reduce("mail", form, (9600, 2800, 590))

for name in ("trousers", "boots"):
    row = body_part(f"piece_{name}_0_near")
    p = row["p"]
    x, y, z = p.T
    centre = np.sign(x) * .112
    if name == "trousers":
        gather = np.interp(z, [.23, .38, .51, .64, .98], [.65, .82, 1.21, 1.17, 1.08])
        p[:, 0] = centre + (x - centre) * gather
        p[:, 1] *= gather
    else:
        sole = np.interp(z, [0, .06, .12, .49], [1.26, 1.26, 1.08, 1.08])
        p[:, 0] = centre + (x - centre) * sole
        p[:, 1] *= sole
    reduce(name, row, (7100, 2200, 610) if name == "trousers" else (3600, 1150, 390))

for name, row, goals in make_kit(root, joint, form["p"]):
    reduce(name, row, goals)
np.savez_compressed(root / "out/tailored.npz", **out)
