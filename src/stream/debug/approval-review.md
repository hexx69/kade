# Cinder Corner review

The approval layout uses the southwest approach to East 6th Street and Avenue C. The renderer uses the game’s real scene and workers. Review cameras fix the time, rain and pose from the same layout data the checker reads.

| Shot | Assessment | Weakest thing left |
|---|---|---|
| 1. Corner in late sun | Fails the approval bar | The shopfront captures the shape of the intended diner, but the interior and street-facing signage still lack believable detail. |
| 2. Yard | Fails the approval bar | The group can be framed with the sofa and chairs. Seating coordinates use the ground reference expected by the clips. The wall, ground, and foliage still need more visual layering. |
| 3. Portrait | Fails the approval bar | The subject stands 1.5 m away on clear pavement and faces the camera. The sim now publishes the requested 32° portrait field of view. Character packs must be drawable before the pose is suitable for a close approval shot. |
| 4. Car | Fails the approval bar | The shipped covered car works in the three-quarter pose, with the working actor at its bonnet. The shot cannot show an uncovered cabin or body finish. |
| 5. Red alley | Fails the approval bar | The shutter, service lamp, façade and bins are individually legible. Wall and ground wear still read too evenly. |
| 6. Corner in rain | Fails the approval bar | The camera matches shot 1, and the lamps and rain register. The interior needs enough detail and warmth to hold the viewer against the dark foreground. |

The current opening starts in black with Kade's first line. Three engine-rendered JPEG stills use foreground and background motion during loading, then the daytime corner dissolves to the live camera at the same pose. The title and street menu sit over running simulation. Sound starts after an interaction. A desktop click away from the menu confirms the handoff and pointer lock. The layered stills use manually separated regions of each frame. The live title has no dedicated depth-of-field pass.

The layout stores stable names and tags for eight places. Main street widths use the LION paved-width field, while estimated sidewalk depths use the distance from the paved edge to the observed building fronts. The diner uses the actual corner footprint’s width and roof height with a shallower shell to leave room for the invented yard. Street-end backdrops are staged geometry beyond the measured area. Tree models approximate the species in the census. See [source measurements](../block/corner-source.json).
