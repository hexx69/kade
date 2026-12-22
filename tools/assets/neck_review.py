"""Render and count holes and exposed under-collar skin from packed LODs."""
from collections import defaultdict
import argparse
import itertools
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw
from mathutils import Quaternion, Vector

from convert import BONE
from lod_pass import lod_stream
from mips import decode_bc7
from neck_fit import CENTRE_Z, DEPTH, SEGMENTS, TRIANGLE, rim
from pack import SKIN, VERT, require
from rest import NECK
from round2 import load

SIZE = (184, 156)
# A 1080p portrait with approximately 0.9 m visible vertically.
PIXELS_PER_METRE = 1200
TARGET = np.array([0, 1.527, CENTRE_Z])
VIEWS = {'front': (0, .14, -1), 'left': (-1, .14, 0), 'right': (1, .14, 0),
         'back': (0, .14, 1), 'above': (0, 1, 0)}
POSES = {'rest': (0, 1, 0, 0), 'turn 60': (0, 1, 0, 60), 'bend 30': (1, 0, 0, -30)}


def project(points, view):
    forward = np.asarray(view, dtype=float)
    forward /= np.linalg.norm(forward)
    right = np.cross([0, 1, 0] if abs(forward[1]) < 1 else [0, 0, 1], forward)
    right /= np.linalg.norm(right)
    up = np.cross(forward, right)
    result = (points - TARGET) @ np.array([right, -up, forward]).T
    result[:, :2] *= PIXELS_PER_METRE
    result[:, :2] += np.array(SIZE)/2
    return result


def raster(projected, faces, depth, pixels, colour, attrs=None, texture=None, light=None, coverage=None):
    for face in faces:
        corners = projected[face]
        x, y = corners[:, :2].T
        x0, y0 = np.maximum(np.ceil(corners[:, :2].min(axis=0)-.5).astype(int), 0)
        x1, y1 = np.minimum(np.floor(corners[:, :2].max(axis=0)-.5).astype(int)+1, SIZE)
        if x0 >= x1 or y0 >= y1:
            continue
        a, b = x[1]-x[0], x[2]-x[0]
        c, d = y[1]-y[0], y[2]-y[0]
        det = a*d-b*c
        if det >= -1e-8:  # Same front-face culling as the character mesh pass.
            continue
        px = np.arange(x0, x1)[None, :] + .5 - x[0]
        py = np.arange(y0, y1)[:, None] + .5 - y[0]
        u, v = (px*d-py*b)/det, (py*a-px*c)/det
        dz = corners[:, 2]
        z = dz[0] + u*(dz[1]-dz[0]) + v*(dz[2]-dz[0])
        window = depth[y0:y1, x0:x1]
        hit = (u >= -1e-8) & (v >= -1e-8) & (u+v <= 1.00000001) & (z > window)
        window[hit] = z[hit]
        if coverage is not None:
            labels, label = coverage
            labels[y0:y1,x0:x1][hit] = label
        if attrs is None:
            pixels[y0:y1, x0:x1][hit] = colour
        elif np.any(hit):
            data = attrs[face]
            values = data[0] + u[hit, None]*(data[1]-data[0]) + v[hit, None]*(data[2]-data[0])
            if texture is None:
                pixels[y0:y1, x0:x1][hit] = np.where(values[:, 0] < -.0005, 3, colour)
            else:
                xy = np.clip((values[:, :2] * texture.shape[0]).astype(int), 0, texture.shape[0]-1)
                base = texture[xy[:,1],xy[:,0],:3]
                if light is None:
                    shade = np.clip(.78 + values[:,2:] @ np.array([-.15, .29, -.28]), .49, 1.2)
                    shaded = base*shade[:,None]
                else:
                    normals = values[:,2:]
                    normals = normals/np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),.001)
                    shade = .30 + .70*np.clip(normals @ light,0,1)
                    linear = (base/255)**2.2
                    shaded = 255*(linear*shade[:,None])**(1/2.2)
                pixels[y0:y1, x0:x1][hit] = np.clip(shaded,0,255)


