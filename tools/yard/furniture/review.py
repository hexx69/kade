"""Review exported GLBs in Cycles from fixed 1.5 m cameras, with CPU rendering."""
import argparse
import json
from math import cos, radians, sin, tau
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector


def material_review(material):
    if material.name.split('.')[0] == 'glazing':
        return
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    vertex = nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Color'
    shade = nodes.new('ShaderNodeMixRGB')
    shade.blend_type = 'MULTIPLY'
    shade.inputs[0].default_value = 1
    base = shader.inputs['Base Color']
    if base.is_linked:
        links.new(base.links[0].from_socket, shade.inputs[1])
    else:
        shade.inputs[1].default_value = base.default_value
    links.new(vertex.outputs['Alpha'],shade.inputs[2])
    links.new(shade.outputs[0],base)


def load(path, offset=(0,0,0), apply_ao=True):
    previous = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    objects = set(bpy.data.objects)-previous
    roots = [o for o in objects if o.parent not in objects]
    near = next(o for o in roots if o.name.split('.')[0]=='near')
    for o in roots:
        if o != near:
            for child in o.children_recursive:
                bpy.data.objects.remove(child,do_unlink=True)
            bpy.data.objects.remove(o,do_unlink=True)
    near.location += Vector(offset)
    kept = [near,*near.children_recursive]
    if apply_ao:
        materials = {mat for o in kept if o.type=='MESH' for mat in o.data.materials}
        for material in materials:
            if material.get('kade_review') is None:
                material_review(material)
                material['kade_review'] = 1
    return kept


def plane(name, loc, scale, color):
    bpy.ops.mesh.primitive_plane_add(size=2,location=loc)
    obj=bpy.context.object
    obj.name=name
    obj.scale=(*scale,1)
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*color,1)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    links=mat.node_tree.links
    bs=nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=.92
    tex=nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value=5.5
    coordinates=nodes.new('ShaderNodeTexCoord')
    links.new(coordinates.outputs['Object'],tex.inputs['Vector'])
    ramp=nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color=(*[c*.64 for c in color],1)
    ramp.color_ramp.elements[1].color=(*[c*1.24 for c in color],1)
    links.new(tex.outputs['Fac'],ramp.inputs[0])
    links.new(ramp.outputs[0],bs.inputs['Base Color'])
    obj.data.materials.append(mat)
    return obj


def cutout_floor(name, center, radius, level, material):
    n=48
    angles=[tau*i/n for i in range(n)]
    cx,cy=center
    points=[(cx+r*cos(a),cy+r*sin(a),level) for r in (radius,45) for a in angles]
    quads=[(i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n)]
    data=bpy.data.meshes.new(name)
    data.from_pydata(points,[],quads)
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(material)
    return obj


