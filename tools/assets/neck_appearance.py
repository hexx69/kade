"""Bake a shared skin finish into the exposed neck charts, preserving their UVs."""
import math

import numpy as np
from PIL import Image, ImageFilter

from mips import ColourMips, MaterialMips, decode_bc7
from neck_fit import CENTRE_Z, TRIANGLE
from pack import VERT
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7

# The blend weights fall off over the adjacent upper neck and chest.
# Authors can still pair any head with any outfit of the same body type.
SKIN_COLOUR = (166, 122, 105)
SKIN_MATERIAL = (128, 128, 154, 0)


def stamp(mask, uv, value):
    lower = np.maximum(0, np.floor(uv.min(axis=0)-1).astype(int))
    upper = np.minimum(mask.shape[0], np.ceil(uv.max(axis=0)+2).astype(int))
    x0,y0 = lower
    x1,y1 = upper
    if x0 >= x1 or y0 >= y1:
        return
    p,q,r = uv
    a,b = q-p
    c,d = r-p
    det = a*d-b*c
    if abs(det) < .01:
        # New ring vertices can share their UVs with the source boundary.
        for (x,y), strength in zip(np.rint(uv).astype(int),value):
            if 0 <= x < mask.shape[1] and 0 <= y < mask.shape[0]:
                mask[y,x] = max(mask[y,x], strength)
        return
    x = np.arange(x0,x1)[None,:]-p[0]
    y = np.arange(y0,y1)[:,None]-p[1]
    u,v = (d*x-c*y)/det,(a*y-b*x)/det
    inside = (u >= -.01) & (v >= -.01) & (u+v <= 1.01)
    blend = value[0] + u*(value[1]-value[0]) + v*(value[2]-value[0])
    box = mask[y0:y1,x0:x1]
    np.maximum(box,np.where(inside,blend,0),out=box)


def add_masks(masks, level, materials, sizes, is_head):
    _, vertices, _, indices, parts = level
    rows = np.array(list(VERT.iter_unpack(vertices)))
    faces = np.array(list(TRIANGLE.iter_unpack(indices)))
    x,y,z = rows[:,:3].T
    height = y - 1.530 - .24*(z-CENTRE_Z)
    radial = np.hypot(x,z-CENTRE_Z)
    if is_head:
        blend = 1 - np.clip((height-.006)/.039,0,1)
        blend[(radial > .084) | (height < -.004)] = 0
    else:
        distance = np.hypot(height,np.maximum(0,radial-.048))
        blend = 1 - np.clip((distance-.007)/.047,0,1)
    blend = blend*blend*(3-2*blend)
    for p in parts:
        material = materials[p['material']]
        if material['kind'] != 'skin':
            continue
        start = p['firstIndex']//3
        selected = faces[start:start+p['indexCount']//3]
        selected = selected[(blend[selected] > 0).any(axis=1)]
        sid = material['surface']
        size = sizes[sid]
        if sid not in masks:
            masks[sid] = np.zeros((size,size),dtype=np.float32)
        for f in selected:
            uv = rows[f,11:13]*size-.5
            if np.ptp(uv,axis=0).max() < size*.4:
                stamp(masks[sid],uv,blend[f])


def bake_finish(pack, index, blob, masks):
    for source in index['surfaces']:
        sid, size = source['id'], source['size']
        if sid not in masks:
            continue
        mask = Image.fromarray(np.rint(255*masks[sid]).astype(np.uint8))
        # Leave the seam finish in place under bilinear and mip filtering,
        # including along split UV edges and very narrow source triangles.
        mask = np.asarray(mask.filter(ImageFilter.MaxFilter(9)),dtype=np.float32)/255
        alpha = mask[:,:,None]
        dest = next(row for row in pack.index['surfaces'] if row['id']==sid)
        for field, finish, mip_builder in (
            ('a', (*SKIN_COLOUR,255), lambda im: ColourMips(im,())),
            ('b', SKIN_MATERIAL, MaterialMips),
        ):
            base = source[field][0]
            image = decode_bc7(blob[base['offset']:base['offset']+base['bytes']],size)
            pixels = np.asarray(image,dtype=np.float32)
            mixed = np.rint(pixels + (np.array(finish)-pixels)*alpha).astype(np.uint8)
            image = Image.fromarray(mixed)
            mip_builder = mip_builder(image)
            dest[field] = []
            settings = BC7EncSettings.from_profile('alpha_basic')
            for i, old in enumerate(source[field]):
                width = size >> i
                mip = mip_builder.at(width)
                block_width = max(4,width)
                if width < 4:
                    mip = mip.resize((4,4),Image.Resampling.NEAREST)
                data = compress_blocks_bc7(RGBASurface(mip.tobytes(),block_width,block_width),settings)
                # Preserve the original compressed blocks outside the edit.
                blocks = block_width//4
                footprint = Image.fromarray((mask > 0).astype(np.uint8)*255)
                footprint = footprint.resize((blocks,blocks),Image.Resampling.BOX)
                changed = np.asarray(footprint).reshape(-1,1) > 0
                original = np.frombuffer(blob[old['offset']:old['offset']+old['bytes']],dtype=np.uint8)
                edited = np.frombuffer(data,dtype=np.uint8)
                packed = np.where(changed,edited.reshape(-1,16),original.reshape(-1,16)).tobytes()
                dest[field].append(dict(offset=pack.add(packed,256),bytes=len(packed)))
