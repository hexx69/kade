"""Second Shift frontage and licensed diner furnishings."""
import math

import bmesh
import bpy
from PIL import Image, ImageDraw, ImageEnhance
from convert import CONTRACT, blender, convert, game
from facades import tagged
from glb_atlas import islands, source
from kit import gltf, surface_materials
from pack import Pack, publish
from shapes import box, clear, mesh, tube

FIRST=CONTRACT['MESH_ASSET_BASE']+640
SID,OPAQUE,GLASS,GLOW=243,243,244,245
FINISHES={
    'steel':((135,138,134),104,241), 'seal':((37,35,31),191,0),
    'enamel':((52,76,70),151,51), 'cream':((183,165,127),161,0),
    'canvas':((100,37,35),201,0), 'glass':((160,184,177),54,0),
    'neon':((245,95,65),124,0), 'ivory':((210,184,145),165,0),
}


def face_uv(obj, x, y):
    active=obj.data.uv_layers.active or obj.data.uv_layers.new()
    for polygon in obj.data.polygons:
        axis=max(range(3),key=lambda i:abs(polygon.normal[i]))
        a,b=[i for i in range(3) if i!=axis]
        for loop in polygon.loop_indices:
            point=obj.data.vertices[obj.data.loops[loop].vertex_index].co
            active.data[loop].uv=((x+3+(point[a]*.31+.5)%1*40)/1024,
                                  (y+3+(point[b]*.31+.5)%1*40)/1024)
    return obj


class Front:
    def __init__(self,a,b):
        self.finish={}
        for i,(name,(rgb,rough,metal)) in enumerate(FINISHES.items()):
            x,y=520+(i%4)*58,520+(i//4)*58
            ImageDraw.Draw(a).rectangle((x,y,x+47,y+47),fill=(*rgb,255))
            ImageDraw.Draw(b).rectangle((x,y,x+47,y+47),fill=(128,128,rough,metal))
            mid={'glass':GLASS,'neon':GLOW}.get(name,OPAQUE)
            self.finish[name]=(tagged(name,mid),x,y)

    def panel(self, at, size, name, bevel=.004):
        mat,x,y=self.finish[name]
        return face_uv(box(at,size,mat,bevel),x,y)

    def rod(self,p,q,r,name):
        mat,x,y=self.finish[name]
        return face_uv(tube(p,q,r,mat,sides=10),x,y)

    def pane(self,x,y,z,w,h):
        return self.panel((x,y,z),(w,h,.022),'glass',.001)

    def window(self):
        wz=0
        result=[self.panel((0,.10,wz),(2.7,.20,.14),'enamel',.012),
                self.panel((0,1.88,wz),(2.7,.075,.13),'steel',.008),
                self.panel((0,1.61,wz),(2.7,.056,.106),'steel'),
                self.panel((0,.22,wz-.016),(2.7,.062,.16),'steel',.010)]
        for x in (-1.32,0,1.32):
            result += [self.panel((x,1.03,wz),(0.064,1.70,.125),'steel',.006)]
        for x in (-.66,.66):
            result += [self.pane(x,.917,wz-.016,1.235,1.34),
                       self.pane(x,1.745,wz,1.255,.22)]
        return result

    def entry(self):
        result=[]
        for x in (-.63,.63):
            result.append(self.panel((x,1.175,0),(.084,2.35,.17),'steel',.009))
        result.extend([self.panel((0,.031,0),(1.31,.062,.22),'steel',.009),
                       self.panel((0,2.33,0),(1.31,.094,.16),'steel',.008),
                       self.panel((0,1.99,.005),(1.12,.062,.067),'steel'),
                       self.pane(0,2.16,0,1.13,.235),
                       self.panel((0,.26,-.016),(1.14,.42,.065),'enamel',.012),
                       self.pane(0,1.218,-.016,1.08,1.48),
                       self.rod((.43,.95,-.10),(.43,1.31,-.10),.019,'steel'),
                       self.rod((.43,.98,-.10),(.43,.98,-.036),.014,'steel'),
                       self.rod((.43,1.28,-.10),(.43,1.28,-.036),.014,'steel')])
        for x in (-.55,.55):
            result.append(self.panel((x,1.23,-.016),(.055,1.54,.071),'steel'))
        return result

    def awning(self):
        result=[]
        for i in range(8):
            left=-1.8+i*.45
            name='cream' if i%2 else 'canvas'
            mat,x,y=self.finish[name]
            points=[]
            for lateral in (left,left+.45):
                points.extend([(lateral,0,0),(lateral,-.079,-.22),(lateral,-.185,-.63),
                               (lateral,-.245,-1.12),(lateral,-.40,-1.16)])
            faces=[(j,j+5,j+6,j+1) for j in range(4)]
            obj=face_uv(mesh(points,faces,mat,False),x,y)
            sway=obj.vertex_groups.new(name='KADE_SWAY')
            for v in obj.data.vertices:
                sway.add([v.index],min(.85,abs(v.co.y)**2*.61),'REPLACE')
            result.append(obj)
        for x in (-1.78,1.78):
            result.append(self.rod((x,-.46,.015),(x,-.24,-1.11),.016,'steel'))
        result.append(self.rod((-1.8,-.246,-1.12),(1.8,-.246,-1.12),.015,'steel'))
        return result

    def sign(self):
        result=[self.panel((0,.43,0),(5.65,.86,.13),'enamel',.10),
                self.panel((0,.06,-.073),(5.41,.026,.035),'steel',.009)]
        paths={
            'S':(((.65,1),(.09,1),(0,.87),(0,.64),(.10,.51),(.55,.51),(.65,.39),(.65,.14),(.55,0),(0,0)),),
            'E':(((.65,1),(0,1),(0,0),(.65,0)),((0,.52),(.53,.52))),
            'C':(((.65,.93),(.55,1),(.12,1),(0,.84),(0,.16),(.12,0),(.55,0),(.65,.07)),),
            'O':(((.11,0),(0,.16),(0,.84),(.11,1),(.54,1),(.65,.84),(.65,.16),(.54,0),(.11,0)),),
            'N':(((0,0),(0,1),(.65,0),(.65,1)),),
            'D':(((0,0),(0,1),(.43,1),(.65,.82),(.65,.19),(.43,0),(0,0)),),
            'H':(((0,0),(0,1)),((.65,0),(.65,1)),((0,.51),(.65,.51))),
            'I':(((.12,0),(.53,0)),((.325,0),(.325,1)),((.12,1),(.53,1))),
            'F':(((0,0),(0,1),(.65,1)),((0,.52),(.52,.52))),
            'T':(((0,1),(.65,1)),((.325,0),(.325,1))),
        }
        for i,char in enumerate('SECOND SHIFT'):
            if char not in paths:
                continue
            for path in paths[char]:
                points=[(2.51-(i*.88+x)*.49,.20+y*.49) for x,y in path]
                for radius,depth,finish in ((.025,-.075,'ivory'),(.014,-.111,'neon')):
                    data=bpy.data.curves.new(f'{char} tube','CURVE')
                    data.dimensions='3D'
                    data.bevel_depth=radius
                    data.bevel_resolution=1
                    data.use_fill_caps=True
                    contour=data.splines.new('POLY')
                    contour.points.add(len(points)-1)
                    for point,(x,y) in zip(contour.points,points):
                        point.co=(*blender((x,y,depth)),1)
                    obj=bpy.data.objects.new(char,data)
                    bpy.context.collection.objects.link(obj)
                    bpy.context.view_layer.objects.active=obj
                    bpy.ops.object.select_all(action='DESELECT')
                    obj.select_set(True)
                    bpy.ops.object.convert(target='MESH')
                    mat,x,y=self.finish[finish]
                    obj.data.materials.append(mat)
                    result.append(face_uv(obj,x,y))
        result.append(self.rod((-2.54,.13,-.095),(2.54,.13,-.095),.012,'neon'))
        return result


def selected(obj, faces):
    copy=obj.copy()
    copy.data=obj.data.copy()
    bpy.context.collection.objects.link(copy)
    bm=bmesh.new()
    bm.from_mesh(copy.data)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index not in faces],context='FACES')
    bm.to_mesh(copy.data)
    bm.free()
    return copy


