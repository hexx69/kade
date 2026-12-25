"""Load and shape the CC0 MakeHuman components in Blender's source coordinates."""
import os
from pathlib import Path

import bpy
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

INPUT = Path(os.environ["KADE_INPUT"])
TARGETS = Path(__import__("bl_ext.user_default.mpfb", fromlist=["__file__"]).__file__).parent / "data/targets"
COMPONENTS = {
    "workwear": "clothes/male_casualsuit05/male_casualsuit05",
    "boots": "clothes/shoes03/shoes03",
    "eyes": "eyes/high-poly/high-poly",
    "teeth": "teeth/teeth_base/teeth_base",
}
SCULPT = {
    "head/head-rectangular": .34,
    "head/head-fat-decr": .23,
    "head/head-angle-in": .12,
    "chin/chin-width-incr": .27,
    "chin/chin-jaw-drop-incr": .20,
    "chin/chin-prominent-incr": .17,
    "nose/nose-scale-vert-incr": .24,
    "nose/nose-greek-incr": .19,
    "nose/nose-hump-incr": .37,
    "nose/nose-point-down": .16,
    "eyebrows/eyebrows-trans-down": .30,
    "eyebrows/eyebrows-trans-forward": .23,
    "eyes/l-eye-height1-decr": .19,
    "eyes/r-eye-height1-decr": .29,
    "eyes/l-eye-bag-incr": .25,
    "eyes/r-eye-bag-incr": .32,
    "eyes/r-eye-corner2-down": .12,
}


def build_human():
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=1.0, age=.54, muscle=.32, weight=.36, height=.55, proportions=.62,
                 race={"african": .04, "asian": .13, "caucasian": .83})
    body = HumanService.create_human(macro_detail_dict=macro)
    for path, amount in SCULPT.items():
        TargetService.load_target(body, str(TARGETS / f"{path}.target.gz"), weight=amount)
    rig = HumanService.add_builtin_rig(body, "game_engine")
    parts = {}
    for name, path in COMPONENTS.items():
        kind = {"eyes": "Eyes", "teeth": "Teeth"}.get(name, "Clothes")
        parts[name] = HumanService.add_mhclo_asset(
            str(INPUT / f"{path}.mhclo"), body, asset_type=kind,
            material_type="GAMEENGINE", subdiv_levels=0,
        )
    bpy.context.view_layer.update()
    return body, rig, parts


def snapshot(obj):
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True,
                                          depsgraph=graph)
    mesh.transform(obj.matrix_world)
    return mesh
