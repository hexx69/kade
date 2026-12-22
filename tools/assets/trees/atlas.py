"""Draw the original shared foliage and bark sheets. Requires Pillow."""
from math import hypot, sin
from pathlib import Path
from random import Random
import sys
from PIL import Image, ImageDraw

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
rng = Random(3612)
size = 256
leaf = Image.new("RGBA", (size * 6, size * 3))
green = [(106, 128, 49), (134, 148, 68), (159, 136, 60)]


def blade(draw, shape, root, tip, width, tone):
    x, y = root
    dx, dy = tip[0] - x, tip[1] - y
    length = hypot(dx, dy)
    ux, uy = dy / length, -dx / length
    profiles = {
        0: [.05, .5, .8, .45, 1, .47, .78, .35, .52, .21, 0],
        1: [0, .49, .75, .9, 1, .98, .93, .8, .62, .37, 0],
        2: [.03, .44, .18, .75, .24, 1, .25, .81, .19, .53, 0],
        3: [0, .55, .8, .94, 1, .95, .8, .7, .52, .25, 0],
        4: [.15, .84, 1, .94, .87, .78, .67, .56, .41, .23, 0],
        5: [0, .3, .51, .7, .83, .98, 1, .89, .66, .34, 0],
    }
    t = lambda f, w: (x + dx*f + ux*w, y + dy*f + uy*w)
    halves = []
    for side in (-1, 1):
        points = [t(i / 20, width * side * (profiles[shape][i//2] if i % 2 == 0
                   else (profiles[shape][i//2]+profiles[shape][i//2+1]) * .46)) for i in range(21)]
        halves.append(points)
        offset = rng.randint(-10, 12) + side*4
        draw.polygon(points, fill=tuple(max(0, c+offset) for c in tone)+(255,))
    draw.line([root, tip], fill=tuple(c+17 for c in tone)+(255,), width=1)
    for points in halves:
        for i in range(3, 17, 3):
            end = points[i]
            start = t((i-2)/20, 0)
            draw.line([start, end], fill=tuple(c+7 for c in tone)+(255,), width=1)


for shape in range(6):
    for shade, tone in enumerate(green):
        tile = Image.new("RGBA", (size,size), tone+(0,))
        d = ImageDraw.Draw(tile)
        # Three overlapping sprays leave large clear windows between terminal twigs.
        base = (125, 237)
        for tx, ty in [(41, 82), (130, 20), (213, 60)]:
            d.line([base, (tx, ty)], fill=(107, 92, 50, 255), width=2)
            for j in range(7 if shape == 1 else 5):
                f = .2 + j*(.72/(6 if shape == 1 else 4))
                x, y = base[0]+(tx-base[0])*f, base[1]+(ty-base[1])*f
                for side in (-1, 1):
                    reach = (22 if shape == 1 else 38) * rng.uniform(.7, 1.15)
                    tip = (max(5,min(250,x+side*reach)), max(5,y-reach*.64))
                    blade(d, shape, (x,y), tip, reach*(.19 if shape == 1 else .38), tone)
        leaf.paste(tile, (shape*size,shade*size))
leaf.save(out/"tree-leaf.png")

# The mesh reads either horizontal band after rotation. Distorted cells model peeled plane
# bark; compressed channels and broken lenticels model younger fissured bark.
n = 512
color = Image.new("RGB",(n,n))
rough = Image.new("RGB",(n,n))
height = [0.] * (n*n)
seeds = [(rng.uniform(0,n),rng.uniform(0,n),rng.randrange(6)) for _ in range(68)]
plane = [(193,181,146),(147,140,112),(171,161,127),(111,111,84),(184,177,151),(130,123,102)]
for y in range(n):
    for x in range(n):
        yd = y % 256
        wave = sin(x*.04+yd*.035)*11 + sin(yd*.097-x*.056)*5
        if y < 256:
            u, v = (x+wave)%n, yd*1.95+sin(x*.09)*12
            ds = sorted(((min(abs(u-a),n-abs(u-a)))**2 + (v-b)**2,k) for a,b,k in seeds)[:2]
            color0 = plane[ds[0][1]]
            h = min(1., (ds[1][0]-ds[0][0])/290) * .6
        else:
            grooves = abs(sin(yd*.267+sin(x*.036+yd*.075)*1.3+sin(x*.117+yd*.123)*.52))
            h = min(1., grooves*2.7)*.7 + sin(x*.052+yd*.14)*.11
            color0 = (107, 96, 81)
        detail = rng.uniform(-.11,.11)
        height[y*n+x] = h+detail*.26
        color.putpixel((x,y), tuple(min(255,max(0,int(c+13*h+detail*92))) for c in color0))
        rough.putpixel((x,y), (255,int(204+h*44),0))
normal = Image.new("RGB",(n,n))
for y in range(n):
    for x in range(n):
        a = height[y*n+(x-1)%n] - height[y*n+(x+1)%n]
        b = height[(y+1)%n*n+x] - height[(y-1)%n*n+x]
        d = (1+a*a+b*b)**.5
        normal.putpixel((x,y), (int(128-b/d*127),int(128+a/d*127),int(128+127/d)))
color.transpose(Image.Transpose.ROTATE_90).save(out/"tree-bark.jpg", quality=92)
normal.transpose(Image.Transpose.ROTATE_90).save(out/"tree-bark-normal.png")
rough.transpose(Image.Transpose.ROTATE_90).save(out/"tree-bark-roughness.png")
