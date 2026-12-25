"""CPU contact frames, with reference-matched orthographic cameras."""
import sys
from pathlib import Path
import bpy
from mathutils import Vector

scene = bpy.context.scene
work = Path.cwd() / sys.argv[-1]
work.mkdir(exist_ok=True)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 3
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("Sky")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (.72,.65,.57,1)
world.node_tree.nodes["Background"].inputs[1].default_value = .35
scene.world = world


def point(ob,xyz):
    ob.rotation_euler = (Vector(xyz)-ob.location).to_track_quat("-Z","Y").to_euler()


bpy.ops.object.light_add(type="AREA",location=(.7,-2,2.5))
light = bpy.context.object
light.data.energy = 160
light.data.shape = "DISK"
light.data.size = .65
point(light,(0,0,.45))

bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = "ORTHO"
scene.camera = camera
rig = bpy.data.objects["Hound rig"]


def shot(view,name,phase,width,height,scale):
    scene.render.resolution_x,scene.render.resolution_y = width,height
    camera.data.ortho_scale = scale
    center = Vector((0,0,.46))
    camera.location = center+Vector(view)
    point(camera,center)
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    frame = 1+phase*(action.frame_range.y-1)
    scene.frame_set(int(frame),subframe=frame-int(frame))
    scene.render.filepath = str(work/f"{name.lower().replace(' ','-')}-{phase:.3f}.png")
    bpy.ops.render.render(write_still=True)


shot((0,-3,0),"Stand",0,720,630,1.30)
(work/"stand-0.000.png").rename(work/"side.png")
for view,direction in (("front",(3,0,0)),("back",(-3,0,0))):
    shot(direction,"Stand",0,720,630,1.30)
    (work/"stand-0.000.png").rename(work/f"{view}.png")
for name in ("Walk","Trot","Gallop"):
    for i in range(8):
        shot((0,-3,0),name,i/8,360,216,1.88)
for name,phase in (("Sit",.45),("Sniff",.22),("Look up",.22)):
    shot((.9,-3,.19),name,phase,400,300,1.40)
