"""Bake Rocketbox FBX textures into glTF texture conventions."""
import sys
from PIL import Image, ImageOps

source, output, kind, limit = sys.argv[1:]
with Image.open(source) as source_image:
    image = source_image.convert("RGBA" if kind == "mask" else "RGB")
    image.thumbnail((int(limit), int(limit)), Image.Resampling.LANCZOS)
    image = ImageOps.flip(image)
    if kind == "mask":
        if image.getchannel("A").getextrema() == (255, 255):
            raise ValueError(f"Alpha material without source alpha: {source}")
        image.save(output, optimize=True)
    else:
        if kind == "normal":
            red, green, blue = image.split()
            image = Image.merge("RGB", (red, ImageOps.invert(green), blue))
        elif kind == "roughness":
            roughness = ImageOps.grayscale(image).point(lambda value: round(166 - value * .15))
            zero = Image.new("L", image.size)
            image = Image.merge("RGB", (zero, roughness, zero))
        image.save(output, quality=92, subsampling=0)
