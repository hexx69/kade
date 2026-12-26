// @ts-nocheck
// The print pass, copied from lab/ink.ts: light becomes a few tones, shadows become ink, edges become lines.
import * as THREE from "three/webgpu";
import { Fn, abs, clamp, float, floor, hash, length, max, mix, mrt, pass, renderOutput, screenCoordinate, screenSize, screenUV, smoothstep, uniform, rtt, luminance, vec2, vec3, vec4, output } from "three/tsl";
import { UNLIT } from "./materials.ts";

export function composite(renderer, scene, camera, samples) {
  const main = pass(scene, camera, { samples });
  main.setMRT(mrt({ output, albedo: vec4(1), shape: UNLIT }));
  // A normal and a hatch value need no more than a byte each.
  main.getTexture("shape").type = THREE.UnsignedByteType;
  // The print shader only reads light below .58, so the upper range may saturate.
  main.getTexture("output").type = THREE.UnsignedByteType;
  const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo"), shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
  const near = uniform(camera.near), end = uniform(camera.far);
  const far = (q) => near.mul(end).div(end.sub(depth.sample(q).r.mul(end.sub(near))));
  const print = Fn(() => {
    const q = screenUV, px = vec2(1).div(screenSize), A = albedo.sample(q), S = shape.sample(q), lit = light.sample(q).r, solid = smoothstep(.2, .5, length(S.xyz)), z = far(q);
    const e = px.mul(1.1), z1 = far(q.add(vec2(e.x, 0))), z2 = far(q.sub(vec2(e.x, 0))), z3 = far(q.add(vec2(0, e.y))), z4 = far(q.sub(vec2(0, e.y)));
    const bend = abs(z1.add(z2).sub(z.mul(2))).add(abs(z3.add(z4).sub(z.mul(2)))).div(z), n1 = shape.sample(q.add(e)).xyz, n2 = shape.sample(q.sub(e)).xyz, n3 = shape.sample(q.add(e.mul(vec2(1, -1)))).xyz, n4 = shape.sample(q.add(e.mul(vec2(-1, 1)))).xyz;
    const line = max(smoothstep(.012, .045, bend), smoothstep(.45, 1.0, length(n1.sub(n2)).add(length(n3.sub(n4)))).mul(.72)).mul(mix(1, .45, smoothstep(40, 400, z)));
    const day = smoothstep(.10, .17, lit), half = smoothstep(.58, .22, lit), t = A.a, h = S.a;
    const lightSide = A.rgb.mul(mix(.10, 1.04, t)).mul(half.mul(h).mul(.70).oneMinus()), ground = A.rgb.mul(.034).add(vec3(.0035, .0036, .0085)), scratch = A.rgb.mul(.15).mul(h).mul(smoothstep(.35, .9, t)), dark = max(ground.mul(t.mul(.9).add(.35)), scratch);
    const inked = mix(mix(dark, lightSide, day), vec3(.006, .005, .012), line.mul(.94)), c = mix(A.rgb, inked, solid);
    const p = screenCoordinate, grain = hash(floor(p.x).add(floor(p.y).mul(4099))).sub(.5).mul(mix(.13, .055, solid));
    return vec4(max(c.mul(grain.add(1)).add(grain.mul(.006)), 0), 1);
  })();
  const contrast = uniform(1), saturation = uniform(1), blur = uniform(0), sharpFrom = uniform(3), sharpTo = uniform(8), tension = uniform(0);
  let depthSetting = 0;
  // The player's own taste, applied to the finished picture; 1 and 1 leave it exactly as printed.
  const finish = (colour) => {
    const shown = renderOutput(colour, THREE.NoToneMapping, THREE.SRGBColorSpace).rgb;
    return vec4(clamp(mix(vec3(luminance(shown)), shown, saturation).sub(.5).mul(contrast).add(.5), 0, 1), 1);
  };
  const pipeline = (node) => {
    const pipe = new THREE.RenderPipeline(renderer);
    pipe.outputColorTransform = false;
    pipe.outputNode = node;
    return pipe;
  };
  // Smooth the ink edge with its depth and normal coverage above. Leave surface strokes intact.
  const sharp = pipeline(finish(print));
  // Enabled settings warm this pass with the first frame. It needs a print texture and fourteen more reads.
  let soft = null;
  const makeSoft = () => {
    const page = rtt(print);
    // Behind the sharp zone, a little in front of it, and at the rim when the moment is tense.
    const rim = (q) => smoothstep(.62, 1.25, length(q.sub(.5).mul(2).mul(vec2(1, .92)))).mul(tension);
    const spread = (q, z) => max(smoothstep(0, .72, sharpTo.div(z).oneMinus()),
      max(smoothstep(.08, 1.4, sharpFrom.div(z).sub(1)).mul(.55), rim(q).mul(.7)));
    return pipeline(finish(Fn(() => {
      const q = screenUV, z = far(q), size = spread(q, z), reach = vec2(screenSize.y.div(screenSize.x), 1).mul(blur).mul(.005);
      let sum = page.sample(q).rgb, weight = float(1);
      for (let i = 0; i < 14; i++) {
        const r = Math.sqrt((i + .5) / 14), a = i * 2.39996;
        const p = q.add(reach.mul(size).mul(vec2(Math.cos(a) * r, Math.sin(a) * r)));
        // Keep bright sky and dark foliage on their own sides of the depth edge, even when both are blurred.
        const neighbour = far(p);
        const jump = abs(z.sub(neighbour)).div(max(1, z.min(neighbour)));
        const sameLayer = smoothstep(.17, .035, jump);
        const w = smoothstep(0, .25, spread(p, neighbour)).mul(sameLayer);
        sum = sum.add(page.sample(p).rgb.mul(w)); weight = weight.add(w);
      }
      return vec4(sum.div(weight).mul(rim(q).mul(.62).oneMinus()), 1);
    })()));
  };
  return {
    look(l) { contrast.value = l.contrast; saturation.value = l.saturation; depthSetting = l.depth; },
    render(lens, warm = false) {
      near.value = camera.near; end.value = camera.far;
      sharpFrom.value = lens.near; sharpTo.value = lens.far; blur.value = lens.blur * depthSetting; tension.value = lens.tension * depthSetting;
      // During an ordinary walk the blur is subpixel. Warm both passes on the loading frame.
      if (depthSetting > 0 && (warm || blur.value > .055 || tension.value > .06)) {
        if (warm) sharp.render();
        (soft ??= makeSoft()).render();
      } else sharp.render();
    },
  };
}
