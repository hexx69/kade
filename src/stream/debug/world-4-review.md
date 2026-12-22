# Street round 4 review

The six approval cameras run at 1920 × 1080 output against one pinned pack manifest. Overdraw totals sum opaque, transmissive and decal triangles. Masked triangles are already included in opaque. The camera view uses an authored miniature set. The renderer still submits some geometry behind buildings, so the audit includes geometry that reaches the draw lists even when depth later hides it.

| Camera | Three weaknesses in first capture | Change for second capture |
|---|---|---|
| 1. Sun | No tree shadow in the lit foreground. Tall window geometry is too expensive. The right-hand blue newspaper box reads as a proxy. | Relocate the shadow casters west of the foreground. Use the lighter packed windows on upper storeys and skyline buildings. Replace the near newspaper box with the utility cabinet. |
| 2. Yard | Paving reads as one slab. Wall and ground contact look clean. Seated feet are hard to read. | Break up the slab with offset cracks and stains and concentrate leaves along the wall. Adjust the seated origins to the actual furniture. |
| 3. Portrait | A blonde shoulder competes with the subject. Hair edge is solid. The face is evenly shaded. | Hair and face remain asset and renderer issues. Track the background actor on the next capture before moving the activity spot. |
| 4. Sedan | Cropped person at the front wheel. Repair tools are mostly occluded. Background crate and kerb geometry far exceed their screen contribution. | Move the speaker away from the wheel, lighten distant kerbs with the packed masonry profile, and use lighter packing boxes on the diner shelves. |
| 5. Alley | Cut-off bicycle, flat red glare on the window, uniform ground. | Preserve the red practical and inspect again before moving the bicycle or adding ground detail. |
| 6. Rain | The Kade rim is narrow. Foreground wet highlights stop on the right. The covered car is nearly black. | Keep the rim local to the curb lamp and compare the wet surfaces at the same camera before changing the cross-street throw. |

The second pass starts after rain. The Sun, Yard, Portrait and Sedan presets reset the ground to 60% wetness with rain off. Dry resets both rain and ground wetness to zero. This lighting change and later pack updates limit comparisons against the first, dry pass.

| Camera | Three weaknesses after the second pass | Change for the final pass |
|---|---|---|
| 1. Sun | Manhole is bright. Upper windows look like shopfront glazing. The left pavement still has a bright blue box. | Sink the manhole lip and use an iron tint when the pack supports it. Restore the apartment kit with its cheaper packed detail levels. Remove the second blue box. |
| 2. Yard | The sofa and its wall are largely in direct sun. The concrete color remains uniform at a distance. A seated arm sweeps outside the chair. | Move the tree west of the seats and keep the surface stains. The shipped seated clip keeps the shoes on the ground. It has no chair-specific arm contacts. |
| 3. Portrait | The second face interrupts the silhouette. The hairline is solid. The skin is evenly lit. | Move the nearby leaning activity off the portrait axis. Hair and skin detail depend on the character assets. |
| 4. Sedan | The tools are partly hidden by the bodywork. The actor is still clipped. The bright patch behind the car pulls the eye. | Bring the tools around the rear wheel, retain the speaker away from the wheel and restore the original window kit behind the car. |
| 5. Alley | Bicycle handlebars intersect the bottom edge. The window runs hot red. The foreground has few small wear details. | Move the bicycle to a diner bay outside the service cut. Preserve the single red source. |
| 6. Rain | Foreground reflections run out across the road. The covered car is very dark. The rim on Kade is thin. | Widen the opposite street lamp's throw across the road. Keep the diner as the brightest part of the view. |

The alternate route across the north arm of the avenue is a painted pedestrian crossing. With the shipped WASM, seed 1 and seven roaming pedestrians, one pedestrian reached within 6 m at five seconds. Its closest distance was 3.94 m with the catalogue loaded at spawn and 1.40 m with the catalogue loaded after five seconds. Both offline 17-leg walks finished in 79 simulation seconds. Pigeon takeoff and a positioned dog bark need animal behaviour and audio support.

