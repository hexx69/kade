"""Remove the remaining shirt artwork from the packed jacket outfit."""
from pathlib import Path
import sys

from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7
import random

from PIL import Image, ImageDraw, ImageFilter
from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from mips import ColourMips, MaterialMips, decode_bc7
from pack import publish
from round2 import load

# The print and collar UVs share the chest chart with nearby jacket fabric.
CHEST = ((476, 423), (548, 423), (555, 452), (542, 495),
         (530, 550), (519, 590), (506, 590), (496, 550),
         (486, 500), (470, 453))


def mapped_images(index, blob, mesh):
    mid = mesh['lods'][0]['parts'][0]['material']
    sid = next(m['surface'] for m in index['materials'] if m['id'] == mid)
    surface = next(s for s in index['surfaces'] if s['id'] == sid)
    size = surface['size']
    images = [decode_bc7(blob[m['offset']:m['offset']+m['bytes']], size)
              for key in ('a', 'b') if (m := surface[key][0])]
    return sid, images


def encode(pack, image, mips):
    settings = BC7EncSettings.from_profile('alpha_basic')
    result = []
    for i in range(image.width.bit_length()):
        width = image.width >> i
        mip = mips.at(width)
        if width < 4:
            mip = mip.resize((4, 4), Image.Resampling.NEAREST)
        data = compress_blocks_bc7(RGBASurface(mip.tobytes(), mip.width, mip.height), settings)
        result.append(dict(offset=pack.add(data, 256), bytes=len(data)))
    return result


def clear_artwork(images):
    colour, data = images
    scale = colour.width / 1024
    mask = Image.new('L', colour.size)
    ImageDraw.Draw(mask).polygon([(round(x*scale), round(y*scale)) for x, y in CHEST], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.4*scale))
    colours = colour.copy()
    clean_data = data.copy()
    # The print is finer than the original cloth folds in albedo. Remove
    # isolated marks without replacing the chart's colour or fabric shading.
    filtered = colour.filter(ImageFilter.MedianFilter(11))
    rng = random.Random(2026)
    for y in range(round(418*scale), round(596*scale)):
        for x in range(round(465*scale), round(560*scale)):
            if not mask.getpixel((x, y)):
                continue
            colours.putpixel((x, y), filtered.getpixel((x, y)))
            # Ink was baked into the original normal and roughness charts.
            # A low-amplitude fabric grain avoids copying printed relief.
            clean_data.putpixel((x, y), (128+rng.randrange(-2, 3),
                                         128+rng.randrange(-2, 3),
                                         194+rng.randrange(-4, 5), 0))
    colour.paste(colours, mask=mask)
    data.paste(clean_data, mask=mask)


def run(directory, action, output):
    for path, index, blob in load(directory):
        outfit = next((m for m in index['meshes'] if m['name'] == 'character/kade'), None)
        if outfit is None:
            continue
        sid, images = mapped_images(index, blob, outfit)
        if action == 'inspect':
            for key, image in zip(('colour', 'surface'), images):
                image.save(output / f'shirt-{key}.png')
            return
        clear_artwork(images)
        pack = raw_pack(dict(index, surfaces=[dict(s, a=[], b=[]) if s['id'] == sid else s
                                              for s in index['surfaces']]), blob)
        surface = next(s for s in pack.index['surfaces'] if s['id'] == sid)
        a, b = images
        surface['a'] = encode(pack, a, ColourMips(a, ()))
        surface['b'] = encode(pack, b, MaterialMips(b))
        for mesh in index['meshes']:
            pack.mesh({k: v for k, v in mesh.items() if k != 'lods'},
                      [lod_stream(level, blob) for level in mesh['lods']])
        publish([pack], directory, 'round5-shirt', CONTRACT, replace_files=[path.name])
        return
    raise ValueError('Kade jacket is missing')


if __name__ == '__main__':
    directory, action, output = sys.argv[sys.argv.index('--') + 1:]
    run(Path(directory), action, Path(output))
