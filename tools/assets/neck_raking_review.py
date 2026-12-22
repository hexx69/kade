"""Measure packed neck seams under oblique light across the published looks."""
import argparse
import json
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

import neck_review as gap
from neck_fit import SEGMENTS, TURN, rim

# At 1.5 m and 45 degrees vertical on a 1080p frame. Crop around
# the neck without magnifying the subject.
gap.PIXELS_PER_METRE = 1080 / (3 * math.tan(math.radians(22.5)))
VIEWS = {'Front': (0,0,-1), 'Three-quarter': (.707,0,-.707), 'Side': (1,0,0)}
LUMA = np.array((.2126, .7152, .0722))
LUMA_LIMIT = 14      # Maximum 95th-percentile display-luma jump, in 8-bit levels.
OUTLINE_LIMIT = 2.5  # Maximum outward step in millimetres.
POSE = gap.POSES['rest']


def capture(head, outfit, view):
    image = np.full((*gap.SIZE[::-1],3), (38,57,68), dtype=np.uint8)
    depth = np.full(gap.SIZE[::-1], -np.inf)
    labels = np.zeros(gap.SIZE[::-1], dtype=np.uint8)
    light = np.array((-.89*view[2]+.34*view[0], .30, .89*view[0]+.34*view[2]))
    light /= np.linalg.norm(light)
    for level, is_head in ((outfit,False),(head,True)):
        _, _, (projected, attrs, batches) = gap.render_level(level,POSE,view,is_head)
        for i, (faces, texture) in enumerate(batches):
            tag = 1 if is_head else 2+i
            # The diagnostic shading uses the packed normals and base color.
            mask_depth = depth.copy()
            gap.raster(projected,faces,mask_depth,labels,tag)
            gap.raster(projected,faces,depth,image,None,attrs,texture,light)
    return image, depth, labels


def measure(image, depth, labels, body_type, view):
    angles = np.linspace(0, TURN, SEGMENTS*4, endpoint=False)
    seam = gap.project(np.array([rim(body_type,t) for t in angles]),view)
    luma = image @ LUMA
    jumps = []
    for px, py, z in seam:
        x,y = int(px),int(py)
        # A front-visible skin-to-skin edge should own samples on both
        # sides. A cloth neckline or hair occlusion is a separate edge.
        if abs(depth[y,x]-z) > .004 or y < 5 or y >= labels.shape[0]-5:
            continue
        if all(labels[k,x] == q for k,q in ((y-3,1),(y-2,1),(y+2,3),(y+3,3))):
            jumps.append(abs(np.mean(luma[y-3:y-1,x])-np.mean(luma[y+2:y+4,x])))

    bump = 0
    for sign, edge in ((-1,seam[seam[:,0].argmin()]),(1,seam[seam[:,0].argmax()])):
        x,y = map(int,edge[:2])
        def silhouette(row):
            hits = np.flatnonzero(labels[row] == 1)
            hits = hits[abs(hits-x) < 15]
            return None if not len(hits) else sign*(hits[-1] if sign > 0 else hits[0])
        before, after = silhouette(y-8), silhouette(y-3)
        if before is None or after is None:
            continue
        for row in range(y-2,y+2):
            visible = silhouette(row)
            if visible is not None:
                predicted = after+(row-y+3)*(after-before)/5
                bump = max(bump,visible-predicted)
    return (float(np.percentile(jumps,95)) if jumps else None,
            float(bump*1000/gap.PIXELS_PER_METRE))


def review(directory, sheet_path):
    manifest = json.loads((directory/'index.json').read_text())
    catalog = {m['id']:m for m in manifest['catalog']}
    kit = gap.read_kit(directory)
    looks = sorted(manifest['looks'],key=lambda l:l['look'])
    w,h = gap.SIZE
    cols = 3
    row_height = h+30
    sheet = Image.new('RGB',(cols*3*w,math.ceil(len(looks)/cols)*row_height),'#141c23')
    draw = ImageDraw.Draw(sheet)
    failed = []
    measurements = []
    captures = 0
    for i, look in enumerate(looks):
        parts = {catalog[p['mesh']].get('slot'):catalog[p['mesh']] for p in look['parts']}
        head, outfit = parts['head'], parts['outfit']
        body = head['bodyType']
        heads = kit[body]['head'][head['name']]
        outfits = kit[body]['outfit'][outfit['name']]
        sx,sy = i%cols*3*w,i//cols*row_height
        draw.text((sx+4,sy+2),f'{look["look"]:02d} {look["name"]}',fill='white')
        for level, (head_lod, outfit_lod) in enumerate(zip(heads,outfits)):
            for j, (name, view) in enumerate(VIEWS.items()):
                capture_data = capture(head_lod,outfit_lod,view)
                jump,bump = measure(*capture_data,body,view)
                captures += 1
                measurements.append((body, jump, bump))
                if (jump is not None and jump > LUMA_LIMIT) or bump > OUTLINE_LIMIT:
                    failed.append((look['look'],level,name,jump,round(bump,2)))
                if level == 0:
                    x = sx+j*w
                    sheet.paste(Image.fromarray(capture_data[0]),(x,sy+14))
                    value = '—' if jump is None else f'{jump:.1f}'
                    draw.text((x+4,sy+h+15),f'{name}  ΔY {value}  {bump:.1f} mm',fill='white')
    sheet.save(sheet_path,quality=92)
    for body in kit:
        luma = [jump for b,jump,_ in measurements if b==body and jump is not None]
        worst = max(bump for b,_,bump in measurements if b==body)
        print(body, 'luma samples',len(luma),'max p95',max(luma,default=None),'max bump mm',round(worst,2))
    print(f'{captures} renders; {len(failed)} over limits ({LUMA_LIMIT} luma levels, {OUTLINE_LIMIT} mm)')
    print('Over limits:', failed)
    return len(failed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('sheet',type=Path)
    parser.add_argument('--measure-only',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    failures = review(args.directory,args.sheet)
    if failures and not args.measure_only:
        raise ValueError('Raking-light neck audit failed')
