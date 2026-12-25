"""Collect the terrace captures, scaled reference crops and pose overlays."""
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageOps

folder, reference, hero = sys.argv[1:]
folder = Path(folder)
concept = Image.open(reference).convert("RGB")
cells = (192, 218)
head = (192, 192)
board = Image.new("RGB", (7 * cells[0], 3 * cells[1]), "#d8cebd")
draw = ImageDraw.Draw(board)
frames = sorted(folder.glob("head-*.png"), key=lambda path: int(path.stem.split("-")[-1]))
if len(frames) != 15:
    raise ValueError(f"Expected 15 review frames, found {len(frames)}")

def tile(image, column, row, label, size=head):
    image = ImageOps.contain(image, size, Image.Resampling.LANCZOS)
    x, y = column * cells[0], row * cells[1]
    board.paste(image, (x + (cells[0] - image.width) // 2, y))
    draw.text((x + 5, y + 196), label, fill="#251e18")

def crop(image, box):
    w, h = image.size
    a, b, c, d = box
    return image.crop((int(a * w), int(b * h), int(c * w), int(d * h)))

refs = {
    "kade": ((.036, .470, .197, .817), (.024, .011, .191, .385), (.702, .024, .787, .180)),
    "halvar": ((.30, .061, .39, .204), (.008, .032, .259, .539), (.507, .056, .566, .184)),
}
for i, label in enumerate(("front", "three-quarter", "side")):
    frame = crop(Image.open(frames[i]).convert("RGB"), (.31, .075, .69, .80))
    ref = crop(concept, refs[hero][i])
    if i == 2:
        ref = ImageOps.mirror(ref)
    tile(frame, i, 0, label)
    tile(ref, i, 1, f"Sheet · {label}")
    overlay = Image.blend(ImageOps.pad(ref, head), ImageOps.pad(frame, head), .5)
    tile(overlay, i + 3, 1, f"Overlay · {label}")
for i, label in enumerate(("1.5 m", "3 m", "8 m", "15 m")):
    image = Image.open(frames[i + 3])
    if i == 0:
        image = crop(image, (.30, .04, .70, .78))
    tile(image, i + 3, 0, label)
for i, label in enumerate(("Blink", "Speech", "Look left", "Look right", "Anger", "Pain")):
    frame = crop(Image.open(frames[i + 7]), (.32, .21, .68, .73))
    tile(frame, i, 2, label)
tile(Image.open(frames[13]), 6, 2, "Silhouette · 3 m")
tile(crop(Image.open(frames[14]), (.28, .06, .72, .86)), 6, 1, "Clothing · 1.5 m")
board.save(folder / "heads.jpg", quality=90)
