// Stubble and straw on a walkable terrace. Only nearby clumps have individual curved blades.
import * as THREE from "three/webgpu";
import { attribute, color, length, mix, positionLocal, positionWorld, sin, smoothstep, uniform, vec2, vec3 } from "three/tsl";
import type { World } from "../world.ts";
import { one, random, rgb, Shape, type P } from "../town/shape.ts";
import { shapeGeometry } from "./beach.ts";
import { ink, time, unlit } from "./materials.ts";
import { noise } from "./noise.ts";

const ground = (x: number) => 4 + (-x - 20) * .09;
const path = (x: number) => 5 + Math.sin((x + 20) * .28) * 2.7 - Math.max(0, -x - 25) * .44;
const paint = (hex: string) => ({ colour: rgb(hex) });

function straw(s: Shape, x: number, z: number, y: number, w: number, h: number, count: number, seed: number, hollow = false) {
  const r = random(seed), strands = ["#b29858", "#a27b3d", "#d0b574", "#d9c78e", "#67512e"].map(paint);
  const bands = [1, .99, .96, .86, .64, hollow ? .43 : .23];
  const point = (a: number, band: number): P => {
    const a0 = a / 22 * Math.PI * 2, irregular = 1 + Math.sin(a * 7 + band * 2) * .036;
    return [x + Math.cos(a0) * bands[band] * w * irregular, y + h * band / 5, z + Math.sin(a0) * bands[band] * w * irregular];
  };
  for (let i = 0; i < 22; i++) {
    for (let j = 0; j < bands.length - 1; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      s.quad(a, b, c, d, strands[j < 1 ? 4 : i % 4], [a[0] - x, .15, a[2] - z]);
    }
    s.tri(point(i, 5), point(i + 1, 5), [x, y + h * (hollow ? .44 : .96), z], strands[hollow ? 4 : 1], [0, 1, 0]);
  }
  for (let i = 0; i < count; i++) {
    const a = r() * 6.28, t = r() * 4.97, j = Math.floor(t), f = t - j;
    const radius = w * (bands[j] + (bands[j + 1] - bands[j]) * f);
    const cx = x + Math.cos(a) * radius, cz = z + Math.sin(a) * radius, cy = y + h * t / 5;
    const m = .055 + r() * .16, reach = m * (.5 + r()), side = .008 + r() * .011;
    s.tri([cx, cy - m, cz], [cx - Math.sin(a) * side, cy - m * .66, cz + Math.cos(a) * side],
      [cx + Math.cos(a) * reach, cy + m * .43, cz + Math.sin(a) * reach], one(r, strands));
  }
}

function dressing(world: World) {
  const s = new Shape(), r = random(134);
  for (const p of world.area.pieces) {
    const [x, , z] = p.at;
    if (p.material === "haystack") straw(s, x, z, ground(x) - .04, 1.79, 1.76, 2250, 139, true);
    if (p.material !== "meadow-wall") continue;
    for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) {
      const px = x - .88 + k * .5 + (row % 2) * .17 + (r() - .5) * .12;
      s.box([px, ground(px) - .14 + row * .25, z + (r() - .5) * .14], .43 + r() * .12, .22 + r() * .085, .48 + r() * .16,
        (r() - .5) * .38, paint(one(r, ["#777461", "#9c9278", "#a99d82", "#585c4c"])));
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = -29.6 - i % 4 * .59, z = -8.7 - Math.floor(i / 4) * .71 + (r() - .5) * .3;
    straw(s, x, z, ground(x), .25 + r() * .11, .81 + r() * .26, 112, 241 + i);
    const p: P[] = Array.from({ length: 12 }, (_, j) => {
      const a = j / 11 * 6.283;
      return [x + Math.cos(a) * .294, ground(x) + .52, z + Math.sin(a) * .294];
    });
    s.tube(p, .023, .023, 4, paint("#4d4332"));
  }
  const cx = -35.2, cz = 4.2, cy = ground(cx), wood = paint("#62503b"), iron = paint("#2e3027");
  s.box([cx, cy + .5, cz], 2.5, .15, 1.58, 0, wood);
  for (const side of [-1, 1]) {
    s.box([cx, cy + .64, cz + side * .74], 2.5, .34, .12, 0, wood);
    const x = cx - .17, y = cy + .55, z = cz + side * .89;
    const axle: P = [x, y, z];
    const rim = Array.from({ length: 15 }, (_, i): P => [x + Math.cos(i / 14 * 6.283) * .55, y + Math.sin(i / 14 * 6.283) * .55, z]);
    s.tube(rim, .047, .047, 5, iron);
    for (let j = 0; j < 14; j += 2) s.tube([axle, rim[j]], .032, .033, 4, wood);
    s.tube([[cx + .9, cy + .5, cz + side * .44], [cx + 2.75, cy + .25, cz + side * .42]], .052, .036, 5, wood);
  }
  straw(s, cx, cz, cy + .65, .74, .76, 412, 93);
  straw(s, cx - .7, cz, cy + .65, .51, .55, 207, 94);

  const x = -41.6, y = ground(x), z = -9, bark = paint("#4a4635"), cut = paint("#777059");
  const trunk: P[] = [[x, y, z], [x + .24, y + .72, z + .16], [x - .09, y + 1.4, z + .2], [x + .22, y + 2.34, z - .13]];
  s.tube(trunk, .33, .15, 9, bark);
  s.tube([[x + .2, y, z - .09], [x + .45, y + .69, z + .09], [x + .10, y + 1.35, z + .13], [x + .28, y + 2.24, z - .2]], .12, .047, 5, cut);
  const olives = ["#647255", "#879175", "#495f4c", "#acac87"].map(paint);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, length = 1.05 + r() * 1.25, px = x + Math.cos(a) * length, pz = z + Math.sin(a) * length, py = y + 2.4 + r() * 1.18;
    s.tube([trunk[2 + i % 2], [(px + x) / 2, py - .42, (pz + z) / 2], [px, py, pz]], .12, .027, 6, bark);
    for (let j = 0; j < 87; j++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * 1.05, u = px + Math.cos(a) * d, v = pz + Math.sin(a) * d;
      const h = py + (r() - .48) * (1.4 - d), w = .06 + r() * .16;
      s.quad([u - w, h, v], [u, h - w * .3, v - w * .56], [u + w, h + .03, v + .03], [u, h + w * .35, v + w * .55],
        { ...one(r, olives), sway: [.023, .032, .05, .037] }, [0, 1, .4]);
    }
  }
  return s;
}

