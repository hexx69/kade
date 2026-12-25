"""Project the Kevin stalk proportions into four side views and a top-view tile."""
from math import cos, pi, sin
from pathlib import Path
from random import Random
from sys import argv

from PIL import Image, ImageDraw

SIZE = 256
sheet = Image.new("RGBA", (SIZE * 4, SIZE))
for variant in range(4):
    r = Random(770 + variant)
    cell = Image.new("RGBA", (SIZE, SIZE), (168, 146, 109, 0))
    draw = ImageDraw.Draw(cell)
    for i in range(28):
        x = r.uniform(.075, .91)
        h = r.uniform(.82, 1.08) / 1.32
        bend = r.uniform(.04, .24) * cos(r.uniform(0, 2*pi)) * .68
        light = .64 + .36 * (i / 27)
        def point(t):
            return ((x + bend*t**2.4) * SIZE, (1.0 - h*t + .10*abs(bend)*t**4) * SIZE)
        def tone(height, bias=1):
            value = min(255, round((108 + 123 * height) * light * bias))
            return (value, round(value*.915), round(value*.784), 255)
        for j in range(7):
            draw.line([point(j/7), point((j+1)/7)], fill=tone(j/7), width=2)
        for j in range(2):
            t = r.uniform(.25,.60)
            sx, sy = point(t)
            run = r.uniform(.10,.23)*SIZE*r.choice([-1,1])
            draw.polygon([(sx,sy),(sx+run*.52,sy-10),(sx+run,sy+9),(sx+run*.52,sy-6)], fill=tone(t,.91))
        ex, ey = point(1)
        for k in range(11):
            side = -1 if k%2 else 1
            grain_x, grain_y = ex + side*2.3 - bend*k, ey - k*1.93
            draw.ellipse((grain_x-1.4, grain_y-2.3,grain_x+1.4,grain_y+2.5), fill=tone(.95+k*.006,1.04))
            draw.line((grain_x,grain_y,grain_x+side*r.uniform(4,11)+bend*20,grain_y-r.uniform(14,25)), fill=tone(.97),width=1)
    sheet.paste(cell, (variant*SIZE, 0))

root = Path(argv[1])
sheet.save(root / "wheat.webp", lossless=True, method=5, exact=True)
r = Random(180)
top = Image.new("RGB",(SIZE,SIZE),(120,102,76))
draw = ImageDraw.Draw(top)
for _ in range(6900):
    x,y = r.randrange(SIZE),r.randrange(SIZE)
    n = r.randint(93,189)
    dx,dy = r.randint(-3,3),r.randint(2,11)
    for ex in (-SIZE,0,SIZE):
        for ey in (-SIZE,0,SIZE):
            draw.line((x+ex,y+ey,x+ex+dx,y+ey-dy), fill=(n,round(n*.883),round(n*.724)),width=1)
top.save(root / "wheat-ground.webp", quality=85)
