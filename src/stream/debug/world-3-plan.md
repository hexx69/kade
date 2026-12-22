# Cinder Street life pass

[Orchard Street storefront survey](https://www.nychinatown.org/storefronts/orchard5.html) shows each ground-floor tenant claiming one bay and letting the brick piers read between signs. [The Tenement Museum's 97 Orchard photographs](https://artsandculture.google.com/story/TwWB5JCNl9fJTQ) show how those entries, steps and fire escapes divide the elevation. [Hester Street](https://medium.com/the-jewish-museum/photo-hunt-hester-street-bb1a3d6c416c) gives the stoop group its staging: one person handles the entrance while another watches the street.

1. Three shop identities sit under the apartment bays. The bodega is in the middle of unloading and the barber has stepped outside. The repair shop greets the stoop with a dark window and salvaged stock.
2. Pavement detail collects at the hydrant, meter, doorstep and delivery stacks. Keep the sidewalk centre open and use decay decals where wheels, roof runoff and shoes would leave them.
3. The yard is a shared break space. Hang washing at its back, leave a clear approach to the chairs, put repairs and leaf fall where the masonry meets the pavement.
4. Finish the west vanishing point with a loading yard of varying doors and a recessed darker layer. Use recessed practical lights to divide the street into lit addresses and shadowed gaps.
5. Reuse catalogue meshes, vary them with placement and tint, and add no per-frame work to the stream. Target 350k visible triangles and 13 ms GPU. Compare the six cameras at matched settings and check clearance and performance with the playing camera.

## Review notes

- First pass. In the corner the four identical shutters, the exposed end gap and the blank shop fronts were the largest set faults. The yard had uniformly pitched paving, the standing listener faced away from the group, and the laundry fell at the frame edge. The parking argument intersected the car, portrait had a shoulder in its background, and the rainy corner had almost no light reaching Kade.
- Second pass. Loaded the mixed doors and closed the ground-level gap, trimmed repetitive trees and one duplicate bike, moved both speakers clear of the sedan, and paved the yard with concrete and stain decals. The corner still had too much pale glazing and an open strip of sky in the depth layer. The yard concrete lanes looked too regular and the listener still looked away. The rain still needed a motivated near-camera pool.
- Third pass. Offset the patch in the yard and turned the listener toward the sofa. Added the avenue lamp and linked the loading dock roofline to the higher block. Used the brick cornice wherever the missing factory cornice would otherwise disappear.

## Missing catalogue pieces and animation handoff

Photo links are visual references for sourcing or authoring original assets.

| Piece | Approximate metres | Use | Reference |
|---|---|---|---|
| Double-leaf cellar hatch, diamond plate | 1.05 × 0.06 × 1.60 | Bodega hatch flush with paving | [NYC LPC East 7th Street](https://www.nyc.gov/assets/lpc/downloads/pdf/presentation-materials/20240709/48.5-East-7th-Street.pdf#page=5) |
| Iron water manhole and kerb inlet | 0.66 m diameter and 0.45 × 0.28 | Street crossing and hydrant runoff | [NYC street design manual, curb and gutter](https://www.nycstreetdesign.info/geometry/curb) |
| Soil/tree-pit, weeds and pavement wear set | 1.2 × 1.2; decals 0.08–1.2 | Broken concrete, soil and gum around the tree and foot traffic | [NYC Parks tree beds](https://www.nycgovparks.org/trees/tree-care/tree-beds) |
| Flower buckets and florist stock, barber goods | 0.3 × 0.45 buckets; 0.5 × 0.3 stock tray | Fill the bodega threshold and distinguish the barber window | [Orchard storefronts](https://www.nychinatown.org/storefronts/orchard5.html) |
| Yard kettle grill, toolbox and tyres | 0.58 × 0.95 × 0.58; 0.49 × 0.25 × 0.25; 0.64 m diameter | Show the shared yard getting used and repaired | [Weber kettle grill photograph](https://www.weber.com/US/en/charcoal/original-kettle/original-kettle-charcoal-grill-22/741001.html), [Poly Haven old tyre](https://polyhaven.com/a/old_tyre) |
| Slatted bench, parking citation and bike lock | 1.6 × 0.8 × 0.6; 0.10 × 0.18 sheet; 0.12 × 0.2 lock | Give sleepers, the arguing pair and bicycle a visible point of contact | [NYC CityBench](https://www.nyc.gov/html/dot/html/pedestrians/citybench.shtml), [NYC parking ticket](https://www.nyc.gov/site/finance/vehicles/parking-tickets.page) |

The public clip list has no carry, sleep, feeding, hand-off, or upper-body window-lean activity. The worker and pigeon scenes use WORK, and the parking dispute uses ANGRY and TALK. The cast needs a supported window contact, a bench-sleep clip, and a carry attachment before those scenes can be approved.

The first production walk went into the yard in both lightings. The return attempt stopped about 1.1 m short of its long alley waypoint, with the bicycle crowding the picture. I moved the bicycle toward the diner wall, added shorter return legs, and enclosed the north-facing avenue horizon that became visible when turning out of the alley. The manifest-loaded collider check found all 38 navigation nodes clear.

The third-round dev profile sampled approximately 650k camera triangles and 12.0 ms at the daylight corner, and 643k and 12.6 ms in rain. The limit is 350k, so the corner fails geometry even at the measured GPU time. The authored block has 217 large and 212 small apartment window inserts. Distant window levels and the remaining high-detail tree copies are the main scenery assets to check before cutting more street activity.

| Camera | First pass, three image faults | Second pass, three image faults | Final production picture, three remaining weaknesses |
|---|---|---|---|
| 1. Sun corner | Blank wall between addresses, loading bays too alike, broad pale glazing | Large pale windows, hard sky slit above dock, sparse kerb in foreground | Opaque-looking diner glass, sparse foreground, upper street wall still regular |
| 2. Yard | Wall too even, standing actor turned away, uniform paving | Slab bands too clean, standing actor still turned away, little daylight foliage shadow on wall | Patch edge too straight, seated hands and feet weakly grounded, little greenery at ground level |
| 3. Portrait | Background head behind silhouette, hair too solid, skin detail weak | Head behind subject, stiff hairline, soft cloth weave | Pedestrian still crosses background, blocky hairline, very even facial shading |
| 4. Sedan | Actor intersects bonnet, coarse chrome, crowded background | Background actor cropped, glass a little flat, bright slit at distant buildings | Cropped pedestrian at right, bright distant background, flat tyre material |
| 5. Alley | Near walker crowds the left edge, glass reads bright, dry-looking end | Flat reflected red band, near walker still crowds left, doorway light overshoots | Cropped bicycle at the lower edge, only a narrow rain read, bright diner side wall |
| 6. Rain corner | Kade loses silhouette detail, wet highlights stop left, flat upper facades | Weak foreground pools, Kade too dark, diner strip overexposed | Foreground remains dark, little face/cloth separation on Kade, upper windows repeat |

Both 27-point production routes completed with 22 people. Day took 101.4 s and GPU p50/p95/p99 were 12.11/13.92/14.22 ms. Rain took 101.1 s and GPU p50/p95/p99 were 11.70/13.54/14.06 ms. The 13 ms budget fails at p95 in both. The play captures also showed the blank west wall of the yard, which received a separate decal-only pass with roof runoff, a low repair and a lunch-break notice.