function bladeClump(near: boolean) {
  const s = new Shape(), r = random(near ? 113 : 181);
  const stem = paint("#b9a667"), blade = paint("#b3a365");
  for (let j = 0; j < (near ? 8 : 5); j++) {
    const a = j * 2.4, dx = Math.cos(a), dz = Math.sin(a), tall = .28 + r() * .42, w = near ? .022 : .019;
    const base: P = [dx * r() * .09, 0, dz * r() * .09];
    const pin = (t: number, k: number): P => [base[0] + dx * t ** 2 * .28 - dz * k * w * (1 - t), t * tall, base[2] + dz * t ** 2 * .28 + dx * k * w * (1 - t)];
    const bends = near ? 3 : 1;
    for (let i = 0; i < bends; i++) {
      const a = i / bends * .8, b = (i + 1) / bends * .8;
      s.quad(pin(a, -1), pin(a, 1), pin(b, 1), pin(b, -1), blade);
    }
    s.tri(pin(.8, -1), pin(.8, 1), pin(1, 0), blade);
    if (near && j % 3 === 0) {
      const v = pin(.91, 0), q = pin(1.2, 0);
      s.tri([v[0] - dz * .014, v[1], v[2] + dx * .014], [v[0] + dz * .014, v[1], v[2] - dx * .014], q, stem);
    }
  }
  return shapeGeometry(s);
}

function verge() {
  const s = new Shape(), r = random(67);
  for (let i = 0; i < 4; i++) straw(s, -3.55 - i * .28, .57 + (i % 2) * .54, 4, .18, .57 + .12 * (i % 3), 72, 961 + i);
  for (let i = 0; i < 100; i++) {
    const x = -3.71 - r() * 2.31, z = .17 + r() * .59, h = .12 + r() * .29;
    s.quad([x, 4.02, z], [x + .021, 4.02, z + .02], [x + .055, 4 + h * .65, z - .018],
      [x + .13, 4 + h, z - .07], { ...paint(one(r, ["#767649", "#aa9e61", "#c1ae75"])), sway: [0, 0, .021, .044] });
  }
  return s;
}

