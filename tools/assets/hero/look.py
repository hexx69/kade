"""Prepare the source maps inside Blender without re-exporting the skin."""
import sys
from pathlib import Path
import bpy
import numpy as np

source, destination = map(Path, sys.argv[sys.argv.index("--") + 1:])
destination.mkdir(parents=True, exist_ok=True)

for part in ("head", "body", "opacity"):
    for kind in (("color",) if part == "opacity" else ("color", "normal")):
        name = f"m013_{part}_{kind}"
        image = bpy.data.images.load(str(source / (name + ".tga")))
        if kind == "normal":
            image.colorspace_settings.name = "Non-Color"
        pixels = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = pixels.reshape(image.size[1], image.size[0], 4)
        if kind == "normal":
            # Restrict the added texture detail to the smallest scales already in the map.
            rg = pixels[:, :, :2]
            centre = rg - .5
            grain = centre - (np.roll(centre, 1, 0) + np.roll(centre, -1, 0)
                              + np.roll(centre, 1, 1) + np.roll(centre, -1, 1)) * .25
            rg[:] = np.clip(rg + grain * (.35 if part == "head" else .24), .03, .97)
            pixels[:, :, 2] = .5 + .5 * np.sqrt(np.maximum(0, 1 - ((rg * 2 - 1) ** 2).sum(axis=2)))
        if kind == "normal":
            pixels[:, :, 1] = 1 - pixels[:, :, 1]
        image.pixels.foreach_set(np.ascontiguousarray(pixels[::-1]).ravel())
        image.filepath_raw = str(destination / (name + ".png"))
        image.file_format = "PNG"
        image.save()
        print(name, tuple(image.size), flush=True)
        bpy.data.images.remove(image)
