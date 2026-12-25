// Signed distance to the moving wash. The sand and surface share the same wave and lace.
import { abs, positionWorld, sin, smoothstep, vec2 } from "three/tsl";
import { time } from "./materials.ts";
import { noise } from "./noise.ts";

export function wash(q: ReturnType<typeof vec2>, landward: typeof positionWorld.y) {
  const phase = time.mul(1.42).add(q.x.mul(.38));
  const fine = noise(q.mul(2.7).add(vec2(time.mul(.12),0)));
  const surge = sin(phase).mul(.43).add(sin(phase.mul(.57).add(q.x.mul(.19))).mul(.33));
  const edge = landward.sub(surge).add(fine.mul(.19));
  const holes = smoothstep(-.38,-.02,fine);
  const filament = smoothstep(.105,.028,abs(edge)).mul(holes);
  const tail = smoothstep(.52,.12,abs(edge.add(.23)));
  const lace = smoothstep(.12,.028,abs(noise(q.mul(vec2(5.7,8.4)).add(vec2(0,time.mul(.30)))))).mul(tail).mul(.62);
  return { edge, foam: filament.max(lace) };
}