def read_kit(directory):
    kit = defaultdict(dict)
    for _, index, blob in load(directory):
        materials = {m['id']: m for m in index['materials']}
        surfaces = {s['id']: s for s in index['surfaces']}
        textures = {}
        for mesh in index['meshes']:
            slot = mesh.get('slot')
            if slot not in ('head', 'outfit'):
                continue
            levels = []
            for lod in mesh['lods']:
                _, vertex_data, skin_data, index_data, parts = lod_stream(lod, blob)
                rows = np.array(list(VERT.iter_unpack(vertex_data)))
                p = rows[:, :3]
                triangles = np.array(list(TRIANGLE.iter_unpack(index_data)))
                keep = p[triangles,1].max(axis=1) > 1.37
                f = triangles[keep]
                sk = np.array(list(SKIN.iter_unpack(skin_data)))
                weights = np.sum((sk[:,:4] == BONE['HEAD']) * sk[:,4:], axis=1) / 255
                batches = []
                for part in parts:
                    surface = surfaces[materials[part['material']]['surface']]
                    if surface['id'] not in textures:
                        mip = surface['a'][0]
                        textures[surface['id']] = np.asarray(decode_bc7(
                            blob[mip['offset']:mip['offset']+mip['bytes']], surface['size']))
                    first = part['firstIndex']//3
                    last = first+part['indexCount']//3
                    batches.append((triangles[first:last][keep[first:last]], textures[surface['id']]))
                levels.append((p, f, weights, rows[:, [11, 12, 3, 4, 5]], batches))
            kit[mesh['bodyType']].setdefault(slot, {})[mesh['name']] = levels
    return kit


def render_level(level, pose, view, head):
    p, faces, weight, appearance, batches = level
    axis, degrees = pose[:3], pose[3]
    rot = np.array(Quaternion(Vector(axis), math.radians(degrees)).to_matrix())
    pivot = np.array([0, NECK, 0])
    posed = p + ((p-pivot) @ rot.T + pivot - p)*weight[:,None]
    height = p[:,1] - 1.530 - .24*(p[:,2] - CENTRE_Z)
    # Rocketbox also bakes hair into some head meshes. Its ends can hang
    # below the collar at the nape far outside the fitted neck.
    radial = np.hypot(p[:,0], p[:,2]-CENTRE_Z)
    buried = np.maximum(height, radial - .063)
    appearance = appearance.copy()
    normals = appearance[:,2:] / 127
    appearance[:,2:] = normals + (normals @ rot.T - normals)*weight[:,None]
    depth = np.full(SIZE[::-1], -np.inf)
    mask = np.zeros(SIZE[::-1], dtype=np.uint8)
    projected = project(posed, view)
    raster(projected, faces, depth, mask, 1 if head else 2, buried[:,None] if head else None)
    return depth, mask, (projected, appearance, batches)


def collar_outline(body_type, view):
    # Project the neck opening and the covered section immediately below
    # it. The extra width includes the old shirt lip where gaps first show.
    points = np.array([rim(body_type, 2*math.pi*i/SEGMENTS, drop=drop, inset=inset)
                       for drop, inset in ((0, -.005), (DEPTH, -.005))
                       for i in range(SEGMENTS)])
    projected = project(points, view)
    depth = np.full(SIZE[::-1], -np.inf)
    outline = np.zeros(SIZE[::-1], dtype=bool)
    cap = [(0, i, i+1) for i in range(1, SEGMENTS-1)]
    faces = cap + [tuple(k+SEGMENTS for k in face) for face in cap]
    for i in range(SEGMENTS):
        j = (i+1) % SEGMENTS
        faces.extend(((i, j, i+SEGMENTS), (j, j+SEGMENTS, i+SEGMENTS)))
    faces = np.array(faces + [tri[::-1] for tri in faces])
    raster(projected, faces, depth, outline, True)
    return outline


