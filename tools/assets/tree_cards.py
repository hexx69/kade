"""Bake two orthogonal, textured tree silhouettes into room in the tree atlas."""
import struct

import bpy
from PIL import Image
from convert import bake, blender
from mips import decode_bc7
from pack import VERT
from review import REVIEW, aim, preview_material, reconstruct, texture
from shapes import clear


def channel(surface, blob, key):
    mip = surface[key][0]
    return decode_bc7(blob[mip['offset']:mip['offset']+mip['bytes']],surface['size'])


def bake_cards(definition, index, blob, result):
    clear()
    surface = index['surfaces'][0]
    maps = [texture(blob[m['offset']:m['offset']+m['bytes']],surface['size'],key=='a',
                    f'round2-tree-source-{key}') for key in ('a','b') if (m:=surface[key][0])]
    materials = {m['id']:preview_material(m,maps,f'Tree {m["id"]}',True) for m in index['materials']}
    for mat in materials.values():
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        original = nodes.get('Principled BSDF')
        emission = nodes.new('ShaderNodeEmission')
        links.new(original.inputs['Base Color'].links[0].from_socket,emission.inputs['Color'])
        opacity = original.inputs['Alpha']
        if opacity.is_linked:
            mix = nodes.new('ShaderNodeMixShader')
            links.new(opacity.links[0].from_socket,mix.inputs[0])
            links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
            links.new(emission.outputs[0],mix.inputs[2])
            shader = mix.outputs[0]
        else:
            shader = emission.outputs[0]
        links.new(shader,nodes.get('Material Output').inputs[0])
    tree = reconstruct(definition,blob,materials)
    lo,hi = definition['min'],definition['max']
    cx,cy,cz = [(a+b)/2 for a,b in zip(lo,hi)]
    width = max(hi[0]-lo[0],hi[2]-lo[2],hi[1]-lo[1])*1.04
    scene = bpy.context.scene
    cam = bpy.data.cameras.new('Orthographic foliage')
    camera = bpy.data.objects.new('Orthographic foliage',cam)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    cam.type = 'ORTHO'
    cam.ortho_scale = width
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.transparent_max_bounces = 24
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 1
    scene.render.resolution_x = scene.render.resolution_y = 504
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.color_mode='RGBA'

    a = Image.new('RGBA',(1024,1024),(57,60,40,0))
    b = Image.new('RGBA',(1024,1024),(128,128,175,0))
    for image,key in ((a,'a'),(b,'b')):
        source = channel(surface,blob,key)
        source = Image.merge('RGBA',tuple(band.resize((512,512),Image.Resampling.LANCZOS)
                                          for band in source.split()))
        image.paste(source,(0,0))
    for j,direction in enumerate(((0,0,-1),(1,0,0))):
        camera.location=blender(tuple(c+v*width*2 for c,v in zip((cx,cy,cz),direction)))
        aim(camera,(cx,cy,cz))
        path = REVIEW / f'round2-tree-card-{j}.png'
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        with Image.open(path) as image:
            a.paste(image.convert('RGBA'),(4+j*512,516))
    mids = [m['id'] for m in index['materials'] if m['kind']=='masked']
    mid = mids[0]
    # Preserve the source foliage shader and its cutout mode at all levels.
    result.surface(surface['id'],surface['name']+' and distant cards',1,a,b,
                   cutouts=((0,0,512,512),(4,516,504,504),(516,516,504,504)))
    bpy.data.objects.remove(tree,do_unlink=True)
    mesh=bpy.data.meshes.new('Crossed foliage cards')
    positions=[]
    faces=[]
    for j in range(2):
        for horizontal, vertical in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)):
            p = (cx+horizontal*width,cy+vertical*width,cz) if j==0 else (cx,cy+vertical*width,cz+horizontal*width)
            positions.append(blender(p))
        n=4*j
        faces.extend(((n,n+1,n+2,n+3),(n+3,n+2,n+1,n)))
    mesh.from_pydata(positions,[],faces)
    material=bpy.data.materials.new('Tree card cutout')
    material['kpk_id']=mid
    mesh.materials.append(material)
    uv=mesh.uv_layers.new()
    for poly in mesh.polygons:
        j=poly.index//2
        for loop in poly.loop_indices:
            index=mesh.loops[loop].vertex_index%4
            u,v=((0,1),(1,1),(1,0),(0,0))[index]
            uv.data[loop].uv=((4+j*512+u*504)/1024,(516+v*504)/1024)
    obj=bpy.data.objects.new('Crossed foliage cards',mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    level, points=bake([obj],False,1,.21,1,(0,0,0),lo[1])
    return level,points


def half_uv(level):
    screen,raw,skin,indices,parts=level
    vertices=bytearray(raw)
    for offset in range(0,len(vertices),VERT.size):
        u,v=struct.unpack_from('<2f',vertices,offset+20)
        struct.pack_into('<2f',vertices,offset+20,u*.5,v*.5)
    return screen,vertices,skin,indices,parts
