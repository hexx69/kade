"""Feather the two documented Finn fringe cards while preserving scalp coverage."""
import math
from pathlib import Path
import sys

from PIL import Image, ImageDraw
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from mips import decode_bc7
from pack import publish, require
from review import load_stage, reconstruct, street
from round2 import load
from shapes import clear

HAIR = 'character/finn/hair'
DARK_BAND = (640, 151, 768, 183)


def smooth(low, high, value):
    t = min(1, max(0, (value-low)/(high-low)))
    return t*t*(3-2*t)


def soften_mip(payload, size):
    # Each BC7 block outside the source chart is copied bit for bit.
    if size < 32:
        return payload
    image = decode_bc7(payload, size)
    scale = size/1024
    x0, y0, x1, y1 = DARK_BAND
    start_x, start_y = (math.floor(x*scale/4)*4 for x in (x0, y0))
    stop_x, stop_y = (math.ceil(x*scale/4)*4 for x in (x1, y1))
    rect = (start_x, start_y, stop_x, stop_y)
    chart = image.crop(rect)
    for y in range(chart.height):
        sy = (y + start_y + .5)/scale
        for x in range(chart.width):
            sx = (x + start_x + .5)/scale
            fading = (smooth(x0, x0+11, sx) * (1-smooth(x1-10, x1, sx))
                      * smooth(y0, y1, sy))
            if fading <= 0:
                continue
            r,g,b,a = chart.getpixel((x,y))
            chart.putpixel((x,y), (min(255, round(r+14*fading)),
                                   min(255, round(g+11*fading)),
                                   min(255, round(b+8*fading)),
                                   round(a*(1-.70*fading))))
    blocks = compress_blocks_bc7(RGBASurface(chart.tobytes(), chart.width, chart.height),
                                 BC7EncSettings.from_profile('alpha_basic'))
    result = bytearray(payload)
    stride = chart.width*4
    for row in range(chart.height//4):
        source = row*stride
        target = (row+start_y//4)*size*4+start_x*4
        result[target:target+stride] = blocks[source:source+stride]
    return result


def patch(directory):
    for path, index, blob in load(directory):
        hair = next((m for m in index['meshes'] if m['name'] == HAIR), None)
        if hair is None:
            continue
        material = next(m for m in index['materials'] if m['id'] == hair['lods'][0]['parts'][0]['material'])
        sid = material['surface']
        surface = next(s for s in index['surfaces'] if s['id'] == sid)
        require(surface['size'] == 1024 and sid == 277, 'Finn fringe chart changed')
        pack = raw_pack(dict(index, surfaces=[dict(s, a=[]) if s['id'] == sid else s
                                              for s in index['surfaces']]), blob)
        target = next(s for s in pack.index['surfaces'] if s['id'] == sid)
        for level, mip in enumerate(surface['a']):
            data = soften_mip(blob[mip['offset']:mip['offset']+mip['bytes']], 1024 >> level)
            target['a'].append(dict(offset=pack.add(data, 256), bytes=len(data)))
        for mesh in index['meshes']:
            pack.mesh({key: value for key, value in mesh.items() if key != 'lods'},
                      [lod_stream(level, blob) for level in mesh['lods']])
        publish([pack], directory, 'round5-fringe', CONTRACT, replace_files=[path.name])
        return
    raise ValueError('Finn hair missing')


def contact(before, after, level=0):
    level = int(level)
    folder = Path('review/round5')
    folder.mkdir(exist_ok=True)
    names = {'character/kade', 'character/finn/head', HAIR}
    width, height = 300, 325
    sheet = Image.new('RGB', (width*3, (height+22)*2), '#192026')
    labels = ImageDraw.Draw(sheet)
    for row, directory in enumerate((before, after)):
        actors = load_stage(None, names, directory=directory)
        for column, (label, direction) in enumerate((('front', 0), ('quarter', 35), ('side', 85))):
            clear()
            for actor in actors.values():
                reconstruct(*actor, level=min(level, len(actor[0]['lods']) - 1))
            angle = math.radians(direction)
            name = f'finn-lod{level}-{row}-{label}.png'
            street((0,1.54,0), (1.5*math.sin(angle), 1.58, -1.5*math.cos(angle)), 24,
                   f'round5/{name}', night=False, width=width, height=height,
                   samples=12, match='late sun', dry_ground=True)
            x, y = column*width, row*(height+22)
            with Image.open(folder/name) as image:
                sheet.paste(image, (x,y))
            labels.text((x+6, y+height+4), f'{("Current", "Edited")[row]} / {label} / LOD{level}')
    report = f'kade-fringe-lod{level}.jpg' if level else 'kade-fringe-and-shirt.jpg'
    sheet.save(folder/report, quality=93)


if __name__ == '__main__':
    action, *args = sys.argv[sys.argv.index('--') + 1:]
    if action == 'patch':
        patch(Path(args[0]))
    else:
        before, after, *level = args
        contact(Path(before), Path(after), *level)
