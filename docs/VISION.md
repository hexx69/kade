# Vision: what the player must see and feel

`ART.md` gives the style. This gives the target: specific moments, numbers and tests. The lead reviews against this file.

## The first 60 seconds
1. **Black. Rain first**, then a distant siren. The picture opens on wet asphalt filling the lower half of the frame, a red
   diner sign burning upside down in it. The camera is behind Kade's right shoulder, slightly low.
2. **The street reads in one glance:** dark foreground, the lit diner in the middle distance, buildings climbing out of
   frame, haze swallowing the far end. The eye goes to the diner, then along the wet road, then up.
3. **Kade moves like a tired person with weight.** Half a step to get going. The shoulders follow the hips. Coat and rain
   catch the light when passing the sign, and red slides across the face.
4. **People have somewhere to be.** Someone waits under an awning. Someone hurries. Someone stares a little too long.
5. **Shove one.** They stumble, arms out, try to save it, clip a bin, go down on a hand and a hip, and get up angry or scared.
   Others react at different moments, never all at once.
6. **Press Q.** Sound drops out. A wave leaves Kade's feet and crosses the street; behind it the brick grows steel ribs, the
   buildings double and double again, the diner sign becomes a shrine light. Same spot, same rain. Two hundred years.

If those 60 seconds work, the foundation works. Every task serves them.

## Six review shots (1920x1080, quality high)
| # | Shot | Must be true |
|---|---|---|
| 1 | Spawn, 2026, looking at the diner | Reads as a film still; clear focal point; sign mirrored in broken, stretched reflections |
| 2 | Alley with one red light | Red visibly on the opposite wall, ground and any person, fading naturally; corners dark, not black |
| 3 | Close on a person under a street lamp, 1.5 m | A person, not a mannequin: face, hair, cloth folds, soft nose and chin shadow, feet firmly on the ground |
| 4 | Parked car, three-quarter view, 3 m | Panel gaps, glass with something behind it, lamp streaks along the body, tyres pressed on the road, contact shadow |
| 5 | Look up from the pavement | Facade depth (reveals, ledges, pipes), different lit rooms, no repeating pattern, rain falling through light |
| 6 | Shot 1 in 2226 | Recognisably the same place; ribs, perforation and dot-grid light; huge scale, layered haze |

## Numbers that make it feel real
- **Exposure:** a night image. Median pixel 8-18% grey after tonemapping; under 2% of pixels clipped; only light sources and
  their mirror images near white. Black never crushed: a dark wall still shows its material.
- **Light temperatures:** old street lamps 2,000 K, diner interior 3,000 K, fluorescent 4,500 K with a green cast, moon and
  sky 8,000 K and very weak. Three hues at most dominate a frame.
- **Light size:** small near source, soft further away. Shadows sharpen where an object touches the ground.
- **Wetness:** puddles roughness 0.02-0.08, wet asphalt 0.15-0.35, dry patches under awnings 0.7-0.9. Uniformly shiny ground
  is wrong; so is ground without dry places.
- **Real sizes:** door 2.1 m, storey 3.2-4 m, kerb 0.15 m, lane 3.2 m, pavement 2.5-4 m, lamp post 6-8 m, car 4.6 x 1.8 x 1.45 m.
- **Camera:** 2.6 m behind, 0.45 m to the right, 1.55 m high, 50 degrees vertical; follow lag 80-120 ms; no lag on mouse look
  itself. Aim: 1.3 m behind, 38 degrees, 180 ms ease.
- **Movement:** 0.25 s to walking speed, 0.45 s to sprint, 0.3 s to stop from a sprint. Turning on the spot steps the feet.
- **Gait:** about 1.8 steps/s walking, 2.8 sprinting; pelvis moves 3-4 cm vertically; feet slide under 2 cm.
- **Reactions:** nearby people notice after 0.15-0.6 s, varied.
- **Response:** key press to visible movement under 80 ms.

## What makes it look cheap (each one is a bug)
Flat ambient light · objects that seem to float · uniform gloss · razor edges · repeated windows or props · everything
equally bright · glow used instead of light · grey fog over everything · noise or crawling pixels · plastic skin · identical
people · people walking in step · empty walls bigger than 4 x 4 m without detail · intersecting props · textures at the
wrong scale · pure RGB colours.

## How each part serves it
- **Simulation:** weight and individuality. Judge motion from sequences of frames, side and front, never from numbers alone.
- **Renderer:** light first. A grey-box street with correct bounce, contact shadows and reflections must already look good.
  Do not hide weak light behind bloom, grain or fog.
- **World:** compose like a set designer. Each street gets one hero, two supporting details and room to breathe. Place the
  light for a reason, then build darkness around it.
- **Assets:** silhouette, then parts, then wear. A person is judged on face, hands and posture; a car on its stance,
  reflections and glass; a prop on whether it looks used.

## Before you say a part is done
1. Render the relevant review shots and actually look at them.
2. Write down the three weakest things in each picture, by name.
3. Fix them and render again. Do at least three rounds.
4. Check the numbers above by measuring, not by feel.
5. In the report give, for each shot: pass or fail, and the weakest thing still left. The lead checks every claim; an honest
   "fail" is useful and a false "pass" is not.
