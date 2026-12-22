"""Patch the approved hardware and iron atlases without changing asset IDs."""
import hashlib
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7

from convert import CONTRACT
from lod_pass import lod_stream, raw_pack
from mips import ColourMips, decode_bc7, resize, rgba
from pack import VERT, read, require
from repack_mips import uv_regions
from round6_iron import COVER, linear, replace_chart, srgb
from tree_cards import channel

WIRE = 174
WIRE_CHART = (768, 0, 1024, 1024)
COVER_CHART = (0, 0, 340, 340)
LUMA = np.array((.2126, .7152, .0722))


def wire_mips(surface, blob, target, pack):
    x, y, right, bottom = WIRE_CHART
    size = surface['size']
    base = channel(surface, blob, 'a')
    green = np.asarray(base.getchannel('G'), dtype=np.float32)
    # The registered JPEG has black apertures and coloured wire. Recover
    # coverage from the packed scan so it follows the already baked UVs.
    alpha = np.clip((green - 12) / 54, 0, 1)
    base.putalpha(Image.fromarray(np.rint(alpha * 255).astype(np.uint8)))
    filtered = ColourMips(base, [(x, y, right-x, bottom-y)])
    coverage = np.mean(alpha[y:bottom, x:right] >= .5)
    settings = BC7EncSettings.from_profile('alpha_basic')
    for level, mip in enumerate(surface['a']):
        width = size >> level
        data = blob[mip['offset']:mip['offset']+mip['bytes']]
        original = decode_bc7(data, width)
        left = int(x * width / size)
        box = (left, 0, width, width)
        colour = filtered.at(width).crop(box) if width >= 16 else original.crop(box)
        mask = resize(filtered.alpha, width)[:, left:]
        if 16 <= width < size:
            # Rank the filtered pattern against the actual .50 shader cutoff.
            # Once individual strands disappear, fade the last sparse samples.
            retained = coverage * np.clip((width - 16) / 48, 0, 1)
            count = max(1, round(retained * mask.size))
            threshold = np.partition(mask.ravel(), -count)[-count]
            mask = np.clip(.5 + (mask - threshold) * 4, 0, 1)
            if retained == 0:
                mask *= 0
            elif width < 64:
                mask *= .85
        elif width < 16:
            mask = np.zeros_like(mask)
        colour.putalpha(Image.fromarray(np.rint(mask * 255).astype(np.uint8)))
        original.paste(colour, box)
        physical = max(4, width)
        block_left = left // 4 * 4
        blocks = original.resize((physical, physical), Image.Resampling.NEAREST).crop(
            (block_left, 0, physical, physical))
        encoded = compress_blocks_bc7(RGBASurface(blocks.tobytes(), blocks.width, physical), settings)
        payload = bytearray(data)
        row_bytes = blocks.width * 4
        for row in range(physical // 4):
            offset = row * physical * 4 + block_left * 4
            payload[offset:offset+row_bytes] = encoded[row*row_bytes:(row+1)*row_bytes]
        decoded = np.asarray(decode_bc7(payload, width).getchannel('A'))[:, left:]
        print(f'wire mip {width:4}: {np.mean(decoded >= 128):.1%} passes cutoff')
        target['a'].append(dict(offset=pack.add(payload, 256), bytes=len(payload)))


def tune_cover(a, b):
    colour = np.asarray(a.crop(COVER_CHART), dtype=np.float32) / 255
    pbr = np.asarray(b.crop(COVER_CHART), dtype=np.float32) / 255
    luma = linear(colour[:, :, :3]) @ LUMA
    polished = np.clip((luma - .072) / .055, 0, 1)
    # A dark oxidised casting with brighter, smoother high spots. The full
    # instance tint applies in linear light, after the sRGB texture decode.
    value = .109 + .094 * polished + .013 * np.clip((luma - .060) / .015, 0, 1)
    colour[:, :, :3] = srgb(value[:, :, None] * np.array((1.02, 1.0, .98)))
    # The opening sees the lid at a grazing angle. Keep the cast faces rough
    # enough to break up the sky reflection, with a broader sheen on worn edges.
    pbr[:, :, 2] = .97 - .13 * polished
    pbr[:, :, 3] = .88 + .10 * polished
    a.paste(rgba(colour), COVER_CHART)
    b.paste(rgba(pbr), COVER_CHART)


def rebuild(path, folder):
    index, blob = read(path.read_bytes(), CONTRACT)
    materials = {m['id']: m for m in index['materials']}
    if WIRE in materials:
        material = materials[WIRE]
        require(material['kind'] == 'glass', 'Expected the original wire material')
        material['kind'] = 'masked'
        cover = None
    else:
        cover = next(m for m in index['meshes'] if m['name'] == COVER)
        material = materials[cover['lods'][0]['parts'][0]['material']]
        require(material['tintable'], 'Expected a tintable cover')

    surface = next(s for s in index['surfaces'] if s['id'] == material['surface'])
    selection = dict(index, materials=[dict(material, kind='masked')])
    x, y, w, h = uv_regions(selection, blob, surface['id'], surface['size'])[0]
    left, top, right, bottom = COVER_CHART if cover else WIRE_CHART
    require(left <= x and top <= y and x+w <= right and y+h <= bottom, 'Material UV chart moved')
    keys = ('a', 'b') if cover else ('a',)
    result = raw_pack(dict(index, surfaces=[
        dict(s, **{key: [] for key in keys}) if s is surface else s for s in index['surfaces']]), blob)
    if cover:
        a, b = (channel(surface, blob, key) for key in keys)
        tune_cover(a, b)
        replace_chart(result, surface, blob, a, b, COVER_CHART)
    else:
        target = next(s for s in result.index['surfaces'] if s['id'] == surface['id'])
        wire_mips(surface, blob, target, result)

    for mesh in index['meshes']:
        levels = []
        for lod in mesh['lods']:
            screen, vertices, skin, triangles, parts = lod_stream(lod, blob)
            if mesh is cover:
                vertices = b''.join(VERT.pack(*row[:-2], 255, row[-1]) for row in VERT.iter_unpack(vertices))
            levels.append((screen, vertices, skin, triangles, parts))
        result.mesh({k: v for k, v in mesh.items() if k != 'lods'}, levels)
    output = result.bytes()
    read(output, CONTRACT)
    filename = f'{path.stem.rsplit("-", 1)[0]}-{hashlib.sha256(output).hexdigest()[:16]}.kpk'
    (folder / filename).write_bytes(output)
    print(f'{path.name} -> {filename}')


if __name__ == '__main__':
    output, *inputs = map(Path, sys.argv[sys.argv.index('--')+1:])
    output.mkdir(parents=True, exist_ok=True)
    for source in inputs:
        rebuild(source, output)
