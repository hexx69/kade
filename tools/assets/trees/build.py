"""Generate street-tree meshes in Blender, then package GLBs with shared maps."""
import json
import math
from pathlib import Path
import random
import struct
import sys

import bpy
from mathutils import Vector

TAU = math.tau
UP = Vector((0, 0, 1))
OUT = Path(sys.argv[sys.argv.index("--")+1]).resolve()
ROUND = int(sys.argv[sys.argv.index("--")+2])
# ID, species, site, stems' maximum height, diameter, reach, form, leaf tile
TREES = [
    ("plane-young", "Platanus × acerifolia", "street", 7.8, .19, 2.65, "vase", 0),
    ("plane-mature", "Platanus × acerifolia", "street", 12.5, .44, 4.95, "spreading", 0),
    ("honey-locust", "Gleditsia triacanthos var. inermis", "street", 10.1, .29, 4.7, "layered", 1),
    ("pin-oak", "Quercus palustris", "street", 11.9, .38, 4.1, "pyramidal", 2),
    ("callery-pear", "Pyrus calleryana", "street", 7.1, .21, 2.45, "upright", 3),
    ("silver-linden", "Tilia tomentosa", "park", 10.9, .34, 4.25, "dome", 4),
    ("pin-oak-park", "Quercus palustris", "park", 12.6, .45, 5.1, "asymmetric", 2),
    ("inkberry", "Ilex glabra", "park", 1.05, .045, .85, "shrub", 5),
]


def load_image(name, linear=False):
    im = bpy.data.images.load(str(OUT/name), check_existing=True)
    if linear:
        im.colorspace_settings.name = 'Non-Color'
    return im


