# New York trees

Seven trees and a low inkberry shrub share two materials and four atlas files. Each GLB has three scene roots named `near`, `mid` and `far`. Load one root at a time. Every root has one bark mesh and one leaf mesh.

## Build and review

Run from this directory on the asset build host. The existing Blender 4.5 runtime and Pillow installation live in `../runtime` in the build yard.

```sh
mkdir -p output
PYTHONPATH=../runtime/py nice -n 15 python3 atlas.py output
nice -n 15 ../runtime/blender-4.5.16-linux-x64/blender -b -t 3 --python-exit-code 1 -P build.py -- output 3
nice -n 15 ../runtime/blender-4.5.16-linux-x64/blender -b -t 3 --python-exit-code 1 -P review.py -- output views all
PYTHONPATH=../runtime/py python3 contact.py views round-3.jpg refs
```

Copy the GLBs, manifest and four map files together into `raw/trees/`. The GLBs have external image URIs relative to the model directory. Reuse atlas textures and both materials across tree files when loading into the game.

Each file is in metres and +Y up. The root is at the trunk centre at soil level. The bottom ring extends to Y = −0.15 m. Preserve the authored root position when placing the mesh, including on raised planting beds. Use `trunkDiameter` in `index.json` as the nominal diameter at 1.3 m for placement and colliders. `height` and `crownRadius` measure the near mesh from the authored origin, including the outer corners of the cards. The root grouping is compatible with the authored LOD branch in the kit. In a scene with default GLTFLoader materials, route foliage through the leaf material below to keep wind weights from attenuating alpha.

## Materials

| Name | Maps | Attributes |
| --- | --- | --- |
| `tree_bark` | `tree-bark.jpg` sRGB, `tree-bark-normal.png` linear tangent-space normal, `tree-bark-roughness.png` linear roughness in G | `POSITION`, `NORMAL`, `TEXCOORD_0`, `COLOR_0` (linear RGB tint, A = 1) |
| `tree_leaf` | `tree-leaf.png` sRGB with linear cutout alpha, threshold 0.43, double sided | `POSITION`, custom outward `NORMAL`, `TEXCOORD_0`, `COLOR_0` (linear RGB tint, A = flexibility and a transmission hint) |

The foliage normals come from the broader crown so adjacent cards shade together. The sprig art uses six leaf silhouettes with two green tones and a dry tone. Leaf A increases from the card base toward the loose ends. The lower branches of pin oaks retain the species' downward pitch. The tree assets depict pruned urban specimens.

## Suggested TSL leaf material

```ts
import { DoubleSide, MeshStandardNodeMaterial } from "three/webgpu";
import {
  attribute, cameraPosition, modelWorldMatrix, normalWorld, positionLocal, positionWorld,
  sin, texture, time, uv, vec3, vec4,
} from "three/tsl";

// atlas is the sRGB glTF leaf texture. sunDirection is a world-space unit
// uniform pointing toward the sun. sunColor is the linear sun irradiance tint.
const leaf = new MeshStandardNodeMaterial({
  side: DoubleSide, alphaTest: 0.43, roughness: 0.78,
});
const paint = attribute("color", "vec4");
const texel = texture(atlas, uv());
leaf.colorNode = vec4(texel.rgb.mul(paint.rgb), texel.a);
leaf.vertexColors = false;
const restWorld = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
const phase = time.mul(1.8).add(restWorld.x.mul(0.41)).add(restWorld.z.mul(0.27));
const sway = sin(phase).add(sin(phase.mul(2.13)).mul(0.22))
  .mul(paint.a).mul(0.075);
leaf.positionNode = positionLocal.add(vec3(sway, sway.mul(0.15), sway.mul(0.56)));
const towardLeaf = positionWorld.sub(cameraPosition).normalize();
const backlight = towardLeaf.dot(sunDirection).max(0).pow(3)
  .mul(normalWorld.dot(sunDirection).abs().mul(0.65).add(0.35))
  .mul(paint.a.mul(0.09).add(0.025));
leaf.emissiveNode = texel.rgb.mul(paint.rgb).mul(sunColor).mul(backlight);
```

Use matching alpha and displacement in the shadow pass. Dither or cross-fade neighbouring LODs if a moving camera reveals a density jump. The shared shader suggestion still needs an in-game check with the city's actual sun and instancing.

## Review

Each sheet uses a 1.65 m camera and the authored near, mid and far meshes at 3, 15 and 60 m in daylight and backlit evening. Each study row includes a New York photo where a reference was available. The photos show different trees, seasons, lighting and camera distances. [Photo credits](CREDITS.md)

1. Round 1 established stem clearance, species profiles and alpha card breakup. The plane patches stretched into streaks and the crowns were sparse relative to the photographs.
2. Round 2 moved sprays inward and increased width and coverage. Repeating bark UVs restored the plane's patches. Closely stacked cards exhausted the Cycles transparent ray budget and produced solid black areas.
3. Round 3 reduced near and mid overlap, raised the transparent ray budget for the review, reshaped the fissures and kept all tree heights below 13 m. A Brooklyn street photograph shows that the honey locust is still too sparse at its outer edge. The London planes' patch boundaries are cleaner and the stems straighter than their photographs. The pin oak's branching is more regular and the park specimen's spread is less irregular than the reference. Several distant silhouettes retain the outer form but the distribution of visible leaf clusters changes. Current frames cannot establish the visibility of LOD transitions in motion.
