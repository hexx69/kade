"""Validate the published furniture independently of Blender."""
import json
from pathlib import Path
import struct
import sys

LIMITS={'small':(1500,400,80),'medium':(5000,1200,200),'large':(12000,3000,400)}
LODS=('near','mid','far')
SCHEMA={'POSITION':(5126,'VEC3'),'NORMAL':(5126,'VEC3'),'TEXCOORD_0':(5126,'VEC2'),'COLOR_0':(5121,'VEC4')}


def validate(root):
    index=json.loads((root/'index.json').read_text())
    manifest=json.loads((root/'materials.json').read_text())
    assert len(index)==len({row['name'] for row in index})==40
    assert set(manifest)=={'painted_metal','street_surface','glazing','lens_red','lens_amber','lens_green'}
    shared=set()
    for material in manifest.values():
        if 'size' in material:
            assert material['size']==[1024,1024]
            assert material['license']=='CC0'
            shared.update(material[k] for k in ('diff','nor_gl','arm'))
    assert len(shared)==6
    assert {str(p.relative_to(root)) for p in (root/'tex').iterdir()}==shared
    counts=[0,0,0]
    for item in index:
        name=item['name']
        payload=(root/f'{name}.glb').read_bytes()
        magic,version,length,jlength,jtype=struct.unpack_from('<4sIII4s',payload)
        assert (magic,version,length,jtype)==(b'glTF',2,len(payload),b'JSON'), name
        assert length==item['bytes']
        j=json.loads(payload[20:20+jlength])
        blength,btype=struct.unpack_from('<I4s',payload,20+jlength)
        assert btype==b'BIN\0' and 28+jlength+blength==length
        assert {x['name'] for x in j['materials']}==set(manifest)
        assert len(j['images'])==len(shared) and {x['uri'] for x in j['images']}==shared
        assert all(x.keys()=={'uri'} for x in j['images'])
        assert all(im.startswith('tex/') and (root/im).is_file() for im in shared)
        assert j['scenes']==[{'nodes':[0,1,2]}]
        nodes,meshes,accessors,views=(j[key] for key in ('nodes','meshes','accessors','bufferViews'))
        for i,(lod,limit) in enumerate(zip(LODS,LIMITS[item['sizeClass']])):
            parent=nodes[i]
            def descendants(node, prefix=''):
                for c in node.get('children',[]):
                    path=prefix+nodes[c]['name']
                    if 'mesh' in nodes[c]:
                        yield path,c
                    yield from descendants(nodes[c],path+'/')
            children=dict(descendants(parent))
            assert parent['name']==lod
            assert item['nodes'][lod]==children
            if name=='traffic-signal':
                expected={f'head_{i}/{c}' for i in (1,2) for c in ('red','amber','green')} | {'walk','hand'}
                assert set(item['nodes'][lod])==expected
                for lens in expected-{'walk','hand'}:
                    component=nodes[item['nodes'][lod][lens]]
                    assert all(j['materials'][p['material']]['name']=='lens_'+lens.split('/')[-1]
                               for p in meshes[component['mesh']]['primitives'])
            if name=='cobra-lamp':
                assert set(item['nodes'][lod])=={'lamp'}
            if name=='bus-shelter':
                assert set(item['nodes'][lod])=={'poster_1','poster_2'}
            if name.startswith('blade-sign-'):
                assert set(item['nodes'][lod])=={'sign'}
            totals=0
            lower_y,upper_y=float('inf'),-float('inf')
            for node in [parent,*(nodes[c] for c in children.values())]:
                for primitive in meshes[node['mesh']]['primitives']:
                    attrs=primitive['attributes']
                    assert attrs.keys()==SCHEMA.keys()
                    pos=accessors[attrs['POSITION']]
                    lower_y=min(lower_y,pos['min'][1])
                    upper_y=max(upper_y,pos['max'][1])
                    for key,(component,kind) in SCHEMA.items():
                        attr=accessors[attrs[key]]
                        assert (attr['componentType'],attr['type'],attr['count'])==(component,kind,pos['count'])
                        if key=='COLOR_0':
                            assert attr['normalized']
                    idx=accessors[primitive['indices']]
                    assert idx['componentType']==5125 and idx['count']%3==0
                    view=views[idx['bufferView']]
                    assert view['byteLength']==idx['count']*4
                    start=28+jlength+view['byteOffset']
                    assert max(a[0] for a in struct.iter_unpack('<I',payload[start:start+view['byteLength']]))<pos['count']
                    totals+=idx['count']//3
            if name=='manhole-cover':
                assert abs(upper_y)<.001
            else:
                assert abs(lower_y)<.005, (name,lod,lower_y)
            assert totals==item['triangles'][lod]<=limit, (name,lod,totals,limit)
            counts[i]+=totals
        assert item['weight']=='fixed' or item['weight']>0
        assert len(item['collisionBox'])==2 and all(a<b for a,b in zip(*item['collisionBox']))
        print(name,*(item['triangles'][lod] for lod in LODS),length)
    print(f'Validated {len(index)} GLBs, {len(manifest)} materials, {len(shared)} external 1K maps; totals {counts}')


if __name__=='__main__':
    validate(Path(sys.argv[1]))
