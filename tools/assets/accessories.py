"""Texture and attach real object scans to the renderer's rigid bone frames."""
from mathutils import Matrix, Vector
from convert import BASE, BONE, CONTRACT, ERA, convert, game
from kit import gltf, surface_materials
from pack import Pack, publish

CASES=[
    ('fishermans_hat','hat','head',(.0,.042,.012),.31),
    ('digital_wrist_watch','watch','hand_l',(-.021,.049,-.012),.047),
]


def build(out):
    packs=[]
    indices={}
    for index,(slug,short,bone,target,width) in enumerate(CASES):
        directory,doc,nodes=gltf(slug)
        items=list(nodes.values())
        points=[game(obj.matrix_world@v.co) for obj in items for v in obj.data.vertices]
        lo=[min(p[i] for p in points) for i in range(3)]
        hi=[max(p[i] for p in points) for i in range(3)]
        centre=[(a+b)/2 for a,b in zip(lo,hi)]
        if short=='hat':
            centre[1]=lo[1]
        scale=width/(hi[0]-lo[0])
        matrix=Matrix.Diagonal((scale,scale,scale,1))
        def blender(p):
            return Vector((p[0],-p[2],p[1]))
        transform=Matrix.Translation(blender(target))@matrix@Matrix.Translation(-blender(centre))
        old={obj:obj.matrix_world.copy() for obj in items}
        for obj,initial in old.items():
            obj.matrix_world=transform @ initial
        import bpy
        bpy.context.view_layer.update()
        pack=Pack()
        surface_materials(directory,doc,items,pack,BASE+80+index*4,slug)
        mid=CONTRACT['MESH_ASSET_BASE']+330+index
        convert(pack,f'character/accessory/{short}',mid,[items],ERA['PRESENT'],origin=(0,0,0),
                metadata=dict(slot='accessory',bodyType='universal',bone=BONE[bone.upper()]))
        indices[short]=mid
        packs.append(pack)
    publish(packs,out,'people-accessories',CONTRACT)
    return indices
