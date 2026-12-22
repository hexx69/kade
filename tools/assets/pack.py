"""Assemble, validate and publish immutable KPK1 packs."""
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import sys

from PIL import Image
from ispc_texcomp import BC7EncSettings, RGBASurface, compress_blocks_bc7
from mips import ColourMips, MaterialMips, decode_bc7

VERT = struct.Struct('<3f8b2f4B')
SKIN = struct.Struct('<8B')
WORD = struct.Struct('<I')
LIMIT = 8_000_000
TOTAL = 150_000_000


def require(value, message):
    if not value:
        raise ValueError(message)


def align(value, boundary):
    return (value + boundary - 1) // boundary * boundary


def mip_sizes(size):
    while size:
        yield size
        size //= 2



def alpha_mip(mip, regions, size, cutoff):
    if not regions:
        return mip
    alpha=mip.getchannel('A')
    scale=mip.width/size
    for (x,y,w,h),coverage in regions:
        box=(round(x*scale),round(y*scale),round((x+w)*scale),round((y+h)*scale))
        if box[2]-box[0]<2 or box[3]-box[1]<2 or not 0<coverage<1:
            continue
        crop=alpha.crop(box)
        hist=crop.histogram()
        total=sum(hist)
        cumulative=0
        difference=1
        gain=1
        for threshold in range(255,31,-1):
            cumulative+=hist[threshold]
            delta=abs(cumulative/total-coverage)
            if delta<difference:
                difference,gain=delta,cutoff/threshold
        if gain!=1:
            before=sum(i*n for i,n in enumerate(hist))/total
            proposed=crop.point(lambda v: min(255,round(v*gain)))
            after=sum(i*n for i,n in enumerate(proposed.histogram()))/total
            # Preserve coverage where it fits without changing average
            # translucency. A tiny mip has too few samples for both exactly.
            fraction=min(1,17/max(1,abs(after-before)))
            alpha.paste(Image.blend(crop,proposed,fraction),(box[0],box[1]))
    mip.putalpha(alpha)
    return mip


class Pack:
    def __init__(self):
        self.blob = bytearray()
        self.index = dict(surfaces=[], materials=[], meshes=[])

    def add(self, data, boundary=4):
        offset = align(len(self.blob), boundary)
        self.blob.extend(bytes(offset - len(self.blob)))
        self.blob.extend(data)
        return offset

    def surface(self, sid, name, metres, a, b, cutouts=(), existing_base=None, coverage_cutoff=.50):
        size = a.width
        require(size in (1024, 2048) and a.size == b.size == (size, size), name)
        surface = dict(id=sid, name=name, size=size, metres=metres)
        settings = BC7EncSettings.from_profile('alpha_fast')
        cutoff=round(coverage_cutoff*255)
        profiles=[]
        for x,y,w,h in cutouts:
            require(x>=0 and y>=0 and x+w<=size and y+h<=size and w>0 and h>0, 'alpha cutout region')
            hist=a.getchannel('A').crop((x,y,x+w,y+h)).histogram()
            profiles.append(((x,y,w,h),sum(hist[cutoff:])/(w*h)))
        for key, filtered in (('a', ColourMips(a,cutouts)), ('b', MaterialMips(b))):
            surface[key] = []
            for w in mip_sizes(size):
                mip = filtered.at(w)
                if key=='a' and w<size:
                    mip=alpha_mip(mip,profiles,size,cutoff)
                if w < 4:
                    mip = mip.resize((4, 4), Image.Resampling.NEAREST)
                data = (existing_base[key] if existing_base and w==size else
                        compress_blocks_bc7(RGBASurface(mip.tobytes(), mip.width, mip.height), settings))
                surface[key].append(dict(offset=self.add(data, 256), bytes=len(data)))
        self.index['surfaces'].append(surface)

    def material(self, mid, sid, mapping='uv', kind='opaque', emissive=0, tintable=False):
        self.index['materials'].append(dict(id=mid, surface=sid, mapping=mapping, kind=kind,
                                            emissive=emissive, tintable=tintable, roughnessScale=1))

    def mesh(self, definition, lods):
        mesh = dict(definition, lods=[])
        for screen, vertices, skin, indices, parts in lods:
            level = dict(screen=screen, vertexOffset=self.add(vertices), vertexCount=len(vertices)//VERT.size,
                         indexOffset=self.add(indices), parts=parts)
            if skin:
                level['skinOffset'] = self.add(skin)
            mesh['lods'].append(level)
        self.index['meshes'].append(mesh)

    def bytes(self):
        header = json.dumps(self.index, separators=(',', ':'), allow_nan=False).encode()
        prefix = b'KPK1' + WORD.pack(len(header)) + header
        return prefix + bytes(align(len(prefix), 256) - len(prefix)) + self.blob


