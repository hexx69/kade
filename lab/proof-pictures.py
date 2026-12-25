# uv run --with pillow lab/proof-pictures.py ROUND_DIR START.png STAIRS.png
import argparse
from pathlib import Path
from random import Random

from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("start", type=Path)
parser.add_argument("stairs", type=Path)
args = parser.parse_args()
args.directory.mkdir(exist_ok=True, parents=True)
goal = Image.open(Path(__file__).parent / "concepts/start-view.jpg").convert("RGB")
size = (1920, 1080)
goal = goal.resize(size, Image.Resampling.LANCZOS)

for name, path in (("start", args.start), ("stairs", args.stairs)):
    source = Image.open(path).convert("RGB")
    assert source.size == size, source.size
    canvas = Image.new("RGB", (3840, 1080))
    canvas.paste(source, (0, 0))
    canvas.paste(goal, (1920, 0))
    source.save(args.directory / f"{name}.png")
    canvas.save(args.directory / f"{name}-goal.jpg", quality=90)
    # Use the same randomly selected areas in each round to compare changes.
    rng = Random(2626 if name == "start" else 910)
    strip = Image.new("RGB", (900, 300))
    for i in range(3):
        x, y = rng.randrange(1621), rng.randrange(540, 781)
        strip.paste(source.crop((x, y, x + 300, y + 300)), (i * 300, 0))
        print(f"{name} crop {i + 1} at {x},{y}")
    strip.save(args.directory / f"{name}-crops.png")
