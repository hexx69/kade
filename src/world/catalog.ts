// @ts-nocheck
// Every piece of the city kit, once. Makers and licences: raw/kit/credits.json.
import { define } from "./kit.ts";
const dt = "kit/downtown.glb", sp = "kit/streetpack.glb", wall = { stand: "wall", dress: "facade" }, small = 130;
const D = (n, tags, o) => [n, "Downtown_" + n, { ...wall, sheet: "downtown", tags, ...o }];
define(dt, [D("Mall_1", "big"), D("Residential_2", "big"), D("Residential_3", "big"), D("Residential_4", "big"), D("PublicBuilding_1", "big"), D("Brutal_1", "big"), D("ClassicOffice_1", "tower"), D("ModernOffice_1", "tower"), D("ModernOffice_1_B", "tower"), D("ModernOffice_4", "tower"), D("ModernOffice_5", "tower"), D("ModernOffice_5_B", "tower"), D("ArtDeco_1", "tower"), D("Flatiron_1", "tower")]);
// our own houses, made in Blender (tools/assets/buildings): three levels of detail each, one set of surfaces
for (const [n, tags] of [["orchard-deli", "shop"], ["pike-laundry", "shop"], ["reed-barber", "shop"], ["miller-tenement", "home"], ["mercer-books", "shop"], ["porter-bakery", "shop"], ["alder-brownstone", "home"], ["juniper-brownstone", "home"], ["loom-hardware", "shop"], ["anchor-works", "home"], ["wharf-diner", "corner"], ["switchyard-bar", "shop"]]) define("buildings/" + n + ".glb", [[n, "near", { stand: "wall", front: 0, levels: true, dress: "nyc", tags, steps: true }]]);
define("kit/graffiti.glb", [["ruin_1", "building 1", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }], ["ruin_2", "building 5", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }], ["ruin_3", "building 4", { ...wall, dress: "plain", tags: "ruin", scale: 1.12 }]]);
// loose things carry their weight in kilograms; a car sends them flying
define(sp, [["barrier_red", "red_barrier", { scale: .45, body: 22 }], ["barrier_metal", "metal_barrier1", { scale: .47, body: 24 }], ["barrier_bent", "metal_barrier_damaged1", { scale: .47, body: 24 }], ["sign_warning", "warning", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_giveway", "give_way", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_stop", "stop", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["sign_nowaiting", "no_waiting", { scale: .44, body: "pole", stand: "foot", reach: 90 }], ["cup", "cup1", { scale: .5, body: "none" }]]);
define("kit/urbanfence.glb", [["fence_metal", "PanelStyle_A", { body: "box" }], ["fence_boards", "PanelStyle_B", { body: "box" }], ["fence_post", "Post_concrete", { body: "none" }]]);
define("kit/woodfence.glb", [["fence_wood", "Fence_17_DE", {}], ["fence_wood_broken", "Fence_17_Broken_Large", {}]]);
define("kit/streetlight.glb", [["streetlight", null, { stand: "foot", body: "pole", max: 1800, glow: "off" }]]);
const T = (n, node, scale) => [n, "Tree_" + node, { scale, stand: "foot", body: "pole", dress: "tree", lod: .3 }];
define("kit/trees.glb", [T("tree_a", "EZTree0Large", .098), T("tree_b", "EZTree0Medium010", .125), T("tree_c", "EZTree1Large001", .115), T("tree_d", "EZTree1Large009", .092), T("tree_e", "EZTree0Medium011", .15), ["bush", "Tree_EZTree1Bush006", { scale: .055, stand: "foot", body: "none", dress: "tree", low: true, lod: .3 }]]);

// our own street furniture (tools/assets/furniture): three levels of detail, one set of surfaces
for (const [n, f, o] of [["hydrant", "fire-hydrant", { body: "pole" }],
  ["bin", "wire-litter-basket", { body: 24, round: true }],
  ["utility", "utility-cabinet", { body: "box" }],
  ["bag_1", "rubbish-bag-1", { body: 7 }],
  ["bag_2", "rubbish-bag-2", { body: 9 }],
  ["bag_3", "rubbish-bag-3", { body: 8 }],
  ["bag_real", "rubbish-bag-4", { body: 6 }],
  ["heap", "rubbish-pile", { body: 30 }],
  ["carton", "cardboard-boxes", { body: 6 }],
  ["dumpster_1", "dumpster", { body: 217 }],
  ["dumpster_2", "dumpster", { body: 217 }],
  ["cone", "traffic-cone", { body: 3, round: true }],
  ["barrel", "traffic-drum", { body: 10, round: true }],
  ["barrier_concrete", "construction-barrier", { body: 460 }],
  ["manhole", "manhole-cover", { body: "none" }],
  ["busstop", "bus-shelter", { body: "box", hollow: true, turn: -Math.PI / 2, big: true }],
  ["news_1", "news-box-ochre", { body: 41 }],
  ["news_2", "news-box-oxide", { body: 41 }],
  ["news_3", "news-box-green", { body: 41 }],
  ["letterbox", "letter-box", { body: "box" }],
  ["meter", "parking-meter", { body: "pole" }],
  ["bicycle", "locked-bicycle", { body: "box" }],
  ["alarm", "fire-alarm-post", { body: "pole" }],
  ["guard", "tree-guard", { body: "box" }],
  ["hatch", "cellar-hatch", { body: "none" }],
  ["grate", "sidewalk-grate", { body: "none" }],
  ["planter", "planter", { body: 54 }],
  ["hotdog", "hot-dog-cart", { body: 136, big: true }],
  ["shed_bay", "scaffold-shed-bay", { body: "none", big: true }],
  ["tank", "roof-water-tank", { body: "none", big: true }],
  ["vent", "roof-ventilator", { body: "none" }]]) define("furniture/" + f + ".glb", [[n, "near", { levels: true, small: !o.big, dress: "street", reach: 150, ...o }]]);
