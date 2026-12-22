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
