"""Import registered GLBs and fold their embedded PBR maps into a shared atlas."""
from io import BytesIO
import json
from pathlib import Path
import struct

from PIL import Image, ImageOps

from convert import mesh_import, registered
from pack import require


def source(slug, output=None, material_ids=None, provider='grab3d'):
    path=Path('sources')/provider/slug/(slug+'.glb')
    registered(str(path))
    raw=path.read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+length])
    images=memoryview(raw)[28+length:]
    mats=[dict(material,name=material.get('name') or f'Material_{i}')
          for i,material in enumerate(doc['materials'])]
    objects=mesh_import(path,path.as_posix(),{m['name']:(material_ids or {}).get(m['name'],0) for m in mats})

    def place(a,b,rect):
        x,y,w,h=rect
        regions={}
        for material in mats:
            spec=material.get('pbrMetallicRoughness',{})
            if not spec.get('baseColorTexture'):
                continue
            regions[material['name']]=rect

            def image(key, fallback, destination='RGB'):
                if not key:
                    return Image.new(destination,(w,h),fallback)
                texture=doc['textures'][key['index']]
                item=doc['images'][texture['source']]
                view=doc['bufferViews'][item['bufferView']]
                start=view.get('byteOffset',0)
                with Image.open(BytesIO(images[start:start+view['byteLength']])) as img:
                    return img.convert(destination).resize((w,h),Image.Resampling.LANCZOS)

            color=image(spec.get('baseColorTexture'),(255,255,255,255),'RGBA')
            normal=image(material.get('normalTexture'),(128,128,255))
            orm=image(spec.get('metallicRoughnessTexture'),(255,255,255))
            data=Image.merge('RGBA',(normal.getchannel('R'),ImageOps.invert(normal.getchannel('G')),
                                     orm.getchannel('G').point(lambda v:round(v*spec.get('roughnessFactor',1))),
                                     orm.getchannel('B').point(lambda v:round(v*spec.get('metallicFactor',1)))))
            a.paste(color,(x,y))
            b.paste(data,(x,y))
            break
        require(regions,f'{slug} has no embedded diffuse map')
        for obj in objects:
            uv=obj.data.uv_layers.active
            if not uv:
                continue
            for poly in obj.data.polygons:
                mat=obj.data.materials[poly.material_index]
                if mat.name not in regions:
                    continue
                for li in poly.loop_indices:
                    u,v=uv.data[li].uv
                    uv.data[li].uv=((x+.5+min(1,max(0,u))*(w-1))/1024,
                                    (y+.5+(1-min(1,max(0,v)))*(h-1))/1024)
    if output is not None:
        place(*output)
    return objects


def islands(obj):
    """Find triangles of each welded source island while preserving their UV seams."""
    coords={}
    parent=[]
    canonical=[]
    for vertex in obj.data.vertices:
        key=tuple(round(v,5) for v in vertex.co)
        slot=coords.setdefault(key,len(coords))
        if slot==len(parent):
            parent.append(slot)
        canonical.append(slot)

    def root(i):
        while i!=parent[i]:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i

    for edge in obj.data.edges:
        a,b=(root(canonical[i]) for i in edge.vertices)
        parent[a]=b
    groups={}
    for face in obj.data.polygons:
        groups.setdefault(root(canonical[face.vertices[0]]),[]).append(face.index)
    return list(groups.values())
