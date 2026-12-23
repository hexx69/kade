import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from "three/webgpu";
import type { Node } from "three/webgpu";
import { float, renderGroup, texture, uniform, vec3 } from "three/tsl";

export const illustrated = uniform(0).setGroup(renderGroup);

// The pattern is generated once and sampled in material coordinates. Hardware
// mipmaps average the marks away as they become smaller than a pixel.
let marks: DataTexture | undefined;
export function stipple(at: Node<"vec2">) {
  if (!marks) {
    const side = 64, data = new Uint8Array(side * side);
    let seed = 4519;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = seed >>> 24;
      data[i] = value < 66 ? 42 + (value % 27) : 150 + (value % 22);
    }
    marks = new DataTexture(data, side, side, RedFormat);
    marks.wrapS = marks.wrapT = RepeatWrapping;
    marks.magFilter = LinearFilter;
    marks.minFilter = LinearMipmapLinearFilter;
    marks.generateMipmaps = true;
    marks.anisotropy = 4;
    marks.needsUpdate = true;
  }
  return texture(marks, at).r.sub(.522);
}

export function illustratedSkin(base: Node<"vec3">, at: Node<"vec2">) {
  const warmth = base.r.sub(base.b).smoothstep(.025, .25);
  const marks = stipple(at.mul(17)).mul(.28);
  const pigment = vec3(.12, .015, -.08).mul(warmth);
  return base.mul(float(1).add(pigment.add(marks).mul(illustrated)));
}
