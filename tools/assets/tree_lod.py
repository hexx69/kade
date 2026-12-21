"""Trim source foliage by leaf islands before Blender quadric simplification."""
from array import array
import math
from pathlib import Path
import struct

from pack import require

COMPONENT={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
SIZES={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}


def compact_leaves(document,directory):
    gltf=document
    buffers=[(directory/b['uri']).read_bytes() for b in gltf['buffers']]
    views=gltf['bufferViews']
    accessors=gltf['accessors']
    target=bytearray()
    buffer_id=len(buffers)

    def read(idx):
        spec=accessors[idx]
        source=views[spec['bufferView']]
        width=COMPONENT[spec['type']]*SIZES[spec['componentType']]
        step=source.get('byteStride',width)
        start=source.get('byteOffset',0)+spec.get('byteOffset',0)
        return memoryview(buffers[source['buffer']])[start:],width,step

    def add(data, base, count, typ=None, bounds=None):
        while len(target)%4:
            target.append(0)
        vi=len(views)
        views.append(dict(buffer=buffer_id,byteLength=len(data),byteOffset=len(target)))
        target.extend(data)
        spec={k:v for k,v in base.items() if k not in ('min','max','bufferView','byteOffset','sparse')}
        spec.update(bufferView=vi,count=count)
        if typ:
            spec['componentType']=typ
        if bounds:
            spec['min'],spec['max']=bounds
        accessors.append(spec)
        return len(accessors)-1

    for mesh in gltf['meshes']:
        for prim in mesh['primitives']:
            material=gltf['materials'][prim['material']]['name'].lower()
            if not any(label in material for label in ('leaves','leaf','foliage')):
                continue
            raw,width,step=read(prim['indices'])
            count=accessors[prim['indices']]['count']
            require(width==step and width in (2,4), 'unexpected leaf index encoding')
            old=array('I' if width==4 else 'H')
            old.frombytes(raw[:count*width])
            vertex_count=accessors[prim['attributes']['POSITION']]['count']
            parent=array('i',range(vertex_count))

            def root(i):
                j=i
                while parent[j]!=j:
                    j=parent[j]
                while parent[i]!=j:
                    nxt=parent[i]
                    parent[i]=j
                    i=nxt
                return j

            for i in range(0,len(old),3):
                a,b,c=map(root,old[i:i+3])
                origin=min(a,b,c)
                parent[a]=parent[b]=parent[c]=origin
            wanted=min(1,64_000/(len(old)//3))
            cutoff=int(2**32*wanted)
            selected=array('I')
            remap={}
            for i in range(0,len(old),3):
                leaf=root(old[i])
                # A stable integer mix gives a spatially unbiased selection
                # while keeping every triangle of each retained leaf together.
                if ((leaf*0x85EBCA6B) ^ (leaf>>7)) & 0xFFFFFFFF >= cutoff:
                    continue
                for j in old[i:i+3]:
                    selected.append(remap.setdefault(j,len(remap)))
            require(0<len(selected)<len(old), 'source does not separate leaf islands')
            prim['indices']=add(selected.tobytes(),accessors[prim['indices']],len(selected),typ=5125)
            p_raw,_,p_stride=read(prim['attributes']['POSITION'])
            centres={}
            positions={}
            for j in remap:
                pos=struct.unpack_from('<3f',p_raw,j*p_stride)
                leaf=root(j)
                positions[j]=(pos,leaf)
                x,y,z,n=centres.get(leaf,(0.,0.,0.,0))
                centres[leaf]=(x+pos[0],y+pos[1],z+pos[2],n+1)
            for label,idx in list(prim['attributes'].items()):
                raw,width,step=read(idx)
                coords=bytearray()
                limits=None
                if label=='POSITION':
                    lo=[math.inf]*3
                    hi=[-math.inf]*3
                for j in remap:
                    value=raw[j*step:j*step+width]
                    if label=='POSITION':
                        old_pos,leaf=positions[j]
                        centre=centres[leaf]
                        pivot=[component/centre[3] for component in centre[:3]]
                        # Fewer leaf islands maintain canopy coverage by expanding
                        # their source contours about their own local centres.
                        p=tuple(c+3.5*(x-c) for c,x in zip(pivot,old_pos))
                        value=struct.pack('<3f',*p)
                    coords.extend(value)
                    if label=='POSITION':
                        for axis,x in enumerate(p):
                            lo[axis]=min(lo[axis],x)
                            hi[axis]=max(hi[axis],x)
                if label=='POSITION':
                    limits=(lo,hi)
                prim['attributes'][label]=add(coords,accessors[idx],len(remap),bounds=limits)
            print(f'Foliage source reduced from {len(old)//3:,} to {len(selected)//3:,} complete-leaf triangles')
    if target:
        filename='kade-thinned-leaf-islands.bin'
        (directory/filename).write_bytes(target)
        gltf['buffers'].append(dict(uri=filename,byteLength=len(target)))
