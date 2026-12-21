# Bodies: weight, impact, cloth

## Being shot: real, not "game"
What games do wrong: people fly backwards, clutch the chest in the same clip, or drop like a switch.
What happens: a 9 mm bullet carries about 3 N s, which moves a 75 kg body by about 4 cm/s. **The bullet does not push people
over; their own body fails.** So:
1. **0-80 ms:** a small local jolt at the hit part only. Cloth puffs, a little dust or mist. The sound arrives.
2. **80-300 ms, reflex:** muscles tense around the wound, the body curls or twists toward it, breath stops, balance breaks. Many do not
   understand yet: they look down.
3. **Then by hit and by person** (temper, adrenaline, seed):
   - leg: that leg stops carrying weight, they fold over it, catch themselves, hop, drag, crawl;
   - hip: down at once, still using the arms;
   - arm: weapon or phone drops, arm held against the body, may keep running;
   - belly: bends over, both hands there, knees, slowly down, long;
   - chest: staggers, sits or slides down a wall, short breaths, weakening over 5-60 s;
   - head or upper spine: all strength gone at once, falls straight down where they stand, no drama;
   - shoulder: spun slightly, stays up.
4. **Strength is a budget** that drains with blood and shock: joint motors weaken, steps get shorter, hands slip, head drops. No health-bar cliff.
5. **They use the world:** a wall, a car, a railing, another person.
6. **Everyone else** reacts by ALIVE.md. Someone may help. Sound matters more than blood.
Shotgun, close: stronger shove at the torso (about 12-15 N s), still no flying. Cars push for real: height of the bonnet decides over or under.
**The shooter feels it too:** recoil through wrist, elbow and shoulder; ears ring; the street goes quiet, then loud.
Blood follows gravity and cloth: a spreading stain on fabric, drops, smears, pools that grow slowly at low points, diluted by rain.

## Walking and carrying weight
Motion capture supplies style, physics supplies truth: feet planted, hips fall and are caught, slopes, kerbs, bumps by others, tired, wet, wounded,
drunk and hurried are layers over the same walk.

## Clothes must not be glued on
- **Loose layer, in the renderer, on the GPU:** garment vertices with a sway weight above 0 are simulated (extended position-based dynamics): pulled
  toward the skinned position, allowed to move away from it by up to `sway weight x 12 cm`, keeping edge lengths and bending stiffness, colliding with capsules
  from the 15 bones, driven by gravity, body motion and wind. Jackets lag, hems swing, trousers ripple at the shin, hoods bounce.
- Full simulation for the nearest 6 people, damped springs to 25 m, plain skinning beyond. Cost limit 1 ms GPU.
- Stiffness by material: leather heavy and slow, cotton soft, coat long and weighty. Wet cloth is heavier, darker and clings.
- Hair uses the same solver with strand cards as chains.
- When bodies fall, cloth follows the ragdoll through the same bones, no special case.
- Tests: nothing passes through the body at a run; it comes to rest; no jitter at 30 or 120 fps; survives teleports.
