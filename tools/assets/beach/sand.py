"""Bake the CC0 Poly Haven sand displacement into a two-tone engraving."""
import io
import json
import sys
from urllib.request import Request, urlopen

from PIL import Image, ImageChops, ImageFilter, ImageOps

AGENT = "Mozilla/5.0"


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=45) as response:
        return response.read()


asset = json.loads(fetch("https://api.polyhaven.com/files/damp_beach_sand"))
source = asset["Displacement"]["1k"]["png"]["url"]
raw = Image.open(io.BytesIO(fetch(source)))
if raw.mode in {"I", "I;16", "I;16B"}:
    low, high = raw.getextrema()
    samples = bytes(round(255 * (value - low) / max(1, high - low)) for value in raw.getdata())
    relief = Image.frombytes("L", raw.size, samples)
else:
    relief = raw.convert("L")
relief = ImageOps.autocontrast(relief, cutoff=1).resize((512, 512), Image.Resampling.LANCZOS)
# A displaced copy measures the leading edge of each ridge. Softening it gives a wider, printable stroke.
ridge = ImageChops.subtract(relief, ImageChops.offset(relief, 5, -3), offset=128)
ridge = ridge.filter(ImageFilter.GaussianBlur(0.9))
tone = ridge.point(lambda v: 242 if v < 130 else 215 if v < 137 else 167)
tone.save(sys.argv[1], "WEBP", quality=87, method=6)
