# uv run --with pillow --with numpy lab/prepare-ink.py NAME INPUT.png
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("name")
parser.add_argument("input", type=Path)
args = parser.parse_args()

size = 1024
im = Image.open(args.input).convert("L").resize((size, size), Image.Resampling.LANCZOS)
tile = np.asarray(im, dtype=np.float32)
# Replace each seam with an overlapping interior strip. The perpendicular pass
# also joins the corners because each input row already wraps horizontally.
for axis in (0, 1):
    edge = np.minimum(np.arange(size), size - 1 - np.arange(size))
    phase = np.clip((edge - 12) / 106, 0, 1)
    blend = .5 + .5 * np.cos(np.pi * phase)
    blend = blend[:, None] if axis == 0 else blend[None, :]
    tile = tile * (1 - blend) + np.roll(tile, size // 2, axis=axis) * blend

target = Path(__file__).parent / "public" / f"{args.name}.webp"
Image.fromarray(tile.round().astype("uint8")).save(target, lossless=True, method=6)
tile = np.asarray(Image.open(target).convert("L"), dtype=np.float32)
for axis in (0, 1):
    seam = np.abs(np.take(tile, 0, axis) - np.take(tile, -1, axis)).mean()
    step = np.abs(np.diff(tile, axis=axis)).mean()
    print(f"{args.name} axis {axis}: seam {seam:.2f}, field {step:.2f}")
    if seam > step * 2.3 + 1:
        raise ValueError("Visible boundary discontinuity")
