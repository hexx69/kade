"""Measure planted paw drift on baked Blender actions after adding root travel."""
import bpy
from mathutils import Vector

rig = bpy.data.objects["Hound rig"]
scene = bpy.context.scene
contacts = {
    "Walk": (1.2,199/240,.62,(.25,.75,0,.50)),
    "Trot": (3,125/240,.43,(0,.50,.50,0)),
    "Gallop": (11,109/240,13/109,(71/109,59/109,1/109,14/109)),
}
for name, (speed, duration, stance, starts) in contacts.items():
    rig.animation_data.action = bpy.data.actions[name]
    worst = 0
    for bone_name, start in zip(("Digits.L","Digits.R","Toes.L","Toes.R"),starts):
        poses = []
        for i in range(1,40):
            phase = start+stance*i/40
            f = 1+(phase%1)*duration*scene.render.fps
            scene.frame_set(int(f),subframe=f-int(f))
            bone = rig.pose.bones[bone_name]
            poses.append(bone.tail.copy()+Vector((phase*duration*speed,0,0)))
        worst = max(worst,max((p-poses[0]).length for p in poses))
    print(f"{name} baked paw drift {1000*worst:.2f} mm", flush=True)
    if worst>.01:
        raise RuntimeError(f"{name} exceeds its 10 mm paw drift limit")
