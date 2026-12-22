"""Exact planar meshes and source-textured window impostors for the apartment bays."""
import struct

import bpy
from PIL import Image
from convert import blender
from lod_pass import lod_stream, screens, shorten, unpack_mesh
from pack import VERT
from review import REVIEW, aim, preview_material, reconstruct, texture
from shapes import clear

OPENINGS = {
    'wall-standard-standard-01':None,
    'wall-window-centered-large-01':(.55,.46,2.45,2.15),
    'wall-window-centered-small-01':(1,.46,2,2.15),
}
FRAMES = {'window-centered-large-01':(685,621,174,188),
          'window-centered-small-01':(875,621,100,201)}


def plane(positions, indices, material, screen, uv):
    vertices=bytearray()
    for x,y,z in positions:
        u,v=uv(x,y)
        vertices.extend(VERT.pack(x,y,z,0,0,-127,0,-127,0,0,-127,u,v,250,25,0,0))
    return (screen,vertices,b'',struct.pack('<'+'I'*len(indices),*indices),
            [dict(material=material,firstIndex=0,indexCount=len(indices))])


def bay(definition, blob):
    short=definition['name'].rsplit('/',1)[1]
    aperture=OPENINGS[short]
    old=definition['lods'][0]['parts'][0]['material']
    lo,hi=definition['min'],definition['max']
    points=[(lo[0],lo[1],0),(lo[0],hi[1],0),(hi[0],hi[1],0),(hi[0],lo[1],0)]
    if aperture:
        x,y,x1,y1=aperture
        points.extend(((x,y,0),(x,y1,0),(x1,y1,0),(x1,y,0)))
    indices=([0,1,2,0,2,3] if not aperture else
             [j for i in range(4) for j in (i,(i+1)%4,(i+1)%4+4,i,(i+1)%4+4,i+4)])
    screen=screens(definition)
    return [plane(points,indices,old,value,lambda x,y:(.6640615-x*.1097005,.9980469-y*.1653644))
            for value in (1,screen[0],screen[1])]


def window_atlas(definition, index, blob, a, b, impostor, render=True):
    short=definition['name'].rsplit('/',1)[-1]
    box=FRAMES[short]
    x,y,w,h=box
    low,high=definition['min'],definition['max']
    if render:
        clear()
        maps=[texture(blob[m['offset']:m['offset']+m['bytes']],index['surfaces'][0]['size'],key=='a',
                      f'apartment-source-{key}')
              for key in ('a','b') if (m:=index['surfaces'][0][key][0])]
        materials={m['id']:preview_material(m,maps,f'Apartment {m["id"]}',True) for m in index['materials']}
        for m in index['materials']:
            mat=materials[m['id']]
            nodes,links=mat.node_tree.nodes,mat.node_tree.links
            unlit=nodes.new('ShaderNodeEmission')
            if m['kind']=='glass':
                unlit.inputs['Color'].default_value=(.066,.052,.041,1)
            else:
                links.new(nodes.get('Principled BSDF').inputs['Base Color'].links[0].from_socket,unlit.inputs[0])
            links.new(unlit.outputs[0],nodes.get('Material Output').inputs[0])
        reconstruct(definition,blob,materials)
        scene=bpy.context.scene
        camera=bpy.data.cameras.new('Window elevation bake')
        view=bpy.data.objects.new('Window elevation bake',camera)
        bpy.context.collection.objects.link(view)
        scene.camera=view
        camera.type='ORTHO'
        center=[(p+q)*.5 for p,q in zip(low,high)]
        dx,dy=high[0]-low[0],high[1]-low[1]
        camera.ortho_scale=max(dx,dy)
        view.location=blender((center[0],center[1],-6))
        aim(view,center)
        scene.render.engine='CYCLES'
        scene.render.threads_mode='FIXED'
        scene.render.threads=1
        scene.cycles.samples=12
        scene.render.resolution_x=round(220*dx)
        scene.render.resolution_y=round(220*dy)
        scene.render.resolution_percentage=100
        scene.render.film_transparent=True
        scene.render.image_settings.color_mode='RGBA'
        scene.view_settings.view_transform='Standard'
        scene.render.filepath=str(REVIEW/f'round2-{short}-impostor.png')
        bpy.ops.render.render(write_still=True)
        with Image.open(scene.render.filepath) as image:
            image=image.convert('RGBA').resize((w,h),Image.Resampling.LANCZOS)
            a.paste(image,(x,y))
        b.paste((128,128,166,0),(x,y,x+w,y+h))
    bpy.context.view_layer.update()
    source=definition['lods'][0]
    lod_screen=screens(definition)
    obj=unpack_mesh(definition,blob)
    middle=shorten(obj,126,lod_screen[0],low[1])
    lx,ly,lz=low
    hx,hy,_=high
    points=[(lx,ly,lz),(lx,hy,lz),(hx,hy,lz),(hx,ly,lz)]
    far=plane(points,[0,1,2,0,2,3],impostor,lod_screen[1],
              lambda u,v:((x+.5+(u-lx)/(hx-lx)*(w-1))/1024,
                          (y+.5+(hy-v)/(hy-ly)*(h-1))/1024))
    return [lod_stream(source,blob),middle,far]
