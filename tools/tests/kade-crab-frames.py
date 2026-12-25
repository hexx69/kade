"""Extract the first readable occurrence of each fight phase from a WebGPU review."""
import io
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

directory = Path(sys.argv[1])
result = next(line[6:] for line in (directory / "crab.log").read_text().splitlines() if line.startswith("eval: "))
events = json.loads(result)["events"]
film = directory / "crab.webm"
phases = [
    ("entrance", 1550, "Entrance"), ("snap", 490, "Snap wind-up"), ("sweep", 680, "Big claw wind-up"),
    ("tipped", 520, "Parried"), ("tiles", 650, "Tile wind-up"), ("roof", 2130, "Roof before the jump"),
    ("jump", 290, "Jump"), ("finish", 580, "Takedown"), ("dead", 1100, "Settled roof"),
]
sheet = Image.new("RGB", (1260, 777), "#211b17")
draw = ImageDraw.Draw(sheet)
font = ImageFont.truetype("DejaVuSerif.ttf", 14)
for i, (phase, offset, label) in enumerate(phases):
    starts = [event[0] for event in events if event[1] == phase]
    start = (starts[-1] if phase == "jump" else starts[0]) if starts else None
    x, y = i % 3 * 420, i // 3 * 259
    if start is not None:
        time = (start + offset) / 1000
        data = subprocess.check_output([
            "ffmpeg", "-v", "error", "-threads", "2", "-ss", str(time), "-i", str(film),
            "-vf", "scale=420:236", "-frames:v", "1", "-f", "image2pipe",
            "-c:v", "mjpeg", "-threads", "1", "pipe:1",
        ])
        sheet.paste(Image.open(io.BytesIO(data)), (x, y))
        label += f" · {time:.2f} s"
    else:
        label += " · unrecorded"
    draw.text((x + 9, y + 239), label, font=font, fill="#f0e4d8")
sheet.save(directory / "crab-sheet.jpg", quality=88, optimize=True)
