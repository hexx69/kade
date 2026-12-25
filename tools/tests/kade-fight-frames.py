"""Make the impact review sheet from the live WebGPU film and its device-input log."""
import io
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

directory = Path(sys.argv[1])
record = next(line.removeprefix("eval: ") for line in (directory / "won.log").read_text().splitlines() if line.startswith("eval: "))
events = json.loads(record)["events"]
film = directory / "won.webm"
font = ImageFont.truetype("DejaVuSerif.ttf", 15)


def find(name, after=0, before=40000, state=None):
    return next((e[0] for e in events if e[1] == name and after <= e[0] < before
                 and (state is None or (len(e) == 4) == state)), None)


def attack(move, prep, hit, end):
    for e in events:
        if e[1] != move or len(e) != 4:
            continue
        start = e[0]
        contact = find("body", start + hit - 85, start + hit + 110, False)
        if move == "heavy":
            contact = find("heavy", start + hit - 85, start + hit + 110, False)
        if contact is not None:
            return [start + prep, contact, start + end]
    return None


parry = find("parry")
evade = find("dodge", state=True)
finish = find("takedown", state=True)
values = [
    ("Light", attack("light1", 95, 200, 394)),
    ("Heavy", attack("heavy", 350, 480, 920)),
    ("Parry", [parry - 160, parry, parry + 170] if parry is not None else None),
    ("Dodge", [evade - 95, evade + 130, evade + 480] if evade is not None else None),
    ("Takedown", [finish + 290, finish + 570, finish + 1220] if finish is not None else None),
]
sheet = Image.new("RGB", (1920, 1080), (44, 33, 27))
draw = ImageDraw.Draw(sheet)
for column, (move, frames) in enumerate(values):
    for row, phase in enumerate(("wind-up", "contact", "end")):
        x, y = column * 384, row * 360
        if frames:
            image = subprocess.check_output([
                "ffmpeg", "-v", "error", "-threads", "2", "-ss", str(frames[row] / 1000), "-i", str(film),
                "-vf", "crop=760:600:(iw-760)/2:(ih-600)/2,scale=378:298", "-frames:v", "1", "-f", "image2pipe",
                "-c:v", "mjpeg", "-threads", "1", "pipe:1",
            ])
            sheet.paste(Image.open(io.BytesIO(image)), (x + 3, y + 12))
            label = f"{move} · {phase} · {frames[row] / 1000:.2f} s"
        else:
            label = f"{move} · no confirmed contact on film"
        draw.text((x + 11, y + 322), label, font=font, fill="#ead5b5")
sheet.save(directory / "film-frames.jpg", quality=86, optimize=True)