def materials():
    bark = bpy.data.materials.new("tree_bark")
    leaf = bpy.data.materials.new("tree_leaf")
    for mat in (bark,leaf):
        mat.use_nodes = True
        mat.use_backface_culling = mat == bark
        mat.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value = .25
    def image(mat, file, linear=False):
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = load_image(file, linear)
        return node
    nodes, links = bark.node_tree.nodes, bark.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    links.new(image(bark,"tree-bark.jpg").outputs["Color"],bsdf.inputs["Base Color"])
    normal = nodes.new('ShaderNodeNormalMap')
    normal.inputs["Strength"].default_value = .42
    links.new(image(bark,"tree-bark-normal.png",True).outputs["Color"],normal.inputs["Color"])
    links.new(normal.outputs["Normal"],bsdf.inputs["Normal"])
    separate = nodes.new('ShaderNodeSeparateColor')
    links.new(image(bark,"tree-bark-roughness.png",True).outputs["Color"],separate.inputs[0])
    links.new(separate.outputs["Green"],bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0
    nodes, links = leaf.node_tree.nodes, leaf.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    tex = image(leaf,"tree-leaf.png")
    links.new(tex.outputs["Color"],bsdf.inputs["Base Color"])
    ramp = nodes.new('ShaderNodeMath')
    ramp.operation = 'GREATER_THAN'
    ramp.inputs[1].default_value = .43
    links.new(tex.outputs["Alpha"],ramp.inputs[0])
    links.new(ramp.outputs[0],bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = .78
    return bark,leaf


class Mesh:
    def __init__(self):
        self.vertices, self.faces, self.uv, self.colors, self.normals = [], [], [], [], []

    def tube(self, path, sizes, sides, plane, flare=False, scar=False):
        start = len(self.vertices)
        ring = path[-1]-path[0]
        u = UP.cross(ring).normalized() if abs(ring.normalized().z) < .96 else Vector((1,0,0))
        band = .025 if plane else .525
        length = 0
        for j,(p,r) in enumerate(zip(path,sizes)):
            axis = (path[min(j+1,len(path)-1)]-path[max(j-1,0)]).normalized()
            v = axis.cross(u).normalized()
            if j:
                length += (p-path[j-1]).length
            for side in range(sides+1):
                angle = TAU*side/sides
                lobes = 1 + (.23 if flare and j<2 else .043)*math.cos(5*angle+.4)
                self.vertices.append(p+r*lobes*(u*math.cos(angle)+v*math.sin(angle)))
                # Sample one bark band and tile along the length of the stem.
                self.uv.append((band + side/sides*.45, length*.59))
                tint = (.63,.53,.39,1) if scar and j == len(path)-1 else (1,1,1,1)
                self.colors.append(tint)
            if j:
                for side in range(sides):
                    a = start+(j-1)*(sides+1)+side
                    self.faces.append((a,a+1,a+sides+2,a+sides+1))
        if scar:
            self.faces.append(tuple(start+(len(path)-1)*(sides+1)+i for i in range(sides)))

    def card(self, p, normal, u, v, w, h, tile, tint, height_weight, floor=None):
        i = len(self.vertices)
        if floor is not None and p.z - abs(v.z*h) < floor:
            p = p.copy()
            p.z = floor + abs(v.z*h)
        corners = [p-u*w-v*h, p+u*w-v*h, p+u*w+v*h, p-u*w+v*h]
        self.vertices.extend(corners)
        self.faces.append((i,i+1,i+2,i+3))
        col,row = tile
        self.uv.extend(((col+x)/6, (2-row+y)/3) for x,y in [(.01,.01),(.99,.01),(.99,.99),(.01,.99)])
        self.colors.extend((*tint, height_weight*f) for f in (.62,.62,1,1))
        self.normals.extend((normal+(q-p)*.22).normalized() for q in corners)

    def object(self, name, material, parent):
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.vertices, [], self.faces)
        uv = data.uv_layers.new()
        rgba = data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for i, value in enumerate(self.colors):
            rgba.data[i].color = value
        for loop in data.loops:
            uv.data[loop.index].uv = self.uv[loop.vertex_index]
        for polygon in data.polygons:
            polygon.use_smooth = True
        if self.normals:
            data.normals_split_custom_set_from_vertices(self.normals)
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        data.materials.append(material)
        return obj


def skeleton(i,h,r,d,form):
    rng = random.Random(910 + i*73)
    shrub = form == "shrub"
    base = .11 if shrub else 2.72
    lean = Vector((rng.uniform(-.35,.35),rng.uniform(-.25,.25),0))
    trunk = [Vector((0,0,-.15)),Vector((0,0,.05)),Vector((0,0,base*.55 if shrub else 1.3)),
             lean*.30 + UP*base, lean + UP*(base+(h-base)*.34), lean*1.6+UP*(h-.36)]
    main = []
    for k in range(7 if shrub else 9):
        t = k/8
        a = k*2.399+rng.uniform(-.34,.34)
        direction = Vector((math.cos(a),math.sin(a),0))
        spread,lift = {
            "vase": (.58+.31*t,.56+.31*t),
            "spreading": (.84+.13*math.sin(t*5),.39+.51*t),
            "layered": (.90-.12*t,.32+.55*t),
            "pyramidal": (.96-.73*t,.17+.69*t),
            "upright": (.53+.30*math.sin(math.pi*t),.54+.36*t),
            "dome": (.74+.16*math.sin(math.pi*t),.40+.50*t),
            "asymmetric": ((.96-.48*t)*(.79+.21*math.cos(a)),.20+.70*t),
            "shrub": (.88+.14*math.sin(t*5),.54+.40*t),
        }[form]
        if ROUND == 1:
            spread *= .91
        else:
            spread *= rng.uniform(.86,1.07)
        anchor_z = base + (h-base)*(.055+.43*t)
        anchor = lean*(anchor_z/h)+UP*anchor_z
        elbow = direction*r*spread*.42 + UP*(anchor_z*.47+(base+(h-base)*lift)*.53) + direction.cross(UP)*r*rng.uniform(-.14,.13) * (ROUND > 1)
        tip = direction*r*spread + UP*(base+(h-base)*lift)
        main.append((anchor,elbow,tip, direction))
    return rng,trunk,main


def tree(i, params, lod, mats):
    name, _, _, h, d, r, form, tile = params
    rng,trunk,main = skeleton(i,h,r,d,form)
    root = bpy.data.objects.new(lod, None)
    bpy.context.collection.objects.link(root)
    woody, leafy = Mesh(), Mesh()
    sides = dict(near=12,mid=7,far=3)[lod]
    plane = tile == 0
    floor = .075 if form == 'shrub' else 2.61
    woody.tube(trunk,[d*.97,d*.76,d*.5,d*.44,d*.28,d*.033],sides,plane,True)
    if lod == 'near':
        for k in range(5):
            a = k*TAU/5+rng.uniform(-.29,.29)
            direction = Vector((math.cos(a),math.sin(a),0))
            woody.tube([UP*(d*.78),direction*d*.79+UP*.022,direction*d*1.58-UP*.083],
                       [d*.29,d*.22,d*.045],6,plane)
        if form != "shrub":
            for k in range(3):
                a = 1.4+k*2.35
                direction = Vector((math.cos(a),math.sin(a),0))
                origin = UP*(2.04+k*.32)
                woody.tube([origin,origin+direction*d*.54+UP*d*.12,
                            origin+direction*d*.65+UP*d*.22],[d*.15,d*.135,d*.104],7,plane,scar=True)
    # Every LOD reuses the same parent sprays. Each distant card replaces a group
    # rather than distributing new foliage through the volume.
    for k,(base,elbow,tip,forward) in enumerate(main):
        if form == 'shrub' and ROUND == 3:
            base = base - UP*.19
        woody.tube([base,elbow,tip],[d*(.27-.12*k/len(main)),d*.112,d*.013],sides,plane)
        side = forward.cross(UP)
        for j in range(6):
            f = (.31 + .12*j) if ROUND == 1 else (-.30 + .235*j)
            twigrng = random.Random(1031+811*i+103*k+11*j)
            twigbase = elbow.lerp(tip,f)
            offset = side*(-1 if j%2 else 1)*r*twigrng.uniform(.10,.28 if ROUND == 1 else .39)
            end = twigbase + offset + forward*r*twigrng.uniform(.02,.19)
            delta = -.08 if form in ('pyramidal','asymmetric') and k<3 else .10
            end.z += (h-trunk[3].z)*(delta + twigrng.uniform(.02,.13))
            if lod != 'far':
                woody.tube([twigbase,twigbase.lerp(end,.43)-UP*.04,end],
                           [d*.048,d*.028,d*.006],5 if lod == 'near' else 3,plane)
            count = dict(near=23,mid=10,far=1)[lod]
            for c in range(count):
                f = twigrng.uniform(.34,1.08) if count>1 else .80
                center = twigbase.lerp(end,f)
                if count>1:
                    center += Vector((twigrng.uniform(-1,1),twigrng.uniform(-1,1),twigrng.uniform(-.75,.75))) * r*(.16 if ROUND == 1 else .22)
                angle = twigrng.uniform(0,TAU)
                u = Vector((math.cos(angle),math.sin(angle),0))
                v = Vector((-u.y*.51,u.x*.51,.86))
                n = (center-UP*(h*.66)).normalized().lerp(UP,.38).normalized()
                area = dict(near=.10,mid=.157,far=.345)[lod] if ROUND == 1 else dict(near=.133,mid=.208,far=.355)[lod]
                if form == "layered":
                    area *= .83
                if ROUND == 1:
                    area *= .86
                elif ROUND == 3:
                    area *= dict(near=.83,mid=.84,far=1.04)[lod]
                    if form == 'layered' and lod != 'far':
                        area *= .9
                w = r*area*twigrng.uniform(.76,1.19) if count>1 else r*area
                shade = twigrng.choices((0,1,2),weights=(63,33,4))[0]
                tint = twigrng.uniform(.82,1.)
                leafy.card(center,n,u,v,w,w*.88,(tile,shade),(tint,tint,tint),
                           min(.94,max(.18,(center.z/h)**1.3)),floor)
                if lod == 'far' and j % 2 == 0:
                    leafy.card(center,n,Vector((-u.y,u.x,0)),UP,w,w*.82,
                               (tile,shade),(tint,tint,tint),.72,floor)
    # Upper leader foliage keeps a visible pointed crown on the oak and pear.
    for j in range(8 if lod == 'far' else 32):
        a = j*2.399
        f = .49+j/(8 if lod=='far' else 32)*.5
        p = trunk[-2].lerp(trunk[-1],f)+Vector((math.cos(a),math.sin(a),0))*r*(1-f)*.57
        u = Vector((math.cos(a),math.sin(a),0))
        w = r*(.13 if lod=='far' else .078)
        leafy.card(p,UP,u,UP,w,w,(tile,j%2),(.93,.93,.93),.91)
    objs = [woody.object(lod+"_bark",mats[0],root), leafy.object(lod+"_leaves",mats[1],root)]
    return objs


def pack(file, target):
    data = json.loads(file.read_text())
    binary = (file.parent/data['buffers'][0].pop('uri')).read_bytes()
    # Keep the exact original sheets, including the shared G-channel roughness.
    for material in data['materials']:
        if material['name'] == 'tree_leaf':
            material.update(alphaMode='MASK',alphaCutoff=.43,doubleSided=True)
        else:
            pbr = material['pbrMetallicRoughness']
            tex = pbr['metallicRoughnessTexture']['index']
            data['images'][data['textures'][tex]['source']]['uri'] = "tree-bark-roughness.png"
    for image in data['images']:
        image['uri'] = Path(image['uri']).name
    doc = json.dumps(data,separators=(',',':'),ensure_ascii=False).encode()
    doc += b' '*(-len(doc)%4)
    binary += b'\0'*(-len(binary)%4)
    target.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(doc)+len(binary))+
                       struct.pack('<I4s',len(doc),b'JSON')+doc+
                       struct.pack('<I4s',len(binary),b'BIN\0')+binary)