function wildflowers() {
  const s = new Shape(), r = random(1024), stem = paint("#4d5832"), inkCentre = paint("#201b18");
  const reds = ["#a33a32", "#c74d3b", "#d36651", "#8a302b"].map(paint);
  // Poppies follow open soil on the path edge. Thyme fills the sheltered cracks along the wall.
  for (let i = 0; i < 125; i++) {
    const x = -21.5 - r() * 19, z = path(x) + (r() < .62 ? -1 : 1) * (1.15 + r() * 1.6), y = ground(x);
    const h = .27 + r() * .41, a = r() * 6.28, stage = i % 7, w = stage === 0 ? .023 : stage === 1 ? .043 : .06 + r() * .025;
    const top: P = [x + .065, y + h, z + .027];
    s.quad([x, y, z], [x + .013, y, z], [top[0] + .009, top[1], top[2]], top, { ...stem, sway: [0, 0, .054, .054] });
    s.tri([x + .022, y + h * .38, z + .006], [x - .065, y + h * .52, z - .018], [x - .021, y + h * .57, z + .028],
      { ...stem, sway: [.02, .032, .034] });
    for (let j = 0; j < (stage === 1 ? 2 : 4); j++) {
      const t = a + j * Math.PI / 2, tilt = stage === 1 ? -.45 : .31 + r() * .3;
      const edge = (turn: number, size: number, lift: number): P => [top[0] + Math.cos(t + turn) * w * size, top[1] + w * lift, top[2] + Math.sin(t + turn) * w * size];
      const left = edge(-.66, .8, tilt), right = edge(.63, .84, tilt), middle = edge(.07, 1.18, tilt + .18);
      const crease = edge(0, .54, tilt * -.28);
      const dye = stage === 0 ? stem : reds[stage === 1 ? 3 : (i + j) % 3];
      s.tri(top, left, crease, { ...dye, sway: [.054, .07, .064] }, [0, 1, 0]);
      s.tri(left, middle, crease, { ...dye, sway: [.07, .076, .064] }, [0, 1, 0]);
      s.tri(crease, middle, right, { ...dye, sway: [.064, .076, .07] }, [0, 1, 0]);
      s.tri(crease, right, top, { ...dye, sway: [.064, .07, .054] }, [0, 1, 0]);
      s.tri(edge(-.6, .22, .02), edge(0, .28, .06), edge(.61, .21, .02), { ...inkCentre, sway: .054 }, [0, 1, 0]);
    }
  }
  const thyme = ["#6c7252", "#ab8294", "#c5a2af", "#8e738f"].map(paint);
  for (let i = 0; i < 35; i++) {
    const cx = -31 - r() * 17, cz = -13.43 + r() * .68;
    for (let j = 0; j < 8; j++) {
      const a = j * 2.4, d = .04 + r() * .27, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = ground(x);
      const h = .11 + r() * .18, top: P = [x, y + h, z], base: P = [cx, ground(cx), cz];
      s.tri(base, [x + .018, y + .06, z], top, { ...thyme[0], sway: [0, .015, .025] });
      for (let k = 0; k < 3; k++) {
        const t = a + k * 2.4, dx = Math.cos(t) * .029, dz = Math.sin(t) * .029;
        s.tri(top, [x + dx - dz * .45, top[1] + .019, z + dz + dx * .45],
          [x + dx + dz * .45, top[1] + .026, z + dz - dx * .45], { ...thyme[1 + (i + k) % 3], sway: .025 });
      }
    }
  }
  return s;
}

