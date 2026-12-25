// Sand and the drift line where the working harbour meets the water.
import * as THREE from "three/webgpu";
import { abs, attribute, color, fract, mix, positionLocal, positionWorld, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { World } from "../world.ts";
import { SEA } from "../swim.ts";
import { beachHeight, beachSurface } from "../physics.ts";
import { random, rgb, one, Shape, type P } from "../town/shape.ts";
import { noise } from "./noise.ts";
import { ink, time, unlit } from "./materials.ts";

export function shapeGeometry(s: Shape) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(s.color, 3));
  g.setAttribute("sway", new THREE.Float32BufferAttribute(s.sway, 1));
  return g;
}
const tint = (hex: string) => ({ colour: rgb(hex) });

function shoreDressing(x: number, z: number, w: number, d: number, ground: (x: number, z: number) => number) {
  const s = new Shape(), r = random(81);
  for (let i = 0; i < 140; i++) {
    const px = x + (r() - .5) * (w - 1), pz = z + d * .70 + Math.sin(px * .45) * .6 + (r() - .5) * 2;
    const y = ground(px, pz) + .018, a = r() * 6.28, size = .035 + r() ** 2 * .13;
    if (i % 3) {
      const pale = tint(one(r, ["#d8c3a3", "#e6d5b7", "#a49581"]));
      const apex: P = [px + size * .25, y + size * .55, pz];
      for (let rib = 0; rib < 5; rib++) {
        const p = (k: number): P => [px + Math.cos(a + k * .46) * size, y, pz + Math.sin(a + k * .46) * size];
        s.tri(apex, p(rib), p(rib + 1), rib % 2 ? pale : tint("#8d7d68"), [0, 1, 0]);
      }
    } else {
      const weed = tint(one(r, ["#333924", "#535232", "#6e6941"]));
      for (let j = 0; j < 4; j++) {
        const dx = Math.cos(a + j) * size * 2.4, dz = Math.sin(a + j) * size * 1.4;
        s.quad([px, y, pz], [px + .03, y, pz - .024], [px + dx * .6, y + .06, pz + dz * .65], [px + dx, ground(px + dx, pz + dz) + .025, pz + dz], weed, [0, 1, 0]);
      }
    }
  }
  for (const [dx, dz, len] of [[-9, 14.5, 1.7], [7, 15, 2.6], [12.5, 13.7, 1.3]]) {
    const px = x + dx, pz = z + dz, y = ground(px, pz) + .06;
    const bark = tint("#554232");
    s.tube([[px - len / 2, y, pz - .04], [px - .35, y + .1, pz + .1], [px + len / 2, y + .12, pz - .14]], .095, .047, 6, bark);
    s.tube([[px - .22, y + .08, pz + .08], [px + .1, y + .19, pz + .41], [px + .28, y + .25, pz + .53]], .05, .012, 5, tint("#7c6249"));
  }
  // Squill springs from the dry seam above the last wash.
  for (let i = 0; i < 22; i++) {
    const x = 15.8 + r() * 4.6, z = -31.5 + r() * 1.08, y = ground(x, z);
    const tall = .16 + r() * .31, stem = tint("#566549");
    s.tri([x, y, z], [x + .014, y, z], [x + .029, y + tall, z], stem);
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4, y0 = y + tall - .018 * k, dx = Math.cos(a) * .042, dz = Math.sin(a) * .042;
      s.tri([x + .027, y0, z], [x + dx, y0 - .018, z + dz], [x + dx - dz * .38, y0 + .011, z + dz + dx * .38],
        tint(k % 2 ? "#7c839f" : "#a0a3c0"));
    }
  }
  // The net is stretched across two stakes beside the beached boat.
  const nx = 9.7, nz = -33.55, rope = tint("#6b6548");
  for (const dx of [0, 2.15]) s.tube([[nx + dx, ground(nx, nz), nz], [nx + dx, ground(nx, nz) + .85, nz]], .065, .048, 6, tint("#514236"));
  const net = (u: number, v: number): P => [nx + 2.15 * u, ground(nx, nz) + .74 - Math.sin(u * Math.PI) * .28 - v * .36, nz + v * .55];
  for (let i = 0; i <= 12; i++) s.tube([net(i / 12, 0), net(i / 12, 1)], .009, .009, 3, rope);
  for (let i = 0; i <= 5; i++) s.tube(Array.from({ length: 9 }, (_, k) => net(k / 8, i / 5)), .009, .009, 3, rope);
  return s;
}

