# Brief: assets, round 6
Rules as before (docs/briefs/assets-2.md). New total budget: 210 MB, of which at most 60 MB in packs marked first in index.json order (what the opening view needs); the rest streams in later.
0. Free space first: drop surfaces nobody uses (painted_worn_brick, the withdrawn "kade head", superseded masonry). Check against layout.json and looks before deleting; keep mesh ids.
1. **Women's collars:** looks 2, 3, 5, 6, 7, 14-20 now show a dark grey bib where the outfit is open: the neck filler uses a cloth material. It must be skin (upper chest) with matching tone and normals; remove it wherever the outfit already covers the neck. Re-run the gap audit: 0.
2. **Outfits:** 13-24 repeat the clothes of 1-12. Add at least 10 more everyday Rocketbox outfits (work clothes, hoodie, coat, cook, delivery rider, older people), no uniforms with readable brands.
3. **Goods:** fruit and vegetable crates, flower buckets, drink stacks, bread shelf; barber chair, pole, mirror shelf; phones, cables, old TVs for the repair shop; menu board, napkin holder, pie stand, warm pendant lamp; labels of our own.
4. Cellar hatch, tree pit, kettle grill and mailbox: another attempt from better sources; hold back again if not good.
5. **Six activity clips:** carry a box, sleep on a bench, feed birds, lean on a sill, hand over, sweep. The lead has added the CLIP ids (contract.ts). Hands must meet the object: give the object's position relative to the hand bone in tools/assets/README.md.
