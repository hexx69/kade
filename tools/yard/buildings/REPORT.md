# Building kit review

18 Commons references were collected and viewed. See CREDITS.md for file-level attribution and README.md for the study proportions. The first review pair is Orchard Deli and Alder Brownstone. Their Blender export and pavement checks precede generation of the broader set.

The first Blender export succeeded after reusing the registered Factory Facade mesh buffer from the Mac's asset cache. The copy on the build server lacked its buffer. Blender 4.5.16 emitted Orchard Deli at 24,762 / 6,599 / 476 triangles and Alder Brownstone at 4,735 / 1,586 / 354. The independent GLB validator passed both. The initial pavement captures queued behind another GPU user and ran once the lock was released.

## Pilot round 1

Viewed both 900×560 Blender Cycles renders on the exported GLBs, alongside Commons images 13–16. Orchard's pressed edges and effective brick course height held up. Its canopy fascia read as a flat stripe and the black line above the fascia was too regular. Alder's board-formed concrete repeated vertical lines across the entire elevation. The stoop was also out of the original close comparison frame. Inspection found reversed aperture return normals and duplicate sash bars. The next pass uses a quiet stone surface, separate garden and parlour openings, corrected returns, a single frame at each grid line, and a wider pavement composition. Camera change applies to framing checks, with the original Blender camera retained for the material comparison.

The first 1440×900 WebGPU strip confirmed the 4 m pavement, 2 m shop and three-LOD views. Orchard's shop window revealed the shell and shelving, but the inventory looked like generic blocks and the blank fascia needed a cap. Alder's first render had the same vertical texture repeat as Blender. Both exports were revised. A second Blender comparison at the original cameras showed the quiet stone surface and a visible parlour opening above the garden windows. Orchard's flashing filled the black fascia gap. The browser pass also prompted a refrigerated counter, clearer front fire escape rails and a shorter bottom ladder to clear the canopy. These pilot checks were completed before work on the additional compositions.

## Pilot round 2

Viewed the five WebGPU captures at 1440×900, including the reverse roof view. The brick return and sills now read as solid masonry. The new front rails connected the sides of the fire escape, the short parked ladder cleared the canopy, and the display case and menu-shaped panels made the shop easier to read. The original two material failures are fixed. The roof was covered. Thin iron still aliases in the intermediate view, uniform stock and paint still look simplified at 2 m, and the browser capture by itself falls short of the photograph test. A later geometry pass added bevelled sills, room side liners, simpler middle-distance rails, a far canopy silhouette and roof vents. The independent validator caught a negative shop-floor bound and a 66-triangle overage on Miller mid during expansion. Both were corrected at source.

## Full-set rounds

The first full 1152×720 WebGPU strip showed all 12 pavement views, the row, the corner roof, and the brownstone entry. Its companion strip showed every shop at 2 m and night and LOD examples. Compared with Commons 03–05 and 06/08/17, the loft windows had the right scale, but the iron columns read rust-red and Anchor's uninterrupted ground-floor wall looked unfinished. The two light brick façades looked like coarse rubble. Compared with 02 and 10–12, too many shops showed the same stock shelving, and the laundry counter hid the machines. The row viewport also clipped both ends and the road plane ended inside the frame.

The second full strip framed the entire row, and the low sun separated the window returns, sills and fire escape landings. Painted cast iron is now pale, cream masonry shares the red clay bond, and the ground floor of Anchor has steel loading shutters and windows. Miller has ground-floor apartment windows. Interior review showed the laundry drum fronts, barber's chairs, bakery shelves, café seating and bar bottles after removing the generic counters. It also exposed floating diner tops and a hardware toolbox. Both now have supports, and the long diner return has street-level windows and a service entrance. The second strip also showed the closed roof, stoop and areaway, and the remaining loss of fine iron detail across the LODs.

**Appearance verdict.** The masonry and fire escapes read as constructed parts in raking sun. The 4 m photograph test remains below the brief's bar. Pale storefront paint looks too even, books and packaged goods repeat, the windows look clearer and their reflection responds less to neighboring geometry than in the references, and the stoop railing has little decorative ironwork. Night preview demonstrates room separation and lighting IDs. It does not measure the project's rainy-night scene. The kit is staged for lead review and has not been added to the game catalogue.

## Published files

| GLB | Kind | Near triangles | Mid triangles | Far triangles | MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| orchard-deli.glb | tenement | 26,780 | 7,271 | 480 | 3.39 |
| alder-brownstone.glb | brownstone | 5,551 | 1,866 | 414 | 0.74 |
| pike-laundry.glb | tenement | 31,480 | 8,680 | 508 | 3.94 |
| reed-barber.glb | tenement | 24,273 | 6,965 | 442 | 3.10 |
| miller-tenement.glb | tenement | 31,898 | 8,982 | 864 | 4.03 |
| mercer-books.glb | cast iron | 16,329 | 4,340 | 642 | 2.01 |
| porter-bakery.glb | cast iron | 20,123 | 5,224 | 772 | 2.43 |
| juniper-brownstone.glb | brownstone | 5,573 | 1,874 | 414 | 0.74 |
| loom-hardware.glb | brick loft | 17,235 | 3,182 | 828 | 1.96 |
| anchor-works.glb | brick loft | 17,973 | 2,866 | 618 | 1.90 |
| wharf-diner.glb | corner | 19,304 | 5,000 | 992 | 2.32 |
| switchyard-bar.glb | commercial | 6,986 | 1,438 | 244 | 0.81 |

GLBs total 27.36 MiB. The 13 shared 1024² JPEG maps total 6.42 MiB on disk.
At RGBA8 with full mip chains their GPU texture budget is approximately 69.3 MiB before renderer overhead.
Red and cream masonry use the same normal and ARM maps. The GLBs hold no embedded images.

Blender 4.5.16 exited successfully. The independent validator reported 12 valid GLBs with shared external images.
The TypeScript check exited successfully. Port 5190 served both the game root and the gallery with HTTP 200.
The last Mac WebGPU recheck rendered both corrected shop close-ups without page or worker errors. It showed table pedestals, the hardware workbench and the overhead light mounts. The corner return, including the added ground-floor windows, rendered in the preceding targeted strip. Sustained M4 frame pacing and production-game integration remain unverified.
