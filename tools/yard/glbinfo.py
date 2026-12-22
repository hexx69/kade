# Prints a glb's materials, node names and size in the scene, to see how a car is put together.
import json,struct,sys
for f in sys.argv[1:]:
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); print('==',f.split('/')[-1],len(b)//1000000,'MB ext',j.get('extensionsUsed'),'anim',len(j.get('animations',[])))
    tri={}
    for m in j['meshes']:
        for p in m['primitives']: tri[p.get('material')]=tri.get(p.get('material'),0)+j['accessors'][p.get('indices',p['attributes']['POSITION'])]['count']//3
    for i,m in enumerate(j.get('materials',[])):
        p=m.get('pbrMetallicRoughness',{}); print('  mat',i,m.get('name'),tri.get(i),'col',[round(c,2) for c in p.get('baseColorFactor',[1])],'M',p.get('metallicFactor'),'R',p.get('roughnessFactor'),'T' if 'baseColorTexture' in p else '',m.get('alphaMode',''),list(m.get('extensions',{})))
    print('  nodes',len(j['nodes']),[x.get('name') for x in j['nodes'] if 'mesh' in x][:70])