export function createMeadow(world: World) {
  const root = new THREE.Group(), land = world.area.pieces.find(p => p.material === "meadow");
  if (!land) return { root, update() {} };
  const bank = new Shape(), [x, , z] = land.at, [w, , d] = land.size, front = z - w / 2, back = z + w / 2;
  bank.quad([x, ground(x), front], [x - d, ground(x - d), front], [x - d, ground(x - d), back], [x, ground(x), back], paint("#897e4b"), [0, 1, 0]);
  for (const edge of [front, back]) bank.quad([x, -1, edge], [x - d, -1, edge], [x - d, ground(x - d), edge], [x, ground(x), edge], paint("#78684e"), [0, 0, Math.sign(edge - z)]);
  bank.quad([x - d, -1, front], [x - d, -1, back], [x - d, ground(x - d), back], [x - d, ground(x - d), front], paint("#675d46"), [-1, 0, 0]);
  const p = positionWorld, track = p.z.sub(p.x.add(20).mul(.28).sin().mul(2.7).add(5).sub(p.x.add(25).negate().max(0).mul(.44))).abs();
  const stain = noise(p.xz.mul(.35));
  const grass = mix(color("#77784a"), color("#aba16b"), smoothstep(-.36, .32, stain));
  const earthy = mix(grass, color("#bca17a"), smoothstep(1.02, .6, track.add(stain.mul(.4))));
  const groundMesh = new THREE.Mesh(shapeGeometry(bank), ink(mix(attribute("color", "vec3"), earthy, smoothstep(3.95, 4.01, p.y))));
  groundMesh.receiveShadow = true; root.add(groundMesh);
  const objects = ink(attribute("color", "vec3"));
  objects.side = THREE.DoubleSide;
  objects.positionNode = positionLocal.add(vec3(sin(time.mul(1.4).add(positionLocal.z.mul(.45))).mul(attribute("sway", "float")), 0, 0));
  const dressingMesh = new THREE.Mesh(shapeGeometry(dressing(world)), objects);
  dressingMesh.receiveShadow = true;
  dressingMesh.geometry.computeBoundingBox();
  const viewFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const marker = new THREE.Mesh(shapeGeometry(verge()), objects);
  marker.receiveShadow = true;
  root.add(dressingMesh, marker);
  const flowers = new THREE.Mesh(shapeGeometry(wildflowers()), objects);
  flowers.receiveShadow = true; root.add(flowers);
  flowers.geometry.computeBoundingSphere();

  const near = bladeClump(true), far = bladeClump(false), blades = attribute("clump", "vec3"), seed = attribute("variance", "vec2");
  const actors = [world.heroes[0].pos, world.heroes[1].pos, world.dog.pos].map(() => uniform(new THREE.Vector3()));
  const local = positionLocal, scale = seed.y.mul(.7).add(.54);
  const q = local.xz.mul(scale);
  const turn = seed.x.mul(6.28), rotated = vec2(q.x.mul(turn.cos()).sub(q.y.mul(turn.sin())), q.x.mul(turn.sin()).add(q.y.mul(turn.cos())));
  const gust = sin(blades.x.mul(.31).add(blades.z.mul(.23)).sub(time.mul(1.8))).mul(.5).add(.5);
  const flex = local.y.mul(local.y).mul(scale);
  let lean = vec2(gust.mul(.6).add(.15), gust.mul(-.38)).mul(1);
  for (const actor of actors) {
    const delta = blades.sub(actor);
    lean = lean.add(delta.xz.mul(smoothstep(1.12, .18, length(delta)).mul(2.4)));
  }
  const material = unlit(
    mix(color("#343724"), mix(color("#8a894a"), color("#caba7a"), smoothstep(.19, .78, seed.y)),
      smoothstep(.06, .43, local.y)), { side: THREE.DoubleSide });
  material.positionNode = blades.add(vec3(rotated.x.add(lean.x.mul(flex)), local.y.mul(scale), rotated.y.add(lean.y.mul(flex))));
  const chunks: { mesh: THREE.Mesh; simple: THREE.InstancedBufferGeometry; full: THREE.InstancedBufferGeometry; centre: THREE.Vector3 }[] = [];
  const r = random(518);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
    const x0 = x - (i + 1) * d / 2, z0 = front + j * w / 3;
    const points: number[] = [], seeds: number[] = [];
    for (let k = 0; k < 1010; k++) {
      const px = x0 + r() * d / 2, pz = z0 + r() * w / 3;
      if (absPath(px, pz) < .9 || Math.hypot(px + 28, pz + 6) < 1.78 || (pz > -14.4 && pz < -13.6 && px < -30)) continue;
      if (Math.sin(px * .67 + pz * .21) + Math.cos(pz * .71) > 1.3 && r() < .65) continue;
      points.push(px, ground(px) + .008, pz); seeds.push(r(), r());
    }
    const centre = new THREE.Vector3(x0 + d / 4, ground(x0) + .8, z0 + w / 6);
    const scatter = (blade: THREE.BufferGeometry, count: number) => {
      const g = new THREE.InstancedBufferGeometry();
      for (const name of ["position", "normal", "color"]) g.setAttribute(name, blade.attributes[name]);
      g.setAttribute("clump", new THREE.InstancedBufferAttribute(Float32Array.from(points), 3));
      g.setAttribute("variance", new THREE.InstancedBufferAttribute(Float32Array.from(seeds), 2));
      g.instanceCount = Math.ceil(points.length / 3 * count);
      g.boundingSphere = new THREE.Sphere(centre, Math.hypot(d / 4 + 1, w / 6 + 1, 2));
      return g;
    };
    const full = scatter(near, .67), simple = scatter(far, .24), mesh = new THREE.Mesh(simple, material);
    root.add(mesh); chunks.push({ mesh, simple, full, centre });
  }
  return { root, update(camera: THREE.PerspectiveCamera, compiling: boolean) {
    const eye = camera.position;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem);
    dressingMesh.visible = compiling || viewFrustum.intersectsBox(dressingMesh.geometry.boundingBox!);
    flowers.visible = compiling || eye.distanceToSquared(flowers.geometry.boundingSphere!.center) < 35 ** 2;
    for (let i = 0; i < actors.length; i++) {
      const a = i < 2 ? world.heroes[i].pos : world.dog.pos;
      actors[i].value.set(a.x, a.y, a.z);
    }
    for (const { mesh, simple, full, centre } of chunks) {
      const square = eye.distanceToSquared(centre);
      mesh.visible = compiling || square < 36 ** 2;
      mesh.geometry = square < 15 ** 2 ? full : simple;
    }
  } };
}

const absPath = (x: number, z: number) => Math.abs(z - path(x));
