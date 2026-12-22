"""Place exported tree or hero review frames side by side. Requires Pillow."""
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageOps

views, dest = map(Path,sys.argv[1:3])
refs = Path(sys.argv[3]) if len(sys.argv)>3 else None
night = sorted(views.glob('*-3-night.png'))
if night:
    tiles = [(p,p.name.removesuffix('-3-night.png')) for p in night]
    rows = [('3 m / night',tiles[i:i+4]) for i in range(0,len(tiles),4)]
    w,h = 250,340
elif refs:
    names = sorted(p.name.removesuffix('-3-day.png') for p in views.glob('*-3-day.png'))
    cols = [(f'{d}-{light}',f'{d} m / {light}') for d in (3,15,60) for light in ('day','eve')]
    rows = [(name,[(views/f'{name}-{file}.png',label) for file,label in cols]+[
        (refs/f'{name}.jpg','NYC reference')]) for name in names]
    w,h = 212,267
else:
    rows = [(name,[(views/f'{name}-{angle}.png',angle) for angle in ('rear','side','crown','front')])
            for name in ('original','player')]
    w,h = 330,360
canvas = Image.new('RGB',(len(rows[0][1])*w,len(rows)*(h+43)),(25,28,25))
draw = ImageDraw.Draw(canvas)
for i,(name, cols) in enumerate(rows):
    top = i*(h+43)
    draw.text((8,top+5),name,fill='white')
    for j,(file,label) in enumerate(cols):
        if not file.exists():
            continue
        im = ImageOps.contain(Image.open(file).convert('RGB'),(w-5,h-4))
        canvas.paste(im,(j*w+(w-im.width)//2,top+21))
        draw.text((j*w+8,top+h+23),label,fill='white')
canvas.save(dest,quality=92)