export async function createBeach(world: World, bytes: ArrayBuffer) {
  const root = new THREE.Group();
  const bay = world.area.pieces.find(p => p.material === "beach");
  if (!bay) return { root, update() {} };
  const [x, y, z] = bay.at, [w, h, d] = bay.size;
  const ground = (px: number, pz: number) => beachHeight(x - w / 2, x + w / 2, z, z + d, y, y + h, px, pz);
  const surface = beachSurface(x, y, z, w, h, d), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(surface.vertices, 3));
  g.setIndex(new THREE.BufferAttribute(surface.indices, 1));
  g.computeVertexNormals();
  const image = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
  const scan = new THREE.Texture(image);
  scan.wrapS = scan.wrapT = THREE.RepeatWrapping; scan.needsUpdate = true;
  const p = positionWorld, q = p.xz, ripple = noise(q.mul(.33));
  const wet = smoothstep(SEA + .08, SEA + .37, p.y.add(ripple.mul(.095)));
  const base = mix(color("#556c59"), color("#9e8461"), smoothstep(SEA - .9, SEA + .03, p.y));
  let sandColour = mix(base, color("#d6bd8b"), wet);
  const tide = p.y.sub(SEA).sub(sin(time.mul(1.4).add(p.x.mul(.53))).mul(.16));
  const foam = smoothstep(.05, .014, abs(tide)).mul(smoothstep(-.2, .25, noise(q.mul(2.15))));
  sandColour = mix(sandColour, color("#d5decc"), foam);
  const ridged = texture(scan, q.mul(vec2(.43, .65)).add(vec2(ripple.mul(.1), 0))).r;
  const sand = new THREE.Mesh(g, ink(sandColour, ridged.mul(.64).add(.36) as Parameters<typeof ink>[1]));
  sand.position.y = .008; sand.receiveShadow = true;
  root.add(sand);

  const detail = new THREE.Mesh(shapeGeometry(shoreDressing(x, z, w, d, ground)), ink(attribute("color", "vec3")));
  detail.receiveShadow = true;
  root.add(detail);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), unlit(
    mix(color("#203b36"), color("#5b7763"), smoothstep(.75, .94, fract(q.y.mul(.42).add(q.x.mul(.21)).add(ripple.mul(2)).add(time.mul(.14)))))));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -8.2, -33);
  root.add(floor);
  const seaLife = underwater();
  root.add(seaLife.root);

  const sole = new THREE.CircleGeometry(1, 9);
  sole.rotateX(-Math.PI / 2);
  const prints = new THREE.InstancedMesh(sole, unlit(color("#715e47")), 32);
  prints.count = 0; prints.frustumCulled = false; root.add(prints);
  const stamp = new THREE.Object3D(), records = Array.from({ length: 32 }, () => ({ x: 0, z: 0, yaw: 0, since: -30 }));
  const foot = world.heroes.map(() => ({ x: 0, z: 0, left: false }));
  let cursor = 0;
  const bayCentre = new THREE.Vector3(x, y + h / 2, z + d / 2);
  return { root, update(camera: THREE.PerspectiveCamera, now: number, compiling: boolean) {
    const submerged = camera.position.y < SEA - .09;
    floor.visible = compiling || submerged;
    const beachDistance = camera.position.distanceToSquared(bayCentre);
    detail.visible = compiling || beachDistance < 62 ** 2;
    detail.castShadow = beachDistance < 23 ** 2;
    seaLife.update(now, submerged, camera.position, compiling);
    for (let i = 0; i < foot.length; i++) {
      const h = world.heroes[i], f = foot[i], p = h.pos;
      if (!h.grounded || !h.water.wet || p.z < z || p.z >= z + d || Math.abs(p.x - x) > w / 2
          || Math.abs(ground(p.x, p.z) - p.y) > .14 || h.anim.speed < .4 || Math.hypot(f.x - p.x, f.z - p.z) < .48) continue;
      f.x = p.x; f.z = p.z; f.left = !f.left;
      const mark = records[cursor++ % records.length], side = f.left ? .11 : -.11;
      mark.x = p.x + Math.cos(h.yaw) * side; mark.z = p.z - Math.sin(h.yaw) * side;
      mark.yaw = h.yaw; mark.since = now;
    }
    let count = 0;
    for (const m of records) {
      const age = now - m.since;
      if (age < 0 || age >= 13) continue;
      stamp.position.set(m.x, ground(m.x, m.z) + .027, m.z);
      stamp.rotation.set(Math.atan(h / d) * -1, m.yaw, 0, "XYZ");
      stamp.scale.set(.052, 1, .127).multiplyScalar(Math.min(1, (13 - age) / 3));
      stamp.updateMatrix(); prints.setMatrixAt(count++, stamp.matrix);
    }
    prints.count = count; prints.visible = count > 0;
    if (count) prints.instanceMatrix.needsUpdate = true;
  } };
}

