// @ts-nocheck
import * as THREE from "three/webgpu";
import { attribute, positionLocal, sin, vec3 } from "three/tsl";
import { rgb, Shape } from "../town/shape.ts";
import { scrub } from "../town/coast.ts";
import { time, unlit } from "./materials.ts";

/** Rock-cut steps, carpenter's staging and huts fitted to the actual cliff surface. */
export function quarry(shore, wall, relief) {
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const shells = [wall, relief].map((geometry) => new THREE.Mesh(geometry));
  const front = (x, y) => {
    ray.ray.origin.set(x, y, -220);
    return ray.intersectObjects(shells)[0]?.point.z;
  };
  const rock = { colour: rgb("#eee0cd"), tone: "stone" };
  const wood = { colour: rgb("#55402b"), tone: "wood" };
  const cane = { colour: rgb("#96704a"), tone: "wood" };
  const beam = (a, b, radius, paint = wood) => shore.tube([a, b], radius, radius, 4, paint);

  // Switchbacks follow the shallower shoulder beneath the unfinished ear.
  for (const [x, y, count, direction] of [[-21, 17, 25, 1], [-4, 7, 27, -1]]) {
    for (let i = 0; i < count; i++) {
      const stepX = x + direction * i * .63, stepY = y - i * .40;
      const z = front(stepX, stepY);
      if (z !== undefined) shore.box([stepX, stepY, z + .23], .72, .43, 2.1, 0, rock);
    }
  }

  const x = -22.1, floor = 19.2;
  const z = Math.max(...[floor, floor + 4, floor + 7].map((y) => front(x, y) ?? -278)) + .8;
  for (const offset of [-2.6, 2.6]) {
    const a = x + offset;
    beam([a, floor - 2, z + 1.8], [a, floor + 11, z + 1.85], .15);
    beam([a, floor + 1.7, (front(a, floor + 1.7) ?? z - 2) - .6], [a, floor + 5.2, z + 1.8], .16);
  }
  for (const height of [0, 3.7, 7.4]) {
    const y = floor + height;
    shore.box([x, y, z + .6], 6, .20, 2.7, 0, cane);
    beam([x - 2.6, y + .22, z + 1.77], [x + 2.6, y + 3.62, z + 1.77], .08);
    beam([x - 2.9, y + .94, z + 1.85], [x + 2.9, y + .94, z + 1.85], .076);
  }
  for (const dx of [-.52, .52]) beam([x + dx, floor - 3.7, z + 2.63], [x + dx, floor + 8.3, z + 1.88], .087, cane);
  for (let i = 0; i < 28; i++) {
    const y = floor - 3.5 + i * .42, rung = z + 2.61 - i * .026;
    beam([x - .52, y, rung], [x + .52, y, rung], .047, cane);
  }

  for (const [x, y] of [[-67, 8], [-62.6, 8.2], [-11, 8.4]]) {
    const z = front(x, y);
    if (z === undefined) continue;
    shore.box([x, y - .5, z + .1], 3.65, .65, 3.2, 0, rock);
    shore.box([x, y, z + 1], 3.35, 1.85, 2.6, 0, rock);
    shore.box([x, y, z + 2.32], .68, 1.38, .08, 0, wood);
    const a = [x - 1.86, y + 1.8, z + 2.48], b = [x + 1.86, y + 1.8, z + 2.48];
    const ridge = [x, y + 2.59, z + 2.48], back = [x, y + 2.59, z - .55];
    shore.tri(a, b, ridge, rock, [0, 0, 1]);
    shore.quad(a, ridge, back, [a[0], a[1], -.55 + z], cane, [-.4, 1, 0]);
    shore.quad(ridge, b, [b[0], b[1], -.55 + z], back, wood, [.4, 1, 0]);
  }

  for (const [x, y, size] of [[-47, 48, 1.2], [-37, 50, 1.5], [-33, 48.5, .8], [-51.5, 43, 1]]) {
    const z = front(x, y);
    if (z !== undefined) scrub(shore, [x, y, z + .16], size);
  }
}

/** A small flock in one draw, without CPU animation or changes to the companion. */
export function gulls() {
  const mesh = new Shape(), origin = [], phase = [];
  const paint = { colour: rgb("#ddd7bf"), tone: "none" };
  const wingtip = { colour: rgb("#24282a"), tone: "none" };
  const flock = [[-27, 55, -239], [-23, 53, -233], [-18, 55.5, -241], [-24, 58, -247], [-14, 54, -229]];
  for (const [x, y, z] of flock) {
    for (const side of [-1, 1]) {
      mesh.tri([0, 0, .23], [side * .81, .05, -.13], [0, -.04, -.31], paint, [0, 1, 0]);
      mesh.tri([side * .81, .05, -.13], [side * 1.15, .08, -.28], [0, -.04, -.31], wingtip, [0, 1, 0]);
      for (let i = 0; i < 6; i++) {
        origin.push(x, y, z);
        phase.push(x * .34);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.position, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(mesh.color, 3));
  geometry.setAttribute("origin", new THREE.Float32BufferAttribute(origin, 3));
  geometry.setAttribute("phase", new THREE.Float32BufferAttribute(phase, 1));
  const material = unlit(attribute("color", "vec3"), { side: THREE.DoubleSide });
  const p = positionLocal, t = time.mul(.16).add(attribute("phase", "float")), wing = sin(time.mul(5).add(t)).mul(p.x.abs()).mul(.36);
  material.positionNode = attribute("origin", "vec3").add(vec3(p.x.add(sin(t).mul(8)), p.y.add(wing).add(sin(t.mul(1.9)).mul(1.3)),
    p.z.add(t.cos().mul(4))));
  const birds = new THREE.Mesh(geometry, material);
  // The vertex shader translates the flock to the headland.
  birds.frustumCulled = false;
  return birds;
}