def capture(scene,camera,sun,path,at,target,width,height,angle,bounds=None):
    camera.location=at
    camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.lens=angle
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    if bounds:
        lo,hi=bounds
        points=[Vector((x,-z,y)) for x in (lo[0],hi[0]) for y in (lo[1],hi[1]) for z in (lo[2],hi[2])]
        for _ in range(8):
            bpy.context.view_layer.update()
            projections=[world_to_camera_view(scene,camera,p) for p in points]
            if all(.065<p.x<.935 and .07<p.y<.93 for p in projections):
                break
            camera.data.lens*=.90
    scene.render.filepath=str(path.resolve())
    bpy.ops.render.render(write_still=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('assets',type=Path)
    parser.add_argument('views',type=Path)
    parser.add_argument('--scene-only',action='store_true')
    parser.add_argument('--street-layout',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.views.mkdir(exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=8
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=4
    scene.render.threads_mode='FIXED'
    scene.render.threads=3
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.quality=91
    scene.view_settings.view_transform='AgX'
    scene.world=bpy.data.worlds.new('Cool sky')
    scene.world.use_nodes=True
    sky=scene.world.node_tree.nodes.get('Background')
    sky.inputs[0].default_value=(.43,.59,.84,1)
    sky.inputs[1].default_value=.46
    bpy.ops.object.light_add(type='SUN')
    sun=bpy.context.object
    sun.rotation_euler=(radians(62),radians(-26),radians(-27))
    sun.data.energy=2.55
    sun.data.color=(1,.74,.49)
    sun.data.angle=radians(3)
    bpy.ops.object.camera_add()
    camera=bpy.context.object
    camera.data.clip_end=150
    scene.camera=camera
    floor=plane('Pavement',(0,0,-.003),(28,28),(.34,.32,.29))
    index=json.loads((args.assets/'index.json').read_text())
    if not args.scene_only:
        for item in index:
            name=item['name']
            if args.views.joinpath(name+'.jpg').exists():
                continue
            if name=='manhole-cover':
                floor.hide_render=True
                inset=cutout_floor('Manhole aperture',(0,0),.381,-.001,floor.data.materials[0])
            else:
                inset=None
            objects=load(args.assets/(name+'.glb'))
            lo,hi=item['bounds']
            width,height,depth=item['size']
            cx=(lo[0]+hi[0])*.5
            cz=(lo[2]+hi[2])*.5
            distance=max(1.2,width*1.47,height*1.78,depth*1.52)
            capture(scene,camera,sun,args.views/(name+'.jpg'),
                    (cx+distance*.53,-cz-distance,1.5),(cx,-cz,max(.01,height*.50)),480,340,43,item['bounds'])
            for obj in reversed(objects):
                bpy.data.objects.remove(obj,do_unlink=True)
            if inset:
                bpy.data.objects.remove(inset,do_unlink=True)
                floor.hide_render=False
            bpy.data.orphans_purge(do_local_ids=True,do_linked_ids=True,do_recursive=True)

    if not args.scene_only and (args.views/'pavement.jpg').exists():
        return

    # Four sidewalk rows let the set be read as an inventory in one view.
    load(Path('../buildings/out/orchard-deli.glb'),(-2,1.35,0),False)
    if args.street_layout:
        bpy.data.objects.remove(floor,do_unlink=True)
        plane('Pavement',(0,-3.05,-.002),(31,7.10),(.37,.34,.30))
        road=plane('Road base',(0,-18,-.205),(31,12),(.135,.133,.133))
        cutout_floor('Road with manhole',(1.7,-11.1),.381,-.145,road.data.materials[0])
        for x in range(-20,21):
            if x in (-6,-5):
                continue
            bpy.ops.mesh.primitive_cube_add(size=2,location=(x,-10.115,-.083))
            kerb=bpy.context.object
            kerb.scale=(.497,.122,.076)
            kerb.data.materials.append(bpy.data.materials['Pavement'])
        fixture_wall=next((m for m in bpy.data.materials if m.name.startswith('nyc_brick_red')),None)
        for x,height in ((3.08,1.8),(4.7,1.71),(6.3,1.71),(7.9,1.71)):
            bpy.ops.mesh.primitive_cube_add(size=2,location=(x,-2.88,height*.5))
            display=bpy.context.object
            display.scale=(.39,.17,height*.5)
            if fixture_wall:
                display.data.materials.append(fixture_wall)
    rows=[
        [('traffic-signal',-6),('cobra-lamp',4.5),('construction-barrier',6.5),('traffic-cone',8),('traffic-drum',9.0),
         ('kerb-ramp',-5.8),('manhole-cover',1.7),('sidewalk-grate',3.2)],
        [('bus-shelter',-2.9),('locked-bicycle',.3),('parking-meter',1.6),('fire-hydrant',2.3),
         ('wire-litter-basket',3.0),('fire-alarm-post',5.4),('park-railing',7.5),('park-bench',9.9)],
        [('tree-pit',-6.2),('tree-guard',-6.2),('hot-dog-cart',-3.6),('news-box-ochre',-1.78),
         ('news-box-oxide',-.92),('news-box-green',-.06),('letter-box',.80),('planter',1.65),
         ('dumpster',3.25),('rubbish-pile',5),('rubbish-bag-1',6.1),('rubbish-bag-2',6.8),
         ('rubbish-bag-3',7.5),('rubbish-bag-4',8.2),('cardboard-boxes',9.1)],
        [('scaffold-shed-bay',-6.6),('utility-cabinet',-4.4),('cellar-hatch',-3),
         ('roof-water-tank',.35),('roof-ventilator',2.3),('window-air-conditioner',3.08),
         ('blade-sign-1',4.7),('blade-sign-2',6.3),('blade-sign-3',7.9)]
    ]
    for z,row in zip((11.1,8.6,5.5,3.15),rows):
        for name,x in row:
            height=.034 if name=='manhole-cover' else 0
            if name in ('window-air-conditioner','blade-sign-1','blade-sign-2','blade-sign-3'):
                height=.80
            if args.street_layout and z>10:
                height=-.145
            load(args.assets/(name+'.glb'),(x,-z,height))
    scene.cycles.samples=20
    capture(scene,camera,sun,args.views/'pavement.jpg',(8.65,-31,1.5),(1,-6.6,3.46),1260,740,36)


if __name__=='__main__':
    main()
