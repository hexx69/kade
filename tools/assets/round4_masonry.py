"""Rebuild wall surfaces in-place in a staged copy of the active manifest."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageFilter

from convert import CONTRACT, GAME
from lod_pass import lod_stream, raw_pack
from masonry_variants import build as variants
from pack import publish, require
from round2 import load
from stock_surfaces import scan

# A fired-clay course plus its bed joint is 75 mm.
FINISHES = {
    GAME['BRICK']: ('red_brick_03', 14 * .075),
    240: ('painted_worn_brick', 20 * .075),
    GAME['FACADE_OLD']: ('plastered_wall_04', 1.80),
}


def finish(source):
    a, b = scan(source)
    rgb = np.asarray(a, dtype=np.float32).copy()
    if source == 'painted_worn_brick':
        # Bring the yellow cast into cream without filling in the exposed clay.
        luminance = np.asarray(a.convert('L'),dtype=np.float32)
        smooth = np.asarray(a.convert('L').filter(ImageFilter.GaussianBlur(5)),dtype=np.float32)
        rgb[:, :, :3] = rgb[:, :, :3] * (.99, 1.015, 1.12) + (8, 8, 12)
        rgb[:, :, :3] += (luminance-smooth)[:,:,None]*.40
    if source == 'plastered_wall_04':
        # Keep the low contrast mottling and keep open damage in placement decals.
        grey = rgb[:, :, :3].mean(axis=2, keepdims=True)
        rgb[:, :, :3] = (grey - grey.mean()) * .93 + (146, 137, 122)
    return Image.fromarray(np.uint8(rgb.clip(0, 255))), b


def build(directory, preview):
    packs, replaced = [], []
    for path, index, blob in load(directory):
        changes = {s['id'] for s in index['surfaces']} & FINISHES.keys()
        if not changes:
            continue
        result = raw_pack(dict(index, surfaces=[s for s in index['surfaces'] if s['id'] not in changes]), blob)
        for sid in sorted(changes):
            source, metres = FINISHES[sid]
            result.surface(sid, source, metres, *finish(source))
        for definition in index['meshes']:
            result.mesh({k: v for k, v in definition.items() if k != 'lods'},
                        [lod_stream(lod, blob) for lod in definition['lods']])
        packs.append(result)
        replaced.append(path.name)
    require(packs, 'No facade surfaces matched')
    publish(packs, directory, 'round4-masonry', CONTRACT, replace_files=replaced)
    variants(directory, preview)


if __name__ == '__main__':
    build(*(Path(arg) for arg in sys.argv[sys.argv.index('--') + 1:]))
