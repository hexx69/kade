"""Measure and audit packed LODs in the game's 1080p projection."""
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageChops, ImageDraw, ImageFilter

from convert import CONTRACT
from lod_pass import lod_stream
from pack import VERT, align, read, require

FOCAL = 540 / math.tan(math.radians(25))
VIEWS = tuple(Vector(v).normalized() for v in (
    (1,.3,-1), (-1,.3,-1), (1,.3,1), (-1,.3,1),
    (1,.12,0), (0,.12,-1), (0,.12,1), (0,1,.25),
))
FEATURED = (
    'vehicle/1970s-sedan', 'vehicle/covered-car/main', 'character/kade',
    'character/finn/head', 'plant/tree-small-02/main', 'street/utility-box-01/main',
    'vehicle/street-bike/main', 'street/modular-electricity-poles/main',
    'street/street-lamp-01/main', 'street/fire-hydrant/main',
    'facade/second-shift/window-bay', 'prop/diner-booth/main',
    'prop/diner-counter/main',
    'facade/modular-urban-apartments-facade/wall-window-centered-large-01',
    'facade/modular-fire-escape/modular-fire-escape-stairs', 'facade/second-shift/awning',
)


class Geometry:
    def __init__(self, level):
        _, v, _, ix, parts = level
        points = [tuple(row[:3]) for row in VERT.iter_unpack(v)]
        # A position can be duplicated at UV, material or normal seams.
        unique = {p: i for i, p in enumerate(dict.fromkeys(points))}
        self.points = [Vector(p) for p in unique]
        self.faces = [tuple(unique[points[i]] for i in face)
                      for face in struct.iter_unpack('<3I', ix)]
        self.materials = [p['material'] for p in parts for _ in range(p['indexCount']//3)]
        self.tree = None

    def distance_from(self, other):
        if self.tree is None:
            self.tree = BVHTree.FromPolygons(self.points, self.faces, all_triangles=True)
        distance = 0.
        nearest = self.tree.find_nearest
        for point in other.points:
            distance = max(distance, nearest(point)[3])
        for i, j, k in other.faces:
            a, b, c = (other.points[n] for n in (i, j, k))
            for point in ((a+b+c)/3, (a+b)*.5, (b+c)*.5, (c+a)*.5):
                distance = max(distance, nearest(point)[3])
        return distance

    def project(self, eye, forward, right, up, factor):
        points = []
        for p in self.points:
            ray = p-eye
            scale = factor / ray.dot(forward)
            points.append((ray.dot(right)*scale, -ray.dot(up)*scale))
        return points


def camera(definition, screen, direction):
    lo, hi = map(Vector, (definition['min'], definition['max']))
    center = (lo+hi)*.5
    radius = (hi-lo).length*.5
    # The first cull uses instance origin. Keep the selected view centered
    # on the actual mesh while placing the camera at that same origin radius.
    distance = radius/(math.tan(math.radians(25))*screen)
    along = center.dot(direction)
    eye = center + direction*(math.sqrt(max(0, distance**2-center.length_squared+along**2))-along)
    forward = -direction
    right = forward.cross(Vector((0,1,0))).normalized()
    return eye, forward, right, right.cross(forward)


def render_pair(definition, fine, coarse, screen, direction, ss=2, shaded=False):
    basis = camera(definition, screen, direction)
    positions = [g.project(*basis, FOCAL*ss) for g in (fine,coarse)]
    x0 = math.floor(min(x for pts in positions for x,_ in pts))-4
    x1 = math.ceil(max(x for pts in positions for x,_ in pts))+5
    y0 = math.floor(min(y for pts in positions for _,y in pts))-4
    y1 = math.ceil(max(y for pts in positions for _,y in pts))+5
    images = []
    for geometry, points in zip((fine,coarse), positions):
        image = Image.new('L' if not shaded else 'RGB', (x1-x0,y1-y0),
                          0 if not shaded else (24,27,30))
        draw = ImageDraw.Draw(image)
        points = [(x-x0,y-y0) for x,y in points]
        faces = enumerate(geometry.faces)
        if shaded:
            faces = sorted(faces, key=lambda f: sum(geometry.points[i].dot(direction) for i in f[1]))
        for n,(i,j,k) in faces:
            color = 255
            if shaded:
                a,b,c = (geometry.points[q] for q in (i,j,k))
                normal = (b-a).cross(c-a).normalized()
                lit = .45+.55*abs(normal.dot(Vector((.4,.8,-.45)).normalized()))
                base = {246:(126,148,125),247:(164,159,149),248:(99,138,159)}.get(
                    geometry.materials[n],(184,181,169))
                color = tuple(round(lit*v) for v in base)
            draw.polygon((points[i],points[j],points[k]), fill=color)
        images.append(image)
    return images


def same_geometry(a,b):
    return a.points == b.points and a.faces == b.faces


def silhouette_pass(definition, fine, coarse, screen):
    # A two-sample dilation allows one 1080p pixel of edge motion. Comparing
    # in both directions also catches interior holes and detached fragments.
    for direction in VIEWS:
        a,b = render_pair(definition,fine,coarse,screen,direction)
        if (ImageChops.subtract(a,b.filter(ImageFilter.MaxFilter(5))).getbbox() or
                ImageChops.subtract(b,a.filter(ImageFilter.MaxFilter(5))).getbbox()):
            return False
    return True


def threshold(definition, base, fine, coarse, upper, proxy=False):
    radius = math.dist(definition['min'],definition['max'])*.5
    # Bound perspective magnification for an off-center pivot and the
    # near side of the volume. Compare to LOD0 to limit cumulative drift.
    reach = max(p.length for p in base.points)
    error = 0.
    if not proxy and not same_geometry(base,coarse):
        error = max(base.distance_from(coarse),coarse.distance_from(base))
    distance = reach + 1.15 * FOCAL * error
    safe = radius/(math.tan(math.radians(25))*max(radius*3,distance))
    screen = min(upper*.95, safe)
    if not same_geometry(fine,coarse):
        while not silhouette_pass(definition,fine,coarse,screen) or (
                proxy and not silhouette_pass(definition,base,coarse,screen)):
            screen *= .8
            require(screen>1e-6, f"unusable silhouette: {definition['name']}")
    if proxy:
        # This closed exterior intentionally omits cabin surfaces. Use the
        # measured 1080p contour, rather than distances to hidden seat geometry.
        error = None
    return round(screen, 8), error


def write_pack(directory, filename, index, blob):
    header = json.dumps(index,separators=(',',':'),allow_nan=False).encode()
    data = b'KPK1'+struct.pack('<I',len(header))+header+bytes(align(8+len(header),256)-8-len(header))+blob
    read(data,CONTRACT)
    stem = filename.rsplit('-',1)[0]
    name = f'{stem}-{hashlib.sha256(data).hexdigest()[:16]}.kpk'
    (directory/name).write_bytes(data)
    return dict(url='/packs/'+name,bytes=len(data))


def report(rows,path):
    pictures = []
    for definition,levels,geometry in rows:
        cells = []
        for i,(fine,coarse) in enumerate(zip(geometry,geometry[1:])):
            screen = levels[i+1]['screen']
            pair = render_pair(definition,fine,coarse,screen,VIEWS[0],1,True)
            d = math.dist(definition['min'],definition['max'])*FOCAL/(1080*screen)
            cells.append((f'LOD {i} / {i+1}   {d:.1f} m',pair))
        pictures.append((definition['name'],cells))
    widths = [max(280, max(2*cells[i][1][0].width+18 for _,cells in pictures
                           if len(cells)>i)) for i in range(3)]
    heights = [max(72,max(pair[0].height for _,pair in cells)+50) for _,cells in pictures]
    sheet = Image.new('RGB',(sum(widths),sum(heights)),(24,27,30))
    draw = ImageDraw.Draw(sheet)
    y = 0
    for (name,cells),height in zip(pictures,heights):
        draw.text((8,y+5),name,fill='white')
        x = 0
        for width,(caption,pair) in zip(widths,cells):
            draw.text((x+8,y+23),caption,fill=(187,211,219))
            w,h = pair[0].size
            for j,panel in enumerate(pair):
                sheet.paste(panel,(x+(width-2*w-8)//2+j*(w+8),y+40+(height-48-h)//2))
            x += width
        y += height
    sheet.save(path)


def run(directory, pictures=None):
    path = directory/'index.json'
    manifest = json.loads(path.read_text())
    rewritten, rows, cache = [], {}, {}
    count = 0
    for entry in manifest['packs']:
        name = Path(entry['url']).name
        index, blob = read((directory/name).read_bytes(),CONTRACT)
        if not index['meshes']:
            rewritten.append(entry)
            continue
        for definition in index['meshes']:
            levels = definition['lods']
            geometry = [Geometry(lod_stream(l,blob)) for l in levels]
            key = tuple(hashlib.sha256(bytes(lod_stream(l,blob)[1]) + bytes(lod_stream(l,blob)[3])).digest()
                        for l in levels)
            bounds = (tuple(definition['min']),tuple(definition['max']))
            key = (key,bounds,definition['name']=='vehicle/1970s-sedan')
            upper = levels[0]['screen']
            cached = cache.get((key,upper))
            if cached is None:
                cached = []
                for i,(fine,coarse) in enumerate(zip(geometry,geometry[1:]),1):
                    proxy = definition['name']=='vehicle/1970s-sedan' and i==3
                    upper,error = threshold(definition,geometry[0],fine,coarse,upper,proxy)
                    cached.append((upper,error))
                cache[(key,levels[0]['screen'])] = cached
            for level,(screen,_) in zip(levels[1:],cached):
                level['screen'] = screen
            print(definition['name'], [(s,round(e,5) if e is not None else "contour") for s,e in cached],flush=True)
            if definition['name'] in FEATURED:
                rows[definition['name']] = (definition,levels,geometry)
            count += 1
        rewritten.append(write_pack(directory,name,index,blob))
    if pictures:
        missing = set(FEATURED)-rows.keys()
        require(not missing,f'missing featured meshes: {sorted(missing)}')
        picked = [rows[name] for name in FEATURED]
        report(picked,pictures)
    manifest['packs'] = rewritten
    pending = path.with_suffix('.lod-tmp')
    pending.write_text(json.dumps(manifest,indent=2)+'\n')
    pending.replace(path)
    print(f'LOD validator: {count} meshes, all selected silhouettes within one 1080p pixel',flush=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    run(*(Path(a) for a in args))
