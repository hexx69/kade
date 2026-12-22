"""Encode the full-resolution opaque maps for browser transfer."""
from pathlib import Path
import sys
from PIL import Image

for path in Path(sys.argv[1]).glob("*.png"):
    if "_opacity_" not in path.name:
        with Image.open(path) as image:
            image.convert("RGB").save(path.with_suffix(".jpg"), quality=93, subsampling=0, optimize=True)