def interior_gap(composite, outline):
    # Exterior silhouette pixels can sit inside the projected volume when
    # the head bends. Count enclosed background, using a padded flood fill.
    covered = composite != 0
    horizontal = np.maximum.accumulate(covered, axis=1) & np.maximum.accumulate(covered[:, ::-1], axis=1)[:, ::-1]
    vertical = np.maximum.accumulate(covered, axis=0) & np.maximum.accumulate(covered[::-1, :], axis=0)[::-1, :]
    candidates = outline & horizontal & vertical & ~covered
    if not candidates.any():
        return 0
    mask = np.pad(covered, 1)
    image = Image.fromarray(mask.astype(np.uint8)).copy()
    ImageDraw.floodfill(image, (0, 0), 2)
    return np.count_nonzero(candidates & (np.asarray(image)[1:-1, 1:-1] == 0))


def run(directory, sheet_path, body_type=None):
    kit = read_kit(directory)
    if body_type is not None:
        kit = {body_type: kit[body_type]}
    sheet = Image.new('RGB', ((SIZE[0]+4)*len(VIEWS), (SIZE[1]+23)*len(POSES)+27), '#141c23')
    labels = ImageDraw.Draw(sheet)
    sample_head, sample_outfit, sample_level = ('character/bea/head', 'character/ada', 2) if body_type == 'f-average' else ('character/finn/head', 'character/kade', 0)
    sample = f'{sample_head.split("/")[1]} / {sample_outfit.split("/")[1]}'.title()
    labels.text((10, 7), f'{sample}   |   packed LOD{sample_level}   |   textured neckline', fill='white')
    tested = failures = holes = skin = 0
    failed_types = defaultdict(int)
    failed_outfits = defaultdict(int)
    worst = (0, ())
    for body_type, slots in kit.items():
        for vi, (view_name, view) in enumerate(VIEWS.items()):
            outline = collar_outline(body_type, view)
            for pi, (pose_name, pose) in enumerate(POSES.items()):
                # Reuse independent part renders while testing every ordered pair.
                def renders(slot):
                    return {name: [render_level(level, pose, view, slot=='head') for level in levels]
                            for name, levels in slots[slot].items()}
                heads, outfits = renders('head'), renders('outfit')
                for (hn, head), (on, outfit) in itertools.product(heads.items(), outfits.items()):
                    for (hi, h), (oi, o) in itertools.product(enumerate(head), enumerate(outfit)):
                        composite = np.where(h[0] > o[0] + 1e-6, h[1], o[1])
                        gap = interior_gap(composite, outline)
                        exposed = np.count_nonzero(composite == 3)
                        tested += 1
                        holes += gap
                        skin += exposed
                        if gap or exposed:
                            failures += 1
                            failed_types[body_type] += 1
                            failed_outfits[on] += 1
                        if gap + exposed > worst[0]:
                            worst = gap+exposed, (hn, on, hi, oi, pose_name, view_name, gap, exposed)
                        if hn == sample_head and on == sample_outfit and hi == oi == sample_level:
                            x, y = vi*(SIZE[0]+4), 27+pi*(SIZE[1]+23)
                            depth = np.full(SIZE[::-1], -np.inf)
                            image = np.full((*SIZE[::-1], 3), (38, 57, 68), dtype=np.uint8)
                            for _, _, (points, uv, batches) in (o, h):
                                for faces, texture in batches:
                                    raster(points, faces, depth, image, None, uv, texture)
                            sheet.paste(Image.fromarray(image), (x, y))
                            labels.text((x+5, y+SIZE[1]+3), f'{view_name} / {pose_name} {gap}:{exposed}', fill='white')
    sheet.save(sheet_path)
    print(f'{tested} renders, {failures} failed, {holes} background pixels, {skin} exposed skin pixels, failed by type {dict(failed_types)}, worst {worst}')
    if failed_outfits:
        print('Failed by outfit:', dict(sorted(failed_outfits.items())))
    require(not failures, 'Neck matrix failed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('sheet', type=Path)
    parser.add_argument('--body-type', choices=('m-average', 'f-average', 'all'), default='m-average')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    run(args.directory, args.sheet, None if args.body_type == 'all' else args.body_type)
