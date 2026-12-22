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
