"""Import the Rocketbox German Shepherd as a static standing prop."""
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from PIL import Image,ImageChops,ImageOps
from convert import BASE, CONTRACT, convert, game, registered
from pack import Pack, publish, require

FOLDER=Path('sources/rocketbox/Dog_GermanShepard_01')
ASSET='Dog_GermanShepard_01'
SOURCE=f'Assets/Animals/{ASSET}/'
PIN='0943055db6ec570bcef9f2c8b41c9e5467c808f9'
FILES=('shepherd_dog_color.tga','shepherd_dog_bump.tga','shepherd_dog_specular.tga')


def stage():
    from planned import fetch
    for f in FILES:
        source=SOURCE+'Textures/'+f
        path=FOLDER/'Textures'/f
        fetch(f'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{PIN}/{source}',path,size=12582956)
        print(f'| {path} | https://github.com/microsoft/Microsoft-Rocketbox/blob/{PIN}/{source} | Microsoft | MIT | 2026-12-22 |')


def image(file, mode):
    path=FOLDER/'Textures'/file
    registered(str(path))
    with Image.open(path) as photo:
        return photo.convert(mode).resize((1024,1024),Image.Resampling.LANCZOS)


def build(out):
    path=FOLDER/'Export'/(ASSET+'.fbx')
    registered(str(path))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path.resolve()),use_image_search=False,use_anim=False)
    obj=max((o for o in bpy.context.scene.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    names=[b.name for b in rig.data.bones]
    print('German Shepherd source rig:', ', '.join(names))
    head=next((b for b in rig.data.bones if 'head' in b.name.lower()),None)
    require(head is not None,'dog head orientation could not be inferred')
    forward=game(rig.matrix_world@head.head_local)[2]
    if forward>0:
        obj.matrix_world=Matrix.Diagonal((-1,-1,1,1))@obj.matrix_world
    # The source is a bind-pose standing dog. Remove the incompatible armature
    # modifier and retain the authored geometry in metres.
    for mod in list(obj.modifiers):
        if mod.type=='ARMATURE':
            obj.modifiers.remove(mod)
    bpy.context.view_layer.update()
    a=image(FILES[0],'RGB')
    height=image(FILES[1],'L')
    spec=image(FILES[2],'L')
    nx=ImageChops.subtract(ImageChops.offset(height,1,0),ImageChops.offset(height,-1,0),scale=1.95,offset=128)
    ny=ImageChops.subtract(ImageChops.offset(height,0,1),ImageChops.offset(height,0,-1),scale=1.95,offset=128)
    b=Image.merge('RGBA',(nx,ny,ImageOps.invert(spec).point(lambda x:round(99+.6*x)),Image.new('L',a.size,0)))
    active=obj.data.uv_layers.active.data
    for uv in active:
        uv.uv.y=1-uv.uv.y
    pack=Pack()
    mid=BASE+175
    pack.surface(mid,'Rocketbox German Shepherd fur',1,a.convert('RGBA'),b)
    pack.material(mid,mid)
    for m in obj.data.materials:
        m['kpk_id']=mid
    convert(pack,'animal/dog-german-shepard/main',CONTRACT['MESH_ASSET_BASE']+342,[[obj]])
    publish([pack],out,'rocketbox-dog',CONTRACT)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    if args==['stage']:
        stage()
    else:
        build(Path('out'))
