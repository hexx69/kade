from pathlib import Path
import sys
import bpy
from mathutils import Vector

for path in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(Path(path).resolve()),use_image_search=False, use_anim=False)
    for o in bpy.context.scene.objects:
        if o.type=='ARMATURE':
            for b in o.data.bones:
                p=o.matrix_world@b.head_local
                print('BONE', b.name, b.parent.name if b.parent else '', tuple(round(x,3) for x in p))
        if o.type=='MESH':
            print('MESH',o.name,len(o.data.vertices),len(o.data.polygons),
                  'BOUNDS', [tuple(round(v,4) for v in o.matrix_world@Vector(p)) for p in o.bound_box])
            for m in o.data.materials:
                print('MATERIAL',m.name,[(n.image.name,n.image.filepath) for n in m.node_tree.nodes if n.type=='TEX_IMAGE'] if m.node_tree else [])
