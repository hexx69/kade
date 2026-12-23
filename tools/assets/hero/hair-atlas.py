"""Paint a dark tapered scalp and four matching cutout strand swatches."""
from pathlib import Path
from random import Random
import math
import sys
from PIL import Image, ImageDraw

rng = Random(6132)
image = Image.new("RGBA",(1024,512),(29,23,19,0))
scalp = Image.new("RGBA",(512,512))
for y in range(512):
    for x in range(512):
        fade = min(1, max(0, (505-y+rng.uniform(-7,7))/91))
        grain = math.sin(x*.82 + math.sin(y*.026+x*.08)*2.0)*4.7+rng.uniform(-3,3)
        light = max(0, min(1, (y-414)/98))
        scalp.putpixel((x,y),(int(29+grain+light*6),int(23+grain+light*4),
                              int(19+grain+light*3),255 if rng.random() < fade else 0))
image.paste(scalp,(0,0))
for card in range(4):
    patch = Image.new("RGBA",(128,512),(29,23,19,0))
    d = ImageDraw.Draw(patch)
    # The wide bottom edge sits inside the cap. At the tip the locks
    # resolve into tapered filaments that keep the broad card invisible.
    for _ in range(354):
        root = rng.triangular(9,117,65)
        end = rng.uniform(20,128)
        length = rng.triangular(220,507,465)
        value = rng.randint(-10,16) + card * 2
        path = [(root+end*(t/15)**1.45*.20-13*t/15 + 3*math.sin(t/4 + card), 510-length*t/15) for t in range(16)]
        c = (29+value,23+value,19+value,255)
        d.line(path[:13],fill=c,width=rng.choice([1,2,2,3]))
        d.line(path[12:],fill=c,width=1)
    image.paste(patch,(512+128*card,0))
image.save(Path(sys.argv[1]))
