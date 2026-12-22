"""Rebuild a Blender scene from converted vertex streams and BC7 data."""
from io import BytesIO
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector, Quaternion
from PIL import Image, ImageDraw
from convert import CONTRACT, blender
from pack import VERT, WORD, SKIN, read
from shapes import box, clear

REVIEW = Path('review').resolve()


def texture(data, size, srgb, name):
    # DDS DX10 wrapper tells Pillow to decode BC7 into a preview image.
    header = [124, 0x81007, size, size, size*size, 0, 1] + [0]*11
    header += [32, 4, int.from_bytes(b'DX10', 'little'), 0, 0, 0, 0, 0]
    header += [0x1000, 0, 0, 0, 0]
    dds = b'DDS ' + struct.pack('<31I5I', *header, 99 if srgb else 98, 3, 0, 1, 0)
    img = Image.open(BytesIO(dds + bytes(data)))
    dest = REVIEW / (name + '.png')
    img.save(dest)
    result = bpy.data.images.load(str(dest), check_existing=True)
    result.alpha_mode='CHANNEL_PACKED'
    if not srgb:
        result.colorspace_settings.name = 'Non-Color'
    return result


def preview_material(entry, maps, name, parity=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    if parity:
        bsdf.inputs['Specular IOR Level'].default_value=0
    a, b = [nodes.new('ShaderNodeTexImage') for _ in range(2)]
    a.image, b.image = maps
    a.interpolation = b.interpolation = 'Linear'
    links.new(a.outputs['Color'], bsdf.inputs['Base Color'])
    channels = nodes.new('ShaderNodeSeparateColor')
    links.new(b.outputs['Color'], channels.inputs[0])
    links.new(channels.outputs['Blue'], bsdf.inputs['Roughness'])
    links.new(b.outputs['Alpha'], bsdf.inputs['Metallic'])
    # Recreate tangent Z from the stored normal XY for the close review.
    unpack=nodes.new('ShaderNodeVectorMath')
    unpack.operation='MULTIPLY_ADD'
    unpack.inputs[1].default_value=(2,-2,0)
    unpack.inputs[2].default_value=(-1,1,0)
    links.new(b.outputs['Color'],unpack.inputs[0])
    length=nodes.new('ShaderNodeVectorMath')
    length.operation='DOT_PRODUCT'
    links.new(unpack.outputs['Vector'],length.inputs[0])
    links.new(unpack.outputs['Vector'],length.inputs[1])
    z=nodes.new('ShaderNodeMath')
    z.operation='SUBTRACT'
    z.inputs[0].default_value=1
    z.use_clamp=True
    links.new(length.outputs['Value'],z.inputs[1])
    root=nodes.new('ShaderNodeMath')
    root.operation='SQRT'
    links.new(z.outputs[0],root.inputs[0])
    group=nodes.new('ShaderNodeCombineXYZ')
    links.new(root.outputs[0],group.inputs['Z'])
    xyz=nodes.new('ShaderNodeVectorMath')
    xyz.operation='ADD'
    links.new(unpack.outputs['Vector'],xyz.inputs[0])
    links.new(group.outputs[0],xyz.inputs[1])
    rescale=nodes.new('ShaderNodeVectorMath')
    rescale.operation='MULTIPLY_ADD'
    rescale.inputs[1].default_value=(.5,.5,.5)
    rescale.inputs[2].default_value=(.5,.5,.5)
    links.new(xyz.outputs['Vector'],rescale.inputs[0])
    normal=nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value=1 if parity else .65
    links.new(rescale.outputs['Vector'],normal.inputs['Color'])
    links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])
    if entry['kind'] in ('masked','hair'):
        links.new(a.outputs['Alpha'], bsdf.inputs['Alpha'])
    if entry['kind'] == 'glass':
        bsdf.inputs['Transmission Weight'].default_value = .9
        bsdf.inputs['IOR'].default_value = 1.46
    if entry['kind'] == 'skin' and not parity:
        bsdf.inputs['Subsurface Weight'].default_value = .09
        bsdf.inputs['Subsurface Radius'].default_value = (1,.36,.22)
        bsdf.inputs['Subsurface Scale'].default_value = .009
    if entry['kind'] == 'carpaint':
        bsdf.inputs['Coat Weight'].default_value = .46
        bsdf.inputs['Coat Roughness'].default_value = .19
    if entry['emissive']:
        links.new(a.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = entry['emissive']
    return m


def reconstruct(definition, blob, materials, level=0, pose=None, tint=0xffffffff):
    lod = definition['lods'][level]
    vo, vc = lod['vertexOffset'], lod['vertexCount']
    rows = tuple(VERT.iter_unpack(blob[vo:vo+vc*VERT.size]))
    points = [blender(row[:3]) for row in rows]
    if pose is not None:
        so = lod['skinOffset']
        skin = SKIN.iter_unpack(blob[so:so+vc*SKIN.size])
        points = [blender(pose(Vector(row[:3]), bones)) for row, bones in zip(rows, skin)]
    io = lod['indexOffset']
    mesh = bpy.data.meshes.new(definition['name'])
    faces, mids = [], []
    for i, part in enumerate(lod['parts']):
        start = io + part['firstIndex']*4
        end = start + part['indexCount']*4
        faces.extend(struct.iter_unpack('<3I', blob[start:end]))
        mids.extend([i] * (part['indexCount']//3))
        material=materials[part['material']]
        if tint != 0xffffffff:
            material=material.copy()
            links,nodes=material.node_tree.links,material.node_tree.nodes
            old=nodes.get('Principled BSDF').inputs['Base Color']
            source=old.links[0].from_socket
            attribute=nodes.new('ShaderNodeVertexColor')
            attribute.layer_name='KADE tint'
            mix=nodes.new('ShaderNodeMixRGB')
            mix.inputs[1].default_value=(1,1,1,1)
            rgb=[((tint>>(8*i))&255)/255 for i in range(3)]
            mix.inputs[2].default_value=(*rgb,1)
            links.new(attribute.outputs['Color'],mix.inputs[0])
            multiply=nodes.new('ShaderNodeMixRGB')
            multiply.blend_type='MULTIPLY'
            multiply.inputs[0].default_value=1
            links.new(source,multiply.inputs[1])
            links.new(mix.outputs[0],multiply.inputs[2])
            links.new(multiply.outputs[0],old)
        mesh.materials.append(material)
    mesh.from_pydata(points, [], faces)
    if tint!=0xffffffff:
        color=mesh.color_attributes.new(name='KADE tint',type='FLOAT_COLOR',domain='POINT')
        color.data.foreach_set('color',[c for row in rows for c in
                                       (row[-2]/255,row[-2]/255,row[-2]/255,1)])
    uv = mesh.uv_layers.new()
    for polygon, mid in zip(mesh.polygons, mids):
        polygon.material_index = mid
        polygon.use_smooth = True
        for li in polygon.loop_indices:
            row = rows[mesh.loops[li].vertex_index]
            uv.data[li].uv = (row[11], 1-row[12])
    if pose is None:
        mesh.normals_split_custom_set_from_vertices([blender(row[3:6]).normalized() for row in rows])
    obj = bpy.data.objects.new(definition['name'], mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def aim(obj, target):
    obj.rotation_euler = (blender(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def lamp(name, location, target, energy, rgb, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.color = rgb
    data.shape = 'DISK'
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = blender(location)
    aim(obj, target)


def street(target, location, lens, outfile, night=True, width=780, height=530, samples=16, match=None, dry_ground=False, readable_fill=False):
    scene = bpy.context.scene
    wet = bpy.data.materials.new('Rain-speckled asphalt')
    wet.use_nodes = True
    nodes, links = wet.node_tree.nodes, wet.node_tree.links
    shader = nodes.get('Principled BSDF')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 4.5
    coords = nodes.new('ShaderNodeTexCoord')
    links.new(coords.outputs['Object'], noise.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = .34
    ramp.color_ramp.elements[0].color = (.07,.07,.07,1)
    ramp.color_ramp.elements[1].position = .70
    ramp.color_ramp.elements[1].color = (.76,.76,.76,1)
    links.new(noise.outputs['Fac'], ramp.inputs[0])
    links.new(ramp.outputs[0], shader.inputs['Roughness'])
    shader.inputs['Base Color'].default_value = (.025,.022,.019,1)
    if dry_ground:
        links.remove(shader.inputs['Roughness'].links[0])
        shader.inputs['Roughness'].default_value = .87
        shader.inputs['Base Color'].default_value = (.12,.115,.105,1)
    ground = box((0,-.052,0),(180,.10,180),wet,0)
    scene.world = bpy.data.worlds.new('Weak blue sky')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.24,.38,.61,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .066 if night else .6
    if night:
        lamp('Sodium street lamp', (target[0]-1.2, max(4, target[1]+2.7), -1.3), target,
             840, (1,.50,.23), .42)
        lamp('Weak reflection of blue sky', (target[0]+2.8,3.9,1.5), target, 57, (.38,.57,1), 3.8)
    else:
        key=bpy.data.lights.new('Low afternoon sun','SUN')
        key.energy=2.35
        key.color=(1,.69,.45)
        key.angle=math.radians(2.5)
        sun=bpy.data.objects.new('Low afternoon sun',key)
        bpy.context.collection.objects.link(sun)
        sun.location=blender((-4,2.7,-8))
        aim(sun,(0,1.35,0))
    if match:
        neutral=match=='neutral'
        key.energy=3.08 if neutral else 5.5
        key.color=(1,.98,.96) if neutral else (1,.60,.33)
        sun_direction=(.47,.70,-.536) if neutral else (-.59,.21,-.78)
        sun.location=blender(sun_direction)
        aim(sun,(0,0,0))
        sky=scene.world.node_tree.nodes['Background']
        sky.inputs['Strength'].default_value=.18
        sky.inputs['Color'].default_value=(1,1,1,1) if neutral else (.33,.60,1,1)
    if readable_fill:
        lamp('Open-sky fill', (1.6, 3.6, -2.1), target, 220, (.76,.86,1), 3.2)
        scene.view_settings.exposure = .4
    camera = bpy.data.cameras.new('Street camera')
    camera.lens = lens
    if match:
        camera.sensor_fit='VERTICAL'
        camera.sensor_height=24
        camera.angle_y=math.radians(lens)
    obj = bpy.data.objects.new('Street camera', camera)
    bpy.context.collection.objects.link(obj)
    obj.location = blender(location)
    aim(obj, target)
    scene.camera = obj
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 1
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.render.filepath = str(REVIEW / outfile)
    bpy.ops.render.render(write_still=True)


def load_stage(stage, names=None, parity=False, directory=Path('out')):
    manifest = json.loads((directory/'index.json').read_text())
    assets = {}
    for entry in manifest['packs']:
        file = directory / Path(entry['url']).name
        if stage is not None and not file.name.startswith(stage + '-'):
            continue
        index, blob = read(file.read_bytes(), CONTRACT)
        meshes=[item for item in index['meshes'] if names is None or item['name'] in names]
        used={p['material'] for m in meshes for l in m['lods'] for p in l['parts']}
        entries=[m for m in index['materials'] if m['id'] in used]
        needed={m['surface'] for m in entries}
        surfaces = {}
        for surface in index['surfaces']:
            if surface['id'] not in needed:
                continue
            sid, size = surface['id'], surface['size']
            surfaces[sid] = [texture(blob[m['offset']:m['offset']+m['bytes']], size, key=='a',
                                     f'{file.stem}-{sid}-{key}') for key in ('a','b') if (m := surface[key][0])]
        materials = {m['id']:preview_material(m,surfaces[m['surface']],f'{stage}/{m["id"]}',parity)
                     for m in entries}
        for asset in meshes:
            assets[asset['name']] = (asset, blob, materials)
    return assets


def view(stage, focus=None, lighting='night'):
    REVIEW.mkdir(exist_ok=True)
    assets = load_stage(stage)
    clear()
    if focus:
        asset = assets[focus]
        obj = reconstruct(*asset)
        category = focus.split('/')[0]
        if category == 'character':
            target, camera, lens = (0,1.47,-.025), (.49,1.54,-1.44), 54
        elif category == 'vehicle':
            if focus + '/wheel' in assets:
                for x in (-.76,.76):
                    for z in (-1.44,1.39):
                        wheel = reconstruct(*assets[focus + '/wheel'])
                        wheel.location = blender((x,.327,z))
                        if x < 0:
                            wheel.rotation_euler.z = math.pi
            target, camera, lens = (0,.61,0), (2.52,1.03,-1.61), 26
        else:
            height = asset[0]['max'][1]
            target, camera, lens = (0,height*.5,0), (height*.72,height*.72,-height*1.55), 36
        street(target,camera,lens,focus.replace('/','-')+'-'+lighting+'.png',night=lighting=='night')
        return
    names = [n for n in assets if not n.endswith('/wheel')]
    rows = []
    for name in names:
        clear()
        asset = assets[name]
        reconstruct(*asset)
        height = asset[0]['max'][1] - asset[0]['min'][1]
        reach = max(height, *(b-a for a,b in zip(asset[0]['min'],asset[0]['max'])))
        y = max(height*.48,.05)
        file = name.replace('/','-')+'-line.png'
        street((0,y,0),(reach*1.00,y+reach*.32,-reach*1.68),41,file,
               night=True,width=340,height=255)
        rows.append((name,file))
    key = {'props-2026':'props','characters-2026':'characters','cars-2026':'vehicles'}.get(stage,stage)
    sheet = Image.new('RGB', (1020, 280*math.ceil(len(rows)/3)), (19,18,17))
    draw = ImageDraw.Draw(sheet)
    for i, (name, file) in enumerate(rows):
        x, y = i%3*340, i//3*280
        sheet.paste(Image.open(REVIEW/file),(x,y))
        draw.text((x+10,y+258),name,fill=(235,231,210))
    sheet.save(REVIEW/f'kade-assets-{key}.png')


def poses(stage, name):
    from rest import skeleton_pose
    REVIEW.mkdir(exist_ok=True)
    asset=load_stage(stage)[name]
    sheet=Image.new('RGB',(960,690),(22,20,19))
    draw=ImageDraw.Draw(sheet)
    for i, pose in enumerate(('walk','sit','reach','fall')):
        clear()
        reconstruct(*asset,pose=skeleton_pose(pose))
        file=f'{name.replace("/","-")}-{pose}.png'
        street((0,.80,0),(.78,1.21,-3.25),34,file,night=False,width=480,height=320)
        x,y=i%2*480,i//2*345
        sheet.paste(Image.open(REVIEW/file),(x,y))
        draw.text((x+8,y+322),pose,fill=(240,240,220))
    sheet.save(REVIEW/(name.replace('/','-')+'-poses.png'))


def captured_pose(frame):
    """Apply absolute KAN rotations with the same parent offsets as the simulation."""
    from convert import BONE
    from rocketbox import target_points
    pivots=target_points()
    parents={'PELVIS':'PELVIS','TORSO':'PELVIS','HEAD':'TORSO'}
    for side in ('L','R'):
        for child,parent in [('UARM','TORSO'),('LARM','UARM'),('HAND','LARM'),
                             ('ULEG','PELVIS'),('LLEG','ULEG'),('FOOT','LLEG')]:
            parents[child+'_'+side]=parent if parent in ('TORSO','PELVIS') else parent+'_'+side
    loc, rot = {}, {}
    by_id={i:name for name,i in BONE.items() if name!='COUNT'}
    for i,name in sorted(by_id.items()):
        x,y,z,w=frame[3+i*4:7+i*4]
        rot[name]=Quaternion((w,x,y,z))
        parent=parents[name]
        if name=='PELVIS':
            loc[name]=pivots[name]+Vector(frame[:3])
        else:
            loc[name]=loc[parent]+rot[parent]@(pivots[name]-pivots[parent])

    def transform(p, skin):
        result=Vector()
        for index, weight in zip(skin[:4],skin[4:]):
            if weight:
                bone=by_id[index]
                result+=(loc[bone]+rot[bone]@(p-pivots[bone]))*(weight/255)
        return result
    return transform


def motion_strip(path='work/anim.kan'):
    from motion import BY_ID, load
    REVIEW.mkdir(exist_ok=True)
    names={'character/kade','character/kade/head','character/kade/hair'}
    assets=load_stage('rocketbox-kit',names)
    clips=load(Path(path).read_bytes())
    available={BY_ID[c[0]] for c in clips}
    wanted=('IDLE','WALK','RUN','SPRINT','START','STOP','TURN_LEFT','TURN_RIGHT',
            'TALK','LISTEN','PHONE','SIT','SIT_TALK')
    shots=[kind for kind in wanted if kind in available]
    width,height=282,205
    sheet=Image.new('RGB',(width*3,(height+22)*len(shots)),(34,34,34))
    draw=ImageDraw.Draw(sheet)
    for i,kind in enumerate(shots):
        _,_,_,_,frames=next(c for c in clips if BY_ID[c[0]]==kind)
        seated=kind in ('SIT','SIT_TALK')
        for j,phase in enumerate((.15,.48,.82)):
            clear()
            pose=captured_pose(frames[int(phase*len(frames))])
            for asset in assets.values():
                reconstruct(*asset,pose=pose)
            scene,camera=comparison_setup()
            if seated:
                pad=bpy.data.materials.new('46 cm seat')
                pad.diffuse_color=(.23,.24,.28,1)
                box((0,.23,.12),(.68,.46,.53),pad,0)
            target=(0,.73 if seated else .91,0)
            camera.location=blender((1.30 if seated else .84,1.34,-2.74))
            camera.data.angle_y=math.radians(37)
            aim(camera,target)
            scene.cycles.samples=8
            scene.render.resolution_x,scene.render.resolution_y=width,height
            file=REVIEW/f'motion-{kind.lower()}-{j}.png'
            scene.render.filepath=str(file)
            bpy.ops.render.render(write_still=True)
            with Image.open(file) as img:
                sheet.paste(img,(j*width,i*(height+22)))
        draw.text((8,i*(height+22)+height+4),kind,fill=(240,236,226))
    sheet.save(REVIEW/'kade-assets-motion.png')


def lineup(focus=None):
    from convert import BONE
    from rest import NECK,WRIST,BX
    REVIEW.mkdir(exist_ok=True)
    manifest=json.loads(Path('out/index.json').read_text())
    assets=load_stage('rocketbox-kit')|load_stage('people-accessories')
    by_id={value[0]['id']:value for value in assets.values()}
    visible=[row for row in manifest['looks'] if focus is None or row['look']==int(focus)]
    columns=8 if focus is None else 1
    width,height=(228,338) if focus is None else (780,530)
    sheet=Image.new('RGB',(columns*width,math.ceil(len(visible)/columns)*(height+26)),(22,19,18))
    draw=ImageDraw.Draw(sheet)
    for i,recipe in enumerate(visible):
        clear()
        for p in recipe['parts']:
            asset=by_id[p['mesh']]
            view=reconstruct(*asset,tint=p['tint'])
            if asset[0].get('slot')=='accessory':
                if asset[0]['bone']==BONE['HEAD']:
                    view.location=blender((0,NECK+.144375,0))
                elif asset[0]['bone']==BONE['HAND_L']:
                    view.location=blender((-BX,WRIST-.06125,0))
        label=recipe['name']
        path=f'look-{recipe["look"]:02d}.png'
        if focus is None:
            street((0,.915,0),(.85,1.24,-3.25),35,path,night=False,width=width,height=height,samples=5)
        else:
            street((0,1.47,0),(.46,1.49,-1.44),53,path,night=False,width=width,height=height,samples=14)
        x,y=i%columns*width,i//columns*(height+26)
        sheet.paste(Image.open(REVIEW/path),(x,y))
        draw.text((x+8,y+height+6),f'{recipe["look"]:02d}  '+label.replace('•','/'),fill=(237,224,207))
    file='kade-assets-characters.png' if focus is None else f'kade-look-{focus}.png'
    sheet.save(REVIEW/file)


def yard_review():
    REVIEW.mkdir(exist_ok=True)
    kit=load_stage('polyhaven-block')
    names=['prop/sofa-02/main','prop/plastic-monobloc-chair-01/main','street/modular-electricity-poles/main',
           'plant/tree-small-02/main','vehicle/covered-car/main','prop/trashbag/main']
    sheet=Image.new('RGB',(1080,554),(19,18,17))
    draw=ImageDraw.Draw(sheet)
    for i,name in enumerate(names):
        clear()
        asset=kit[name]
        reconstruct(*asset)
        width, high, depth=[y-x for x,y in zip(asset[0]['min'],asset[0]['max'])]
        extent=max(width,high,depth)
        y=max(high*.49,.06)
        file='yard-'+name.replace('/','-')+'.png'
        street((0,y,0),(.75*extent,y+.19*extent,-1.73*extent),38,file,night=False,width=360,height=250,samples=8)
        x,j=i%3*360,i//3*277
        sheet.paste(Image.open(REVIEW/file),(x,j))
        draw.text((x+8,j+254),name,fill=(235,232,219))
    sheet.save(REVIEW/'kade-assets-yard.png')



def parity_materials(obj,directory,prefix):
    from rocketbox import ROUGHNESS
    from convert import registered
    for material in obj.data.materials:
        label=material.name.rsplit('_',1)[-1]
        material.use_nodes=True
        nodes,links=material.node_tree.nodes,material.node_tree.links
        nodes.clear()
        output=nodes.new('ShaderNodeOutputMaterial')
        bsdf=nodes.new('ShaderNodeBsdfPrincipled')
        links.new(bsdf.outputs['BSDF'],output.inputs['Surface'])
        bsdf.inputs['Roughness'].default_value=ROUGHNESS[label]/255
        bsdf.inputs['Specular IOR Level'].default_value=0
        colour=nodes.new('ShaderNodeTexImage')
        path=directory/f'{prefix}_{label}_color.tga'
        registered(str(path))
        colour.image=bpy.data.images.load(str(path.resolve()),check_existing=True)
        colour.image.alpha_mode='CHANNEL_PACKED'
        links.new(colour.outputs['Color'],bsdf.inputs['Base Color'])
        if label=='opacity':
            links.new(colour.outputs['Alpha'],bsdf.inputs['Alpha'])
        else:
            image=nodes.new('ShaderNodeTexImage')
            path=directory/f'{prefix}_{label}_normal.tga'
            registered(str(path))
            image.image=bpy.data.images.load(str(path.resolve()),check_existing=True)
            image.image.colorspace_settings.name='Non-Color'
            normal=nodes.new('ShaderNodeNormalMap')
            links.new(image.outputs['Color'],normal.inputs['Color'])
            links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])


def comparison_setup():
    scene=bpy.context.scene
    floor=bpy.data.materials.new('Plain mid-grey floor')
    floor.use_nodes=True
    shader=floor.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(.24,.24,.24,1)
    shader.inputs['Roughness'].default_value=.88
    box((0,-.053,0),(60,.1,60),floor,0)
    scene.world=bpy.data.worlds.new('Neutral ambient')
    scene.world.use_nodes=True
    sky=scene.world.node_tree.nodes['Background']
    sky.inputs['Color'].default_value=(.27,.27,.27,1)
    sky.inputs['Strength'].default_value=.52
    lamp('Soft key',(-1.4,2.45,-2.1),(0,1.25,0),205,(1,.98,.96),2.1)
    lamp('Fill',(1.45,1.62,-1.65),(0,1.25,0),112,(.96,.98,1),2.4)
    camera=bpy.data.cameras.new('Shared comparison camera')
    camera.sensor_fit='VERTICAL'
    camera.sensor_height=24
    obj=bpy.data.objects.new('Shared comparison camera',camera)
    bpy.context.collection.objects.link(obj)
    scene.camera=obj
    scene.render.engine='CYCLES'
    scene.cycles.samples=20
    scene.cycles.transparent_max_bounces=24
    scene.cycles.use_denoising=True
    scene.render.threads_mode='FIXED'
    scene.render.threads=1
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    scene.view_settings.exposure=.55
    return scene,obj


def comparison(shots,descriptor):
    from people_kit import source_actor
    source_name,prefix,short=descriptor
    source,directory=source_actor(source_name)
    for obj in bpy.context.scene.objects:
        obj.hide_render=obj!=source
    parity_materials(source,directory,prefix)
    name=f'character/{short}'
    assets=load_stage('rocketbox-kit',{name,name+'/head',name+'/hair'},parity=True)
    packed=[reconstruct(*entry) for entry in assets.values()]
    scene,camera=comparison_setup()
    result=[]
    for view,target,location,fov,width,height in shots:
        camera.location=blender(location)
        camera.data.angle_y=math.radians(fov)
        aim(camera,target)
        scene.render.resolution_x,scene.render.resolution_y=width,height
        renders=[]
        for is_source in (True,False):
            source.hide_render=not is_source
            for obj in packed:
                obj.hide_render=is_source
            side='source' if is_source else 'packed'
            file=REVIEW/f'parity-{short}-{view}-{side}.png'
            scene.render.filepath=str(file)
            bpy.ops.render.render(write_still=True)
            with Image.open(file) as img:
                renders.append(img.convert('RGB'))
        result.append(renders)
    return result


def matched_faces(focus='all'):
    from rocketbox import AVATARS,CROWD
    REVIEW.mkdir(exist_ok=True)
    label_colour=(237,237,237)
    if focus in ('kade','mira','all'):
        for descriptor in AVATARS:
            short=descriptor[2]
            if focus not in (short,'all'):
                continue
            width,height=620,510
            shots=[
                ('face',(0,1.625,0),(0,1.625,-1.50),24,width,height),
                ('torso',(0,1.10,0),(0,1.10,-1.50),40,width,height),
            ]
            sheet=Image.new('RGB',(width*2,(height+35)*len(shots)),(34,34,34))
            draw=ImageDraw.Draw(sheet)
            for row,images in enumerate(comparison(shots,descriptor)):
                for col,img in enumerate(images):
                    y=row*(height+35)
                    sheet.paste(img,(col*width,y))
                    label='Rocketbox FBX, shared rest pose' if col==0 else 'KPK LOD0, same pose'
                    draw.text((col*width+10,y+height+9),label,fill=label_colour)
            sheet.save(REVIEW/f'kade-match-{short}.png')
    if focus in ('lineup','all'):
        width,height=266,300
        shots=[('head',(0,1.591,0),(0,1.591,-1.5),25,width,height)]
        columns=3
        descriptors=AVATARS+CROWD
        sheet=Image.new('RGB',(columns*width*2,math.ceil(len(descriptors)/columns)*(height+29)),(34,34,34))
        draw=ImageDraw.Draw(sheet)
        for i,descriptor in enumerate(descriptors):
            source,packed=comparison(shots,descriptor)[0]
            x,y=(i%columns)*width*2,(i//columns)*(height+29)
            sheet.paste(source,(x,y))
            sheet.paste(packed,(x+width,y))
            draw.text((x+8,y+height+7),descriptor[2].title()+' / Rocketbox FBX',fill=label_colour)
            draw.text((x+width+8,y+height+7),descriptor[2].title()+' / KPK LOD0',fill=label_colour)
        sheet.save(REVIEW/'kade-match-lineup.png')
