// @ts-nocheck
// The print pass, copied from lab/ink.ts: light becomes a few tones, shadows become ink, edges become lines.
import * as THREE from "three/webgpu";
import { Fn, abs, float, floor, hash, length, max, mix, mrt, pass, renderOutput, rtt, screenCoordinate, screenSize, screenUV, smoothstep, vec2, vec3, vec4, output } from "three/tsl";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { UNLIT } from "./materials.ts";
import { noise } from "./noise.ts";

export function composite(renderer, scene, camera, samples) {
  const main = pass(scene, camera, { samples });
  main.setMRT(mrt({ output, albedo: vec4(1), shape: UNLIT }));
  // A normal and a hatch value need no more than a byte each.
  main.getTexture("shape").type = THREE.UnsignedByteType;
  const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo"), shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
  const near = camera.near, end = camera.far;
  const far = (q) => float(near * end).div(float(end).sub(depth.sample(q).r.mul(end - near)));
  const print = Fn(() => {
    const q = screenUV, px = vec2(1).div(screenSize), A = albedo.sample(q), S = shape.sample(q), lit = light.sample(q).r, solid = smoothstep(.2, .5, length(S.xyz)), z = far(q);
    const e = px.mul(1.1), z1 = far(q.add(vec2(e.x, 0))), z2 = far(q.sub(vec2(e.x, 0))), z3 = far(q.add(vec2(0, e.y))), z4 = far(q.sub(vec2(0, e.y)));
    const bend = abs(z1.add(z2).sub(z.mul(2))).add(abs(z3.add(z4).sub(z.mul(2)))).div(z), n1 = shape.sample(q.add(e)).xyz, n2 = shape.sample(q.sub(e)).xyz, n3 = shape.sample(q.add(e.mul(vec2(1, -1)))).xyz, n4 = shape.sample(q.add(e.mul(vec2(-1, 1)))).xyz;
    const line = max(smoothstep(.012, .045, bend), smoothstep(.45, 1.0, length(n1.sub(n2)).add(length(n3.sub(n4)))).mul(.72)).mul(mix(1, .45, smoothstep(40, 400, z)));
    const day = smoothstep(.10, .17, lit), half = smoothstep(.58, .22, lit), t = A.a, h = S.a;
    const lightSide = A.rgb.mul(mix(.10, 1.04, t)).mul(half.mul(h).mul(.70).oneMinus()), ground = A.rgb.mul(.034).add(vec3(.0035, .0036, .0085)), scratch = A.rgb.mul(.15).mul(h).mul(smoothstep(.35, .9, t)), dark = max(ground.mul(t.mul(.9).add(.35)), scratch);
    const inked = mix(mix(dark, lightSide, day), vec3(.006, .005, .012), line.mul(.94)), c = mix(A.rgb, inked, solid);
    const p = screenCoordinate, g1 = hash(floor(p.x).add(floor(p.y).mul(4099))).sub(.5), g2 = noise(p.div(1.7)), g3 = noise(p.div(5).add(vec2(11.3, 4.7))), grain = g1.mul(.09).add(g2.mul(.13)).add(g3.mul(.05)).mul(mix(1.25, .62, solid));
    return vec4(max(c.mul(grain.add(1)).add(grain.mul(.006)), 0), 1);
  })();
  const pipe = new THREE.RenderPipeline(renderer);
  pipe.outputColorTransform = false;
  // The finished picture is already in screen colours, so FXAA's copy of it can be 8 bit.
  pipe.outputNode = fxaa(rtt(renderOutput(print, THREE.NoToneMapping, THREE.SRGBColorSpace), null, null, { type: THREE.UnsignedByteType }));
  return pipe;
}
