// @ts-nocheck
// Every piece of the city kit, once. Makers and licences: public/yard/kit/credits.json.
import { define } from "./kit.ts";
const dt = "kit/downtown.glb", sp = "kit/streetpack.glb", wall = { stand: "wall", dress: "facade" }, small = 130;
const D = (n, tags, o) => [n, "Downtown_" + n, { ...wall, sheet: "downtown", tags, ...o }];
define(dt, [D("Mall_1", "big"), D("Residential_2", "big"), D("Residential_3", "big"), D("Residential_4", "big"), D("PublicBuilding_1", "big"), D("Brutal_1", "big"), D("ClassicOffice_1", "tower"), D("ModernOffice_1", "tower"), D("ModernOffice_1_B", "tower"), D("ModernOffice_4", "tower"), D("ModernOffice_5", "tower"), D("ModernOffice_5_B", "tower"), D("ArtDeco_1", "tower"), D("Flatiron_1", "tower")]);
// our own houses, made in Blender (tools/yard/buildings): three levels of detail each, one set of surfaces
for (const [n, tags] of [["orchard-deli", "shop"], ["pike-laundry", "shop"], ["reed-barber", "shop"], ["miller-tenement", "home"], ["mercer-books", "shop"], ["porter-bakery", "shop"], ["alder-brownstone", "home"], ["juniper-brownstone", "home"], ["loom-hardware", "shop"], ["anchor-works", "home"], ["wharf-diner", "corner"], ["switchyard-bar", "shop"]]) define("buildings/" + n + ".glb", [[n, "near", { stand: "wall", front: 0, levels: true, dress: "nyc", tags, steps: true }]]);
define("kit/graffiti.glb", [["ruin_1", "building 1", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }], ["ruin_2", "building 5", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }], ["ruin_3", "building 4", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }]]);
// loose things carry their weight in kilograms; a car sends them flying
define(sp, [["barrier_red", "red_barrier", { scale: .45, body: 22 }], ["barrier_concrete", "concrete_barrier", { scale: .5, body: 900 }], ["barrier_metal", "metal_barrier1", { scale: .47, body: 24 }], ["barrier_bent", "metal_barrier_damaged1", { scale: .47, body: 24 }], ["cone", "Cone", { scale: .45, body: 4, round: true }], ["barrel", "Barrel", { scale: .5, body: 9, round: true }], ["bin", "Bin", { scale: .5, body: 40, max: 1400 }], ["hydrant", "Hydrant", { scale: .36, body: "pole", max: 2200, reach: small }], ["bag_1", "trashbag", { scale: .52, body: 7, round: true }], ["bag_2", "trashbag2", { scale: .5, body: 8, round: true }], ["carton", "Cardboard_Box", { scale: .5, body: 2 }], ["sign_warning", "warning", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_giveway", "give_way", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_stop", "stop", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_nowaiting", "no_waiting", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["cup", "cup1", { scale: .5, body: "none" }]]);
define("kit/dumpsters.glb", [["dumpster_1", "Dumpster_01", { scale: .9, body: 260 }], ["dumpster_2", "Dumpstar_02", { scale: .9, body: 260 }]]);
define("kit/urbanfence.glb", [["fence_metal", "PanelStyle_A", { body: "box" }], ["fence_boards", "PanelStyle_B", { body: "box" }], ["fence_post", "Post_concrete", { body: "none" }]]);
define("kit/woodfence.glb", [["fence_wood", "Fence_17_DE", {}], ["fence_wood_broken", "Fence_17_Broken_Large", {}]]);
define("kit/streetlight.glb", [["streetlight", null, { stand: "foot", body: "pole", max: 1800, glow: "off" }]]);
define("kit/busstop.glb", [["busstop", null, { scale: .0142, body: "box", hollow: true }]]);
const T = (n, node, scale) => [n, "Tree_" + node, { scale, stand: "foot", body: "pole", dress: "tree", lod: .3 }];
define("kit/trees.glb", [T("tree_a", "EZTree0Large", .098), T("tree_b", "EZTree0Medium010", .125), T("tree_c", "EZTree1Large001", .115), T("tree_d", "EZTree1Large009", .092), T("tree_e", "EZTree0Medium011", .15), ["bush", "Tree_EZTree1Bush006", { scale: .055, stand: "foot", body: "none", dress: "tree", low: true, lod: .3 }]]);
define("models/water_manhole_cover/water_manhole_cover.gltf", [["manhole", null, { body: "none", max: 600, reach: 60 }]]);
define("models/utility_box_02/utility_box_02.gltf", [["utility", null, { body: "box", max: 900, reach: small }]]);
define("models/trashbag/trashbag.gltf", [["bag_real", null, { body: 7, round: true, max: 700 }]]);
