// Grey boxes for the area and a capsule for each hero. Still things are merged per 32 m tile and material.
import * as THREE from "three/webgpu";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { wedge, type Solid } from "../area.ts";
import type { palette } from "./materials.ts";

type Palette = ReturnType<typeof palette>;
function shape(s: Solid) {
  let g: THREE.BufferGeometry;
  if (s.shape === "wedge") {
    const c = wedge(s), points = [];
    for (let i = 0; i < c.length; i += 3) points.push(new THREE.Vector3(c[i], c[i + 1], c[i + 2]));
    g = new ConvexGeometry(points);
  } else g = new THREE.BoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2).toNonIndexed();
  g.deleteAttribute("uv");
  return g.rotateY(s.turn).translate(s.x, s.y, s.z);
}
export function level(list: Solid[], tile: number, M: Palette) {
  const groups = new Map<string, { material: keyof Palette; parts: THREE.BufferGeometry[] }>();
  for (const s of list) {
    if (!s.seen) continue;
    const material = (s.material in M ? s.material : "stone") as keyof Palette;
    const key = `${Math.floor(s.x / tile)},${Math.floor(s.z / tile)},${material}`;
    if (!groups.has(key)) groups.set(key, { material, parts: [] });
    groups.get(key)!.parts.push(shape(s));
  }
  return [...groups.values()].map(({ material, parts }) => {
    const mesh = new THREE.Mesh(mergeGeometries(parts), M[material]);
    mesh.castShadow = mesh.receiveShadow = true;
    for (const p of parts) p.dispose();
    return mesh;
  });
}
/** The stand-in: a capsule of the hero's size with a nose, so facing can be read. */
export function standIn(height: number, radius: number, coat: THREE.Material, skin: THREE.Material) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(radius, height - radius * 2, 8, 20), coat);
  body.position.y = height / 2;
  const face = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.1, .14, radius * .7), skin);
  face.position.set(0, height - radius, radius * .9);
  for (const m of [body, face]) { m.castShadow = m.receiveShadow = true; group.add(m); }
  return group;
}
