"""Label the Cycles frames and assemble contact sheets on the build host."""
from pathlib import Path
from PIL import Image, ImageDraw
import sys

directory=Path(sys.argv[1])
frames=sorted(p for p in directory.glob('*.jpg') if p.stem not in ('pavement','contact') and not p.stem.startswith('sheet-'))
for start in range(0,len(frames),12):
    images=frames[start:start+12]
    canvas=Image.new('RGB',(1440, ((len(images)+3)//4)*274),(27,27,26))
    label=ImageDraw.Draw(canvas)
    for i,path in enumerate(images):
        with Image.open(path) as photo:
            photo.thumbnail((356,248))
            x=i%4*360
            y=i//4*274
            canvas.paste(photo,(x+(360-photo.width)//2,y))
            label.text((x+10,y+248),path.stem,fill=(248,242,224))
    canvas.save(directory/f'sheet-{start//12+1}.jpg',quality=90)