def build():
    import tempfile
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = materials()
    manifest = []
    for i,params in enumerate(TREES):
        name,species,site,_,diameter,_,_,_ = params
        for obj in list(bpy.data.objects):
            bpy.data.objects.remove(obj,do_unlink=True)
        levels = {lod:tree(i,params,lod,mats) for lod in ('near','mid','far')}
        if ROUND == 3 and params[6] != 'shrub':
            # Keep the common trunk and pedestrian clearance while limiting crown height.
            ceiling = max(v.co.z for objs in levels.values() for o in objs for v in o.data.vertices)
            scale = min(1., (12.95-2.6)/(ceiling-2.6))
            for objs in levels.values():
                for o in objs:
                    for v in o.data.vertices:
                        if v.co.z > 2.6:
                            v.co.z = 2.6 + (v.co.z-2.6)*scale
                    o.data.update()
        counts = {}
        for lod,objs in levels.items():
            counts[lod] = sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objs)
        for lod,budget in zip(levels,(9000,2500,350)):
            assert counts[lod] <= budget, (name,counts)
        vertices = [v.co for o in levels['near'] for v in o.data.vertices]
        manifest.append(dict(name=name,file=name+'.glb',species=species,site=site,
                             height=round(max(v.z for v in vertices),3),
                             crownRadius=round(max(math.hypot(v.x,v.y) for v in vertices),3),
                             trunkDiameter=diameter,triangles=counts))
        with tempfile.TemporaryDirectory(dir=OUT) as tmp:
            file = Path(tmp)/(name+'.gltf')
            bpy.ops.export_scene.gltf(filepath=str(file),export_format='GLTF_SEPARATE',
                                      export_image_format='AUTO',export_vertex_color='ACTIVE',
                                      export_all_vertex_colors=False,export_extras=False)
            pack(file,OUT/(name+'.glb'))
    (OUT/"index.json").write_text(json.dumps(manifest, indent=2,ensure_ascii=False)+'\n')


if __name__ == "__main__":
    build()
