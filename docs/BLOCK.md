# The Approval Block (current and only goal)

The user reviewed the first pictures: cartoonish, below GTA V. They are right. We built wide, with shapes made by code.
**From now: one small block, made of real assets, until it passes the lead's review.** (The user has approved the plan and asked not to be asked.) Nothing outside it matters.
Paused until then: 2226, the endless city generator, new gameplay features. Keep that code, do not work on it.
This file overrides the briefs, VISION.md and ART.md where they differ.

## What it is
About 60 x 60 m, 2026, a lived-in street corner, laid out by hand:
- a brick apartment row built from a real modular facade kit, with doorways, steps, fire escape, AC units, cables, gutters;
- the diner on the corner, with a furnished interior visible through the glass;
- a yard behind a low wall: worn sofa, plastic chairs, boombox, tyres, tool clutter, a large tree casting broken shade;
- a narrow service alley: roller shutters, pipes, bins, bags, cameras, one red lamp;
- a parked car, a covered car, lamps, utility boxes, manhole covers, kerbs, cracked pavement, leaves and litter;
- 10-14 people **doing something** (talking, leaning, sitting, smoking, on the phone, working on a car) and a dog;
- street ends closed believably (road works, a container, a fence), with a hazy skyline beyond.

Two lightings, both must hold up: **late-afternoon sun** (default; hides nothing) and **rainy night**.

## The bar
The user's reference is current big-budget open-world games: warm low sun, dirt and stains on every surface, readable fabric
and skin, dense believable clutter, people with attitude. Match that *quality*. Do not copy any game's characters, places,
logos, clothing prints or compositions.

## The rule that changes everything
**Nobody sculpts with code what already exists as a scan or a professional model.** Code places, combines, dirties and
lights. Hand-modelling is only for what cannot be found, and it must match the scans next to it.

Allowed licences: CC0, MIT and CC-BY (attribution goes in the register and an in-game credits list). No others.
| Need | Source (verified by the lead 2026-12-22) |
|---|---|
| People, 115 rigged with textures | github.com/microsoft/Microsoft-Rocketbox, MIT. Download single avatars, not the 4 GB repository |
| Animations (417), dog and other animals | same repository, `Assets/Animations`, `Assets/Animals` |
| Facades, fire escape, cables, poles, pipes, gutters, shutters, fences, street lamps, utility boxes, hydrant, AC, cameras, manhole, tyres, trees, sofas, chairs, clutter | Poly Haven models, CC0: `modular_*`, the "hidden_alley" collection, `street_lamp_*`, `island_tree_*`, `jacaranda_tree`, `covered_car`, `boombox` and so on (api.polyhaven.com/assets?type=models) |
| Surfaces, decals (stains, cracks, leaks, leaves), skies | Poly Haven and ambientCG, CC0 |
| Car | Search CC0 / CC-BY for a high-detail generic car; remove badges. If none is good enough, use covered cars and say so |

Remove from the block: every mannequin, code-sculpted prop, FACADE_* procedural wall and plain box.

## Kits, not one-offs
Each asset enters the pack as a reusable piece with its variants (clean, dirty, broken; colours), so that after approval the
map grows by arranging pieces we already have. Every piece is viewable alone in the engine at `/?gallery`: one long
floor with each asset, its name and a person for scale, under both lightings.

## Approval pictures (`kade.shot(1..6)`, 1920x1080, real game)
1. The corner in late sun, wide, people and car in frame.
2. The yard, 4 m away: people talking, sofa, tree shade on the wall.
3. One person, 1.5 m, chest up.
4. The car, three-quarter, 3 m.
5. The alley at night in rain with the red lamp.
6. Shot 1 at night in rain.
Put each next to the reference bar. If a stranger would call it a cartoon, it fails, whatever the technique behind it.

## Look targets from the user's second set of references (quality only; never the characters, clothes, cars or scenes)
- **Colour:** warm low sun (about 3,500-4,000 K) against clearly blue shade; rich but natural saturation; sky brighter than
  the street, not white; faces may sit half in shadow. Contrast comes from light, not from a filter.
- **Hair:** layered cards with a strand texture, broken silhouette, stray hairs, darker roots, light passing through at the
  edges, two offset highlights. It must move (see sway).
- **Skin:** pores and small colour shifts, redder ears, nose and knuckles, stubble as geometry-free detail, soft red at
  shadow edges, oil on the forehead and nose, a wet line in the eyes.
- **Cloth:** weave visible at 1 m, folds at elbows and waist, seams, worn collars and hems, fuzz against the light.
- **Car paint:** deep clear coat reflecting the real street and sky, flakes, orange peel, chrome that mirrors, thin dust, real
  thickness on glass, rubber seals, a full interior.
- **Sway:** the fourth vertex colour is a 0-1 sway weight (hair tips, jacket hems, leaves, cables, awnings). The renderer moves
  them with damped springs driven by bone motion and wind, on the GPU, with correct motion vectors.

## Opening look (lead, 2026-12-22): just after rain
Hour 17.5, rain 0, ground still about 60% wet: low sun, puddles mirroring the facades, dry patches spreading from the crown of the road, drips from awnings and fire
escapes for the first minutes. Seen by accident in docs/progress/22-after-rain.png and better than the dry street. It also joins the rain heard in the opening narration to what we see.
