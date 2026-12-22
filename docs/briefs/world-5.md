# Brief: street, round 5: no edge of the world
Playable-5 is out. Picture: docs/progress/30-world-edge.png (a few steps from the start, looking right).
1. **The world ends in white** beside the corner building: past the crossing, ground and houses stop and bare sky comes down to street level. Walk the whole block and turn 360 degrees at every corner,
   crossing, the yard gate, the alley ends and behind the fence at the west end. Nowhere may sky or white show below the roof line. Close each view the way a real city does: the next row of houses, parked
   vans, a hoarding with posters, trees, a bend, haze from about 80 m. Cheap: far facades with their lightest levels, no new textures.
2. **Bare facade panels.** The corner building has large grey blank fields at eye level, and the faded advert is almost invisible by day. Make the advert readable (dark red and cream paint, worn),
   and dress the rest: side windows, posters, vents, a door, stains.
3. **The far street** (behind the crossing) needs two or three signs of life: a parked car, a lamp, someone walking.
4. Carried over: weeds and dirt at the yard walls, hands touching things, a broom and a crate in the hands of those who sweep and carry (offsets: tools/assets/README.md).
Budget: opening view and walk no heavier than now (411k / 185k triangles); check with the renderer's Overdraw listing. The renderer agent is lowering GPU cost at the same time: nothing here may add full-screen
glass or large transparent areas.
Proof: a contact sheet of 16 views, eight standpoints by day and by night, each the worst direction you can find. Then the walk in both weathers.
