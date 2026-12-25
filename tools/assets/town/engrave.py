"""Bake 1024 px linear tone sheets from Poly Haven CC0 scans.

Run in the game checkout under the server heavy-job wrapper. JPEGs stay in .cache/town/scans.
Each WebP packs three ink variants, with equal mean tones so the variation survives mipmapping.
"""
import argparse
import io
import json
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageFilter

SOURCES = {
    "paving": ("worn_tile_floor", .90, .92),
    "block": ("rough_block_wall", .90, .94),
    "rubble": ("rustic_stone_wall", .89, 1.00),
    "plaster": ("rough_plaster_broken", .92, .78),
    "tile": ("clay_roof_tiles_02", .91, .80),
    "wood": ("weathered_planks", .87, .94),
    "pottery": ("planter_pot_clay", .94, .70),
    "cloth": ("denim_fabric", .94, .58),
    "iron": ("rusty_metal_sheet", .87, .84),
}
SIZE = 1024
CACHE = Path(".cache/town/scans")
OUTPUT = Path("src/kade/assets/surface")


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as response:
        return response.read()


def scan(source, files, channel):
    info = files.get(channel, {}).get("1k", {})
    variant = info.get("jpg") or info.get("png")
    if variant is None:
        return None
    path = CACHE / f"{source}-{channel}"
    if not path.exists():
        path.write_bytes(fetch(variant["url"]))
    with Image.open(io.BytesIO(path.read_bytes())) as image:
        return image.convert("L").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def blur(image, radius):
    # Filtering a padded copy keeps the first and last texels neighbours.
    values = np.asarray(image)
    pad = int(radius * 4 + 1)
    padded = Image.fromarray(np.pad(values, pad, mode="wrap"))
    return np.asarray(padded.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32)[pad:-pad, pad:-pad]


def engrave(surface, source, mean, strength):
    meta = json.loads(fetch(f"https://api.polyhaven.com/files/{source}"))
    diffuse = scan(source, meta, "Diffuse")
    height = scan(source, meta, "Displacement")
    if height is None:
        height = diffuse
    mark = np.asarray(diffuse, dtype=np.float32) - blur(diffuse, 7)
    grain = blur(height, 1.1) - blur(height, 5)
    wear = blur(diffuse, 8) - blur(diffuse, 40)
    mark = .57 * mark + .7 * grain
    if surface == "paving":
        # The mesh supplies real slab joints. Suppress long straight cuts from the scan
        # while retaining local chips and irregular fractures inside each slab.
        for axis in (0, 1):
            linear = sum(np.roll(mark, offset, axis=axis) for offset in range(-100, 101, 5)) / 41
            mark -= linear * .93
        wear *= .45
    y, x = np.mgrid[:SIZE, :SIZE]
    channels = []
    for variant in range(3):
        # Only strokes on a ridge or cut get the darkest ink. Sparse strokes in the lights follow the grain.
        bands = (y * (38 + 4 * variant) + x * (2 + variant)) * (2 * np.pi / SIZE)
        hatch = np.sin(bands + wear * .15)
        score = mark + wear * (.12 + variant * .075) + hatch * (1.2 + variant * .7)
        shallow, cut, crack = np.percentile(score, [30, 9, 1.1])
        tone = np.ones_like(score)
        tone[score < shallow] = 1 - .14 * strength
        tone[score < cut] = 1 - .48 * strength
        tone[score < crack] = 1 - .90 * strength
        tone += mean - tone.mean()
        # Select different parts of the scan for adjacent stones and preserve the grain direction.
        tone = np.roll(tone, (variant * 277, variant * 421), axis=(0, 1))
        channels.append(np.clip(np.rint(tone * 255), 0, 255).astype(np.uint8))
    path = OUTPUT / f"{surface}-ink.webp"
    Image.fromarray(np.stack(channels, axis=-1)).save(path, lossless=True, method=5)
    print(f"{surface}  {source}  {path.stat().st_size:,} bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("surfaces", nargs="*")
    surfaces = parser.parse_args().surfaces or list(SOURCES)
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for surface in surfaces:
        engrave(surface, *SOURCES[surface])