def read(data, contract):
    require(8 <= len(data) < LIMIT and data[:4] == b'KPK1', f'pack size or magic ({len(data)} bytes)')
    end = 8 + WORD.unpack_from(data, 4)[0]
    start = align(end, 256)
    require(start <= len(data) and not any(data[end:start]), 'header padding')
    index = json.loads(data[8:end])
    blob = memoryview(data)[start:]
    ranges = []

    def span(offset, length, alignment=4):
        require(type(offset) is int and type(length) is int and offset >= 0 and
                offset % alignment == 0 and length > 0 and offset + length <= len(blob), 'blob span')
        ranges.append((offset, offset + length))
        return blob[offset:offset + length]

    identifiers = {}
    for key in ('surfaces', 'materials', 'meshes'):
        values = [x['id'] for x in index[key]]
        require(all(type(x) is int and x >= 0 for x in values) and len(set(values)) == len(values), key)
        identifiers[key] = set(values)
    for surface in index['surfaces']:
        size = surface['size']
        require(size in (1024, 2048) and math.isfinite(surface['metres']) and surface['metres'] > 0, 'surface size')
        for key in ('a', 'b'):
            require(len(surface[key]) == size.bit_length(), 'mip count')
            for mip, width in zip(surface[key], mip_sizes(size)):
                require(mip['bytes'] == max(4, width)**2, 'BC7 length')
                span(mip['offset'], mip['bytes'], 256)
    for material in index['materials']:
        require(material['surface'] in identifiers['surfaces'] and
                (material['id'] < contract['MATERIAL']['COUNT'] or material['id'] >= contract['MATERIAL_ASSET_BASE']) and
                material['mapping'] in ('uv', 'world') and type(material['tintable']) is bool and
                material['kind'] in ('opaque', 'masked', 'glass', 'skin', 'hair', 'cloth', 'carpaint') and
                all(math.isfinite(material[k]) and material[k] >= 0 for k in ('emissive', 'roughnessScale')), 'material')
    names = set()
    for mesh in index['meshes']:
        lo, hi = mesh['min'], mesh['max']
        category = mesh['category']
        group = mesh['name'].split('/', 1)[0]
        groups = {'building': {'facade','building'}, 'prop': {'street','prop','plant','decal','animal'},
                  'vehicle': {'vehicle'}, 'character': {'character'}}
        require(mesh['id'] >= contract['MESH_ASSET_BASE'] and group in groups.get(category, ()) and
                mesh['name'] not in names, 'mesh identity')
        names.add(mesh['name'])
        require(len(lo) == len(hi) == 3 and all(math.isfinite(a) and math.isfinite(b) and a <= b
                                               for a, b in zip(lo, hi)), mesh['name'] + ' bounds')
        require(3 <= len(mesh['lods']) <= contract['MAX_LODS'], 'LOD count')
        if category == 'character':
            require(mesh['eraMask'] in contract['ERA'].values(), 'era mask')
        previous = math.inf
        slot = mesh.get('slot')
        if slot is not None:
            require(category == 'character' and slot in ('head','hair','outfit','accessory') and mesh.get('bodyType'),
                    'character part metadata')
            if slot == 'accessory':
                require(type(mesh.get('bone')) is int and 0 <= mesh['bone'] < contract['BONE']['COUNT'], 'accessory bone')
        for lod in mesh['lods']:
            require(0 < lod['screen'] <= 1 and lod['screen'] < previous, 'LOD order')
            previous = lod['screen']
            count = lod['vertexCount']
            for vertex in VERT.iter_unpack(span(lod['vertexOffset'], count * VERT.size)):
                require(all(lo[i] - 1e-5 <= vertex[i] <= hi[i] + 1e-5 for i in range(3)) and
                        all(math.isfinite(x) for x in vertex[11:13]) and
                        any(vertex[3:6]) and any(vertex[7:10]) and abs(vertex[10]) == 127, 'vertex')
            require(('skinOffset' in lod) == (category == 'character' and slot != 'accessory'), 'skin presence')
            if 'skinOffset' in lod:
                for weights in SKIN.iter_unpack(span(lod['skinOffset'], count * SKIN.size)):
                    require(max(weights[:4]) < contract['BONE']['COUNT'] and sum(weights[4:]) == 255, 'skin weight')
            length = 0
            require(lod['parts'], 'empty mesh')
            part_mats = set()
            for part in lod['parts']:
                mid = part['material']
                require(part['firstIndex'] == length and part['indexCount'] > 0 and part['indexCount'] % 3 == 0 and
                        (mid in identifiers['materials'] or 0 <= mid < contract['MATERIAL']['COUNT']) and
                        mid not in part_mats, 'material partition')
                part_mats.add(mid)
                length += part['indexCount']
            require(all(i < count for (i,) in WORD.iter_unpack(span(lod['indexOffset'], length * 4))), 'index range')
    previous = 0
    for offset, end in sorted(ranges):
        require(offset >= previous and not any(blob[previous:offset]), 'overlap or nonzero padding')
        previous = end
    require(previous == len(blob), 'trailing data')
    return index, blob


