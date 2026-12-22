"""Verify the published kit without Blender."""
import json
from pathlib import Path
import struct
import sys

LIMITS = {'near':45000,'mid':9000,'far':1200}
COUNTS = {'POSITION':'VEC3','NORMAL':'VEC3','TEXCOORD_0':'VEC2','TEXCOORD_1':'VEC2','COLOR_0':'VEC4'}
root = Path(sys.argv[1])
index = json.loads((root/'index.json').read_text())
assert len({item['name'] for item in index}) == len(index)
material_names = None
for item in index:
    path = root / (item['name']+'.glb')
    payload = path.read_bytes()
    magic, version, size, json_size, tag = struct.unpack_from('<4sIII4s', payload)
    assert (magic,version,size,tag) == (b'glTF',2,item['bytes'],b'JSON'), path
    assert len(payload) == size
    data = json.loads(payload[20:20+json_size])
    views, accessors = data['bufferViews'],data['accessors']
    materials = tuple(m['name'] for m in data['materials'])
    if material_names is None:
        material_names = materials
    assert material_names == materials and len(materials) <= 10, path
    for image in data['images']:
        assert image['uri'].startswith('tex/') and (root/image['uri']).is_file(), path
    for lod, node in zip(LIMITS, data['nodes']):
        assert node['name'] == lod and data['scenes'][0]['nodes'] == [0,1,2], path
        parts = data['meshes'][node['mesh']]['primitives']
        assert len(parts) == len({p['material'] for p in parts}) <= 10, (path,lod)
        triangles = 0
        min_y = float('inf')
        for p in parts:
            assert p['attributes'].keys() == COUNTS.keys(), (path,lod,p)
            vertex_count = accessors[p['attributes']['POSITION']]['count']
            min_y = min(min_y,accessors[p['attributes']['POSITION']]['min'][1])
            for attr, i in p['attributes'].items():
                a = accessors[i]
                assert a['type'] == COUNTS[attr] and a['count'] == vertex_count, (path,lod,attr)
                assert a['componentType'] == (5121 if attr == 'COLOR_0' else 5126)
            a = accessors[p['indices']]
            view = views[a['bufferView']]
            assert a['count'] % 3 == 0 and a['componentType'] == 5125, (path,lod)
            first = 28+json_size+view['byteOffset']
            values = struct.iter_unpack('<I', payload[first:first+view['byteLength']])
            assert max(v[0] for v in values) < vertex_count, (path,lod)
            triangles += a['count']//3
        assert -.001 <= min_y <= .001, (path,lod,min_y)
        assert triangles == item['triangles'][lod] <= LIMITS[lod], (path,lod,triangles)
    for sign, node in zip(item['signs'],data['nodes'][3:],strict=True):
        assert node['name'] == sign['name'] and node['translation'] == sign['position'], path
    print(path.name, *(item['triangles'][lod] for lod in LIMITS), size)
print('Validated', len(index), 'GLBs with shared external images')