Final captures used the published room LODs and original apartment frames. The production capture and walk also used the newly published shop goods. The third Overdraw inspection used the prior pinned manifest, so the figures below describe that manifest. The Dry and Late sun previews held the same camera and hour. Wetness changes the road highlights and leaves the dry shadows and bright metal especially easy to compare.

| Camera | Camera triangles | GPU ms | Remaining issue |
|---|---:|---:|---|
| Sun | 467,930 | 12.16 | Corner geometry exceeds budget. The iron tint requires a tintable asset pack. |
| Yard | 117,850 | 11.14 | Stains and leaves interrupt the concrete. Weeds and chair-specific hand contacts are absent. |
| Portrait | 56,105 | 10.84 | The background face cleared the silhouette. Hair and skin still look too even. |
| Sedan | 350,931 | 12.50 | Repair tools are in view. The camera submits 931 triangles over budget and a passer still grazes the frame. |
| Alley | 199,582 | 11.18 | Single red practical reads on the wall, paving and walker. Window glare is still strong at the edge. |
| Rain | 470,147 | 12.10 | The rim reaches Kade. The road needs a more continuous reflection toward the diner. |

The final production capture showed all six viewpoints without page or worker exceptions. The warmed daylight walk reached all 17 waypoints in 78.84 seconds. Sampled GPU p50/p95/p99 were 11.74/13.66/14.19 ms at approximately 1056 × 594 internal resolution. The route passed and its p95 exceeded 13 ms. The runner logged a summary error after saving the daylight measurements. The rain follow-up uses the same route.

The rain walk reached the same 17 waypoints in 78.60 seconds. Sampled GPU p50/p95/p99 were 11.37/13.53/14.05 ms at approximately 1056 × 594. Both runs acquired pointer lock with a real click in Chrome 155.0.8059.40. Both routes passed and both failed the p95 GPU budget. Browser animation callback p50/p95/p99 were 16.67/16.67/33.33 ms on each route.

## Playable 4 content and startup

The final set keeps 14 authored people. Shops use the chair and mirror station, fruit and flowers near the grocery entrance, one mushroom crate at the back, bread and drinks in the window, and the two televisions with cables and a phone on the repair shelves. The diner uses the menu board, hot pendants and napkin holder. The yard pairs the kettle grill and the feeding activity with the existing furniture. The sleeper sits lower on the bench plane. The delivered hand-over and lean clips are staged against their counter and sill. Carry and sweep still require an attached crate and broom.

Two private production tests throttled Chrome to 50 Mbit/s. First picture was 10.41 and 10.43 seconds from navigation. Live play was 12.77 and 12.78 seconds. The first 15 packs totalled 59.07 MB. All 50 acknowledged by 38.14 and 36.38 seconds. The first run recorded one 83.33 ms browser callback gap during the first late GPU upload and zero late main-thread long tasks. The repeat's largest gap was 33.34 ms. The near-camera revision was held and then sent with the per-instance dissolve flag.

## Final checks

The shipping production walks reached 17 of 17 waypoints in 78.64 s by day and 78.80 s in rain. GPU p50/p95/p99 were 12.81/14.35/14.52 ms by day and 12.90/14.28/14.57 ms in rain at 55% internal scale. Both walks passed, and both exceeded 13 ms at p95.

The later six-shot audit, after the tint, shop return advert and caption changes, measured 340,747 / 115,052 / 49,605 / 280,903 / 151,672 / 340,747 camera triangles and 11.58 / 11.47 / 11.00 / 11.20 / 11.38 / 11.48 GPU ms. This pass used the updated renderer, so it does not replace the shipping walk measurements. The manhole has dark iron tint and stays flush, but direct sun still makes the lid read bright. The yard needs weeds, and the bird still has no takeoff behaviour.

The caption test injected dialogue over each of the three control hints at 1920 × 1080 and 390 × 844. Each case passed with one caption element, equal text sizes for dialogue and hints, and the next unfinished hint restored after speech. The playable capture also showed the faded grocery advert on the previously bare return.