def publish(packs, directory, stage, contract, replace=(), looks=None, replace_files=()):
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / 'index.json'
    old = json.loads(path.read_text()) if path.exists() else {'packs': []}
    files = {entry['url'].split('/')[-1]: None for entry in old['packs']
             if entry['url'].split('/')[-1] not in replace_files and
             not entry['url'].split('/')[-1].startswith(tuple(key + '-' for key in (stage, *replace)))}
    for pack in packs:
        data = pack if isinstance(pack,bytes) else pack.bytes()
        read(data, contract)
        files[f'{stage}-{hashlib.sha256(data).hexdigest()[:16]}.kpk'] = data
    manifest = dict(packs=[], catalog=[])
    meshes = {}
    ids = {key: set() for key in ('meshes', 'surfaces', 'materials')}
    names = set()
    for name, data in files.items():
        data = data if data is not None else (directory / name).read_bytes()
        index, _ = read(data, contract)
        for key, known in ids.items():
            for entry in index[key]:
                require(entry['id'] not in known, f'duplicate {key} id {entry["id"]}')
                known.add(entry['id'])
        for mesh in index['meshes']:
            require(mesh['name'] not in names, 'duplicate name')
            names.add(mesh['name'])
            meshes[mesh['id']] = mesh
            manifest['catalog'].append({k: v for k, v in mesh.items() if k != 'lods'})
        manifest['packs'].append(dict(url=f'/packs/{name}', bytes=len(data)))
        print(name, len(data), 'bytes',
              ' '.join(f'{m["name"]}=' + '/'.join(str(sum(p['indexCount'] for p in l['parts'])//3)
                                                 for l in m['lods']) for m in index['meshes']))
    recipes = looks if looks is not None else old.get('looks')
    if recipes:
        assigned = set()
        for recipe in recipes:
            look = recipe['look']
            require(type(look) is int and 0 < look <= 255 and look not in assigned and
                    recipe['eraMask'] in contract['ERA'].values() and .0 <= recipe['dirt'] <= 1.0 and
                    isinstance(recipe['tags'], list) and len(recipe['parts']) in range(1, 9), 'invalid look recipe')
            types = set()
            slots = []
            for part in recipe['parts']:
                mesh = meshes.get(part['mesh'])
                require(mesh and mesh['category'] == 'character' and
                        recipe['eraMask'] & mesh['eraMask'] and 0 <= part['tint'] <= 0xffffffff, 'invalid look part')
                if mesh.get('slot') != 'accessory':
                    types.add(mesh.get('bodyType'))
                slots.append(mesh.get('slot'))
            require(len(types) == 1 and slots.count('head') == slots.count('outfit') == 1 and slots.count('hair') <= 1,
                    'incompatible look slots')
            assigned.add(look)
        require(1 in assigned, 'look 1 must be Kade')
        manifest['looks'] = recipes
    require(sum(p['bytes'] for p in manifest['packs']) <= TOTAL, 'download budget')
    for name, data in files.items():
        if data is not None:
            (directory / name).write_bytes(data)
    pending = path.with_suffix('.tmp')
    pending.write_text(json.dumps(manifest, indent=2) + '\n')
    os.replace(pending, path)
    planned_path = directory / 'planned.json'
    if planned_path.exists():
        planned = json.loads(planned_path.read_text())
        ready = {row['name']: row for row in manifest['catalog']}
        for row in planned:
            row['status'] = 'ready' if row['name'] in ready else 'planned'
        planned_path.write_text(json.dumps(planned, indent=2) + '\n')
    for entry in old['packs']:
        name = entry['url'].split('/')[-1]
        if name not in files:
            (directory / name).unlink()


if __name__ == '__main__':
    contract = json.loads(Path(sys.argv[1]).read_text())
    for file in map(Path, sys.argv[2:]):
        index, _ = read(file.read_bytes(), contract)
        print(f'{file.name}: valid, {len(index["meshes"])} meshes, {len(index["surfaces"])} surfaces')
