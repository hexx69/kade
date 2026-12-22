"""Fetch higher-resolution editions of the existing CC0 Poly Haven surfaces."""
import re
import subprocess
from pathlib import Path
from PIL import Image, ImageOps

for folder in ("buildings", "furniture"):
    root = Path("raw") / folder / "tex"
    for low in sorted(root.glob("*_1k.jpg")):
        match = re.fullmatch(r"(.+)_(diff|nor_gl|arm)_1k\.jpg", low.name)
        if not match or match[2] == "arm":
            continue
        asset, channel = match.groups()
        variant = asset in {"red_brick_03_cream", "weathered_steel"}
        original = {"red_brick_03_cream": "red_brick_03", "weathered_steel": "rusty_painted_metal"}.get(asset, asset)
        out = low.with_name(low.name.replace("_1k.jpg", "_2k.jpg"))
        if out.exists():
            continue
        url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{original}/{original}_{channel}_2k.jpg"
        print(url, flush=True)
        pending = out.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", str(pending)], check=True)
        if variant:
            with Image.open(pending) as image:
                gray = ImageOps.grayscale(image)
                if asset == "red_brick_03_cream":
                    values = [round(255 * (.44 + .47 * min(1, max(0, (value / 255 - .13) / .49)))) for value in range(256)]
                else:
                    values = [round(255 * (.50 + .43 * min(1, value / 249.9) ** (1 / 1.2))) for value in range(256)]
                gray.point(values).convert("RGB").save(out, quality=93)
            pending.unlink()
        else:
            pending.replace(out)