def build(directory):
    pack=Pack()
    a=Image.new('RGBA',(1024,1024),(90,75,58,255))
    b=Image.new('RGBA',(1024,1024),(128,128,176,0))
    pack.material(OPAQUE,SID)
    pack.material(GLASS,SID,kind='glass')
    pack.material(GLOW,SID,emissive=3.4)
    counter,_=source('diner-counter',(a,b,(3,3,502,502)),
                         {'diner-counter_body_pbr':OPAQUE,'diner-counter_glass_x':GLASS})
    stools=set()
    cabinet=set()
    for group in islands(counter):
        points=[game(counter.matrix_world@counter.data.vertices[i].co)
                for j in group for i in counter.data.polygons[j].vertices]
        if min(p[2] for p in points)>.20:
            if max(abs(p[0]) for p in points)<.25:
                stools.update(group)
        elif min(p[1] for p in points)<1.07:
            cabinet.update(group)
    convert(pack,'prop/diner-counter/main',FIRST,[[selected(counter,cabinet)]],ratios=(1,.35,.10))
    stool=selected(counter,stools)
    convert(pack,'prop/diner-stool/main',FIRST+1,[[stool]],ratios=(1,.35,.10))
    booth=source('diner-booth',(a,b,(515,3,502,502)),
                 {'diner-booth_body_pbr':OPAQUE,'diner-booth_lamp_glow_x':GLOW})
    for obj in booth:
        if 'glow' in obj.name:
            face_uv(obj,694,578)
    convert(pack,'prop/diner-booth/main',FIRST+2,[booth],ratios=(1,.25,.055))
    # Pull saturation down evenly in the licensed retro furniture atlas.
    for x in (3,515):
        region=(x,3,x+502,505)
        patch=a.crop(region)
        a.paste(ImageEnhance.Color(patch).enhance(.60),(x,3))
    folder,doc,parts=gltf('hanging_industrial_lamp')
    objects=list(parts.values())
    surface_materials(folder,doc,objects,pack,250,'hanging_industrial_lamp',
                      (SID,a,b,(3,515,502,502)))
    convert(pack,'prop/diner-pendant/main',FIRST+3,[objects],ratios=(1,.35,.10))
    clear()
    front=Front(a,b)
    for i,(name,objects,origin) in enumerate([
        ('window-bay',front.window(),(0,0,0)),('corner-entry',front.entry(),(0,0,0)),
        ('awning',front.awning(),(0,0,0)),('second-shift-sign',front.sign(),(0,0,0)),
    ]):
        convert(pack,'facade/second-shift/'+name,FIRST+4+i,[objects],origin=origin,ratios=(1,.40,.12))
    pack.surface(SID,'Second Shift diner furniture and storefront',1,a,b)
    publish([pack],directory,'round2-diner',CONTRACT)
