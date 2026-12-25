// The sand surface uses the same wedge as the walking controller.
import * as THREE from "three/webgpu";
import { color, mix, positionWorld, smoothstep } from "three/tsl";
import type { Area } from "../area.ts";
import { SEA } from "../swim.ts";
import { ink, unlit } from "./materials.ts";

export function createBeach(area: Area) {
  const root = new THREE.Group();
  const bay = area.pieces.find(p => p.material === "beach");
  if (!bay) return root;
  const [x, y, z] = bay.at, [w, h, d] = bay.size;
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, (p.getZ(i) / d + .5) * h);
  g.computeVertexNormals();
  const base = mix(color("#646f54"), color("#9e8661"), smoothstep(SEA - .5, SEA + .07, positionWorld.y));
  const sand = new THREE.Mesh(g, ink(mix(base, color("#dfc79a"), smoothstep(SEA + .02, SEA + .4, positionWorld.y))));
  sand.position.set(x, y + .008, z + d / 2); sand.receiveShadow = true;
  root.add(sand);
  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), unlit(color("#263e39")));
  bottom.rotation.x = -Math.PI / 2; bottom.position.set(0, -8.2, -33);
  // Exposed only to the underwater camera.
  bottom.name = "seabed";
  bottom.visible = false;
  root.add(bottom);
  return root;
}
