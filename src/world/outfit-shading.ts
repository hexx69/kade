import { mix, smoothstep, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

export function tintCloth(rgb: Node<"vec3">, tint: Node<"vec3">) {
  // The legacy body atlases also contain exposed skin. Leave warm midtones
  // alone and preserve texture detail wherever the wardrobe palette applies.
  const warm = smoothstep(.027, .09, rgb.r.sub(rgb.g))
    .mul(smoothstep(.013, .055, rgb.g.sub(rgb.b)))
    .mul(smoothstep(.10, .215, rgb.r));
  return rgb.mul(mix(tint, vec3(1), warm));
}
