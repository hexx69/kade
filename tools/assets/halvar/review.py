"""Collect the remote photographs into a compact visual review."""
from pathlib import Path
import sys

from PIL import Image, ImageOps

sys.path.insert(0, str(Path.cwd() / "../kade2"))
from review import board

directory, reference = map(Path, sys.argv[1:])


def shot(group, frame, width, height=1000):
    with Image.open(directory / f"{group}-{frame}.png") as im:
        x, y = im.width // 2, im.height // 2
        return im.crop((x - width // 2, y - height // 2, x + width // 2, y + height // 2))


sheet = Image.open(reference).resize((780, 487))
turn = []
for i, (name, box) in enumerate((("Front", (205, 26, 352, 447)),
                                 ("Side", (363, 26, 479, 451)),
                                 ("Back", (478, 26, 619, 452))), 1):
    im = shot("pose", i, 520, 1080)
    im = ImageOps.mirror(im) if i == 2 else im
    turn.extend(((name, im), ("Concept", sheet.crop(box))))
board(turn, (200, 402), 6, directory / "turnaround.jpg")
board([("Face", shot("pose", 4, 750)), ("Concept", sheet.crop((0, 20, 205, 272))),
       ("Mail", shot("pose", 5, 900)), ("Cloak", shot("pose", 6, 900))],
      (260, 300), 4, directory / "details.jpg")
board([(label, shot("pose", i, 850)) for i, label in enumerate(
       ("Run", "Run", "Crouch", "Arms up", "Walk fixture"), 7)] +
      [("15 m", shot("pair", 1, 460, 460)), ("60 m", shot("pair", 2, 250, 250))],
      (205, 240), 4, directory / "poses.jpg")