function underwater() {
  const root = new THREE.Group(), s = new Shape(), r = random(30);
  // Weed anchors on the seabed and across the last metres of the beach slope.
  for (let i = 0; i < 80; i++) {
    const x = -23 + r() * 67, z = -35 - r() * 35;
    const y = x > 3.4 && x < 40.3 && z > -50 ? (z + 50) * .17 - 3.4 : -8.18;
    if (y > -1.9) continue;
    const rock = tint(one(r, ["#284b48", "#45635a", "#132e2c"])), a = .18 + r() ** 2 * .65;
    const p: P = [x - a, y, z - a * .6], q: P = [x + a, y, z - a * .3], top: P = [x + .14, y + a * .63, z];
    s.tri(p, q, top, rock); s.tri(q, [x, y, z + a], top, tint("#5b7766")); s.tri([x, y, z + a], p, top, rock);
    for (let j = 0; j < 5; j++) {
      const b = x + (r() - .5) * a, long = .24 + r() * .86;
      s.quad([b, y, z], [b + .07, y, z], [b + .19, y + long * .58, z + .09], [b + .26, y + long, z + .18], { ...tint("#294d38"), sway: [0, 0, .1, .22] });
    }
  }
  const weed = unlit(attribute("color", "vec3"), { side: THREE.DoubleSide });
  const strength = attribute("sway", "float");
  // Displace only the tips, using the same time source as the surface.
  const mesh = new THREE.Mesh(shapeGeometry(s), weed);
  weed.positionNode = positionLocal.add(vec3(sin(time.mul(1.5).add(positionLocal.z)).mul(strength), 0, sin(time.add(positionLocal.x)).mul(strength).mul(.45)));
  root.add(mesh);
  const fish = new Shape();
  fish.tri([-.18, 0, 0], [.04, .095, 0], [.22, 0, 0], tint("#9ba885"));
  fish.tri([-.18, 0, 0], [.22, 0, 0], [.025, -.067, .01], tint("#425b51"));
  fish.tri([-.12, 0, 0], [-.29, .086, 0], [-.282, -.075, .02], tint("#5d7866"));
  const shoal = new THREE.InstancedMesh(shapeGeometry(fish), unlit(attribute("color", "vec3"), { side: THREE.DoubleSide }), 14);
  shoal.frustumCulled = false; root.add(shoal);
  const marker = new THREE.Object3D();
  return { root, update(now: number, submerged: boolean, eye: THREE.Vector3, compiling: boolean) {
    root.visible = compiling || (submerged && eye.z < -23 && eye.z > -78);
    if (!root.visible) return;
    for (let i = 0; i < shoal.count; i++) {
      const a = now * .29 + i * .105, lane = 3.9 + (i % 4) * .31;
      const offshore = i >= 7;
      marker.position.set((offshore ? 14.9 : 17) + Math.cos(a) * lane, (offshore ? -4.65 : -2.32) + Math.sin(a * 1.3 + i) * .36,
        (offshore ? -59.3 : -48) + Math.sin(a) * lane * .8);
      marker.rotation.y = Math.atan2(-Math.cos(a) * .8, -Math.sin(a)) + Math.sin(now * 7 + i) * .11;
      marker.updateMatrix(); shoal.setMatrixAt(i, marker.matrix);
    }
    shoal.instanceMatrix.needsUpdate = true;
  } };
}
