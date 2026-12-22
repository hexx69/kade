"""Inspect the first 24 packed looks at the crowd camera distance."""
import json
import math
from pathlib import Path
import sys

from PIL import Image, ImageDraw
from convert import BONE, blender
from rest import BX, NECK, WRIST
from review import load_stage, reconstruct, street
from shapes import clear


def render(directory):
    target = Path('review/round5')
    target.mkdir(exist_ok=True)
    manifest = json.loads((directory/'index.json').read_text())
    looks = sorted((look for look in manifest['looks'] if look['look'] <= 24),
                   key=lambda look: look['look'])
    catalog = {row['id']: row['name'] for row in manifest['catalog']}
    used = {catalog[part['mesh']] for look in looks for part in look['parts']}
    assets = load_stage(None, used, directory=directory)
    columns, width, height = 6, 192, 242
    sheet = Image.new('RGB', (columns*width, math.ceil(len(looks)/columns)*(height+21)), '#182027')
    draw = ImageDraw.Draw(sheet)
    for i, look in enumerate(looks):
        clear()
        for part in look['parts']:
            asset = assets[catalog[part['mesh']]]
            mesh = reconstruct(*asset, tint=part['tint'])
            if asset[0].get('slot') == 'accessory':
                bone = asset[0]['bone']
                if bone == BONE['HEAD']:
                    mesh.location = blender((0, NECK+.144375, 0))
                if bone == BONE['HAND_L']:
                    mesh.location = blender((-BX, WRIST-.06125, 0))
        filename = f'cast-{look["look"]:02d}.png'
        street((0,1.46,0), (.40,1.49,-3.0), 17, f'round5/{filename}',
               night=False, width=width, height=height, samples=5, match='late sun')
        x, y = (i % columns)*width, (i // columns)*(height+21)
        with Image.open(target/filename) as image:
            sheet.paste(image, (x,y))
        draw.text((x+5, y+height+3), f'{look["look"]:02d} {look["name"]}')
    sheet.save(target/'first-24.jpg', quality=90)


if __name__ == '__main__':
    render(Path(sys.argv[sys.argv.index('--') + 1]))
