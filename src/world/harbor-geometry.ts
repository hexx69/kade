import * as THREE from "three/webgpu";
import { color, mix, positionWorld, sin, time } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RAPIER, type Physics } from "./physics.ts";
import { harborBridges } from "./harbor-landmarks.ts";
import { harborCrossesLink, harborPromenade, type HarborData, type HarborPoint } from "./harbor-data.ts";

function shape(rings: HarborPoint[][]) {
  const contour = (points: HarborPoint[]) => points.map(([x, z]) => new THREE.Vector2(x, -z));
  const polygon = new THREE.Shape(contour(rings[0]));
  for (const hole of rings.slice(1)) polygon.holes.push(new THREE.Path(contour(hole)));
  return polygon;
}

function masonryTexture(paving = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const courses = paving ? 6 : 8, joints = paving ? 6 : 8;
  const tileWidth = canvas.width / joints, tileHeight = canvas.height / courses;
  g.fillStyle = paving ? "#5c5c5d" : "#98918b";
  g.fillRect(0, 0, 256, 128);
  let seed = 269;
  function random() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (let row = 0; row < courses; row++) for (let column = -1; column < joints; column++) {
    const x = column * tileWidth + (row % 2) * tileWidth / 2, y = row * tileHeight;
    const shade = Math.round(142 + random() * 70);
    g.fillStyle = `rgb(${shade},${shade},${shade})`;
    if (paving) {
      g.beginPath(); g.roundRect(x + 1.5, y + 1.5, tileWidth - 3, tileHeight - 3, 3); g.fill();
    } else g.fillRect(x + 1, y + 1, tileWidth - 2, tileHeight - 2);
    g.fillStyle = "#140a0826";
    g.fillRect(x + 2, y + tileHeight - 4, tileWidth - 4, 2);
  }
  for (let i = 0; i < 3600; i++) {
    g.fillStyle = i % 2 ? "#ffffff18" : "#34251f24";
    g.fillRect(random() * 256, random() * 128, 1 + random() * 3, 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(paving ? .57 : .52, paving ? .83 : 1.43);
  map.anisotropy = 8;
  return map;
}

function batch(group: THREE.Group, material: THREE.Material, matrices: THREE.Matrix4[], shadow = false) {
  if (!matrices.length) return;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.computeBoundingSphere();
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function createHarborGeometry(data: HarborData, scene: THREE.Scene, physics: Physics, night = false) {
  const group = new THREE.Group();
  scene.add(group);
  const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .91 });
  const ground = material(0x9a9083), paving = material(0x625c57), asphalt = material(0x48484a);
  const verge = material(0x646a4d), stone = material(0xa59077), iron = material(0x2d3a40);
  const roof = material(0x626364), blue = material(0x587183), darkBlue = material(0x334b60);
  const brick = masonryTexture();
  const cobbles = new THREE.MeshStandardMaterial({ color: 0xa4a19d, map: masonryTexture(true), roughness: .88 });
  const walls = [0xab786d, 0xb59074, 0x9b6661, 0xa18272].map(color =>
    new THREE.MeshStandardMaterial({ color, map: brick, roughness: .97 }));
  const panes = new THREE.MeshStandardMaterial({ color: 0x34464d, roughness: .34, metalness: .31 });
  const lit = new THREE.MeshStandardMaterial({ color: 0xbda080, roughness: .5,
    emissive: night ? 0xffab54 : 0x28120a, emissiveIntensity: night ? 1.1 : .16 });
  const wood = material(0x756052);
  const water = new THREE.MeshStandardNodeMaterial({ roughness: .48, metalness: .18 });
  const wave = sin(positionWorld.z.mul(2.6).add(sin(positionWorld.x.mul(.19)).mul(2.3)).add(time.mul(1.4)))
    .mul(sin(positionWorld.z.mul(.58).add(positionWorld.x.mul(.21)).sub(time.mul(.6))))
    .mul(.34).add(.54);
  water.colorNode = mix(color(night ? "#1b354f" : "#416373"), color(night ? "#223f59" : "#557a83"), wave);
  const [x0, z0, x1, z1] = data.bounds;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2700, 2400).rotateX(-Math.PI / 2), water);
  sea.position.set(390, -2.2, -370);
  group.add(sea);

  function slab(rings: HarborPoint[][], mat: THREE.Material, y: number) {
    const geo = new THREE.ShapeGeometry(shape(rings)).rotateX(-Math.PI / 2).translate(0, y, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    return geo;
  }
  const deck = slab([data.land], ground, .065);
  const positions = Float32Array.from(deck.getAttribute("position").array);
  const indices = Uint32Array.from(deck.index!.array);
  const fixed = physics as Physics & { world: RAPIER.World; fixed: RAPIER.RigidBody };
  fixed.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), fixed.fixed);
  for (const paved of [false, true]) {
    const roadMeshes = data.roads.filter(road => {
      const sampled = road.rings[0];
      return paved === sampled.some(([x, z]) => x > 312 && x < 665 && z > 254 && z < 402);
    }).map(road => new THREE.ShapeGeometry(shape(road.rings)).rotateX(-Math.PI / 2).translate(0, .083, 0));
    if (!roadMeshes.length) continue;
    const road = new THREE.Mesh(mergeGeometries(roadMeshes), paved ? cobbles : asphalt);
    road.receiveShadow = true;
    group.add(road);
    for (const mesh of roadMeshes) mesh.dispose();
  }
  const pocket: HarborPoint[] = [[530, 250], [567, 246], [591, 228], [616, 218], [640, 200],
    [646, 166], [632, 154], [608, 146], [594, 157], [572, 198], [552, 214], [540, 238]];
  slab([pocket], verge, .087);
  const promenade = harborPromenade(data.links);
  if (promenade) slab([promenade], cobbles, .087);

  for (const [x, z, hx, hz] of [[x0 - 1, (z0 + z1) / 2, 1, (z1 - z0) / 2],
    [x1 + 1, (z0 + z1) / 2, 1, (z1 - z0) / 2], [(x0 + x1) / 2, z1 + 1, (x1 - x0) / 2, 1]]) {
    physics.box(x, 2.4, z, hx, 2.4, hz);
  }
  const sills: THREE.Matrix4[] = [], windows: THREE.Matrix4[] = [], glowing: THREE.Matrix4[] = [];
  const curb: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [], woodwork: THREE.Matrix4[] = [];
  const planters: THREE.Matrix4[] = [], canopies: THREE.Matrix4[] = [];
  const pier: THREE.Matrix4[] = [], steel: THREE.Matrix4[] = [], truss: THREE.Matrix4[] = [];
  const warehouseTrim: THREE.Matrix4[] = [], bridgeBraces: THREE.Matrix4[] = [];
  const object = new THREE.Object3D();
  function box(list: THREE.Matrix4[], x: number, y: number, z: number,
    w: number, h: number, d: number, yaw = 0) {
    object.position.set(x, y, z);
    object.rotation.set(0, yaw, 0);
    object.scale.set(w, h, d);
    object.updateMatrix();
    list.push(object.matrix.clone());
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function beam(list: THREE.Matrix4[], ax: number, ay: number, az: number,
    bx: number, by: number, bz: number, size: number, thickness = size) {
    a.set(ax, ay, az); b.set(bx, by, bz);
    object.position.copy(a).lerp(b, .5);
    b.sub(a);
    object.scale.set(size, b.length(), thickness);
    object.quaternion.setFromUnitVectors(up, b.normalize());
    object.updateMatrix();
    list.push(object.matrix.clone());
  }
  for (const coast of data.shore) for (let i = 1; i < coast.length; i++) {
    const [ax, az] = coast[i - 1], [bx, bz] = coast[i], L = Math.hypot(bx - ax, bz - az);
    if (L < .12) continue;
    const x = (ax + bx) / 2, z = (az + bz) / 2, yaw = -Math.atan2(bz - az, bx - ax);
    box(pier, x, -1.15, z, L + .12, 2.5, .28, yaw);
    physics.box(x, 1.85, z, L / 2 + .09, 1.9, .12, yaw);
    if (L < 1) continue;
    for (const y of [.4, 1.07]) box(rails, x, y, z, L, .053, .07, yaw);
    const posts = Math.ceil(L / 2.55);
    for (let j = 0; j < posts; j++) {
      const t = j / posts;
      box(rails, ax + (bx - ax) * t, .57, az + (bz - az) * t, .08, 1.04, .08);
    }
  }
  function frontage(points: HarborPoint[]) {
    let doubledArea = 0;
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i], [u, v] = points[(i + 1) % points.length];
      doubledArea += x * v - z * u;
    }
    return Math.sign(doubledArea) || 1;
  }
  for (const poly of data.roads) for (const ring of poly.rings) {
    const side = frontage(ring);
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 5 || length > 100 || Math.abs(ax - x0) < .1 && Math.abs(bx - x0) < .1) continue;
      if (harborCrossesLink(data.links, ring[i], ring[(i + 1) % ring.length])) continue;
      const ux = (bx - ax) / length, uz = (bz - az) / length;
      const x = (ax + bx) / 2 + uz * side * .72, z = (az + bz) / 2 - ux * side * .72;
      const yaw = -Math.atan2(uz, ux);
      box(curb, x, .111, z, length, .096, 1.46, yaw);
      physics.box(x, .085, z, length / 2, .06, .73, yaw);
    }
  }

  for (const [index, building] of data.buildings.entries()) {
    const height = Math.max(3, Math.min(building.height ?? 15, 125));
    const mesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape(building.rings), { depth: height, bevelEnabled: false }),
      [roof, walls[index % walls.length]],
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = .065;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const outline = building.rings[0], side = frontage(outline);
    for (let i = 0; i < outline.length; i++) {
      const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length];
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      if (length < .18) continue;
      const yaw = -Math.atan2(dz, dx), nx = dz / length * side, nz = -dx / length * side;
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      physics.box(x, height / 2, z, length / 2 + .06, height / 2, .12, yaw);
      if (length < 3) continue;
      const count = Math.max(1, Math.round(length / (2.9 + (index % 3) * .39)));
      const floors = Math.min(12, Math.max(1, Math.round((height - .65) / 3.65)));
      const rise = (height - 1.15) / floors;
      box(sills, x + nx * .09, height - .36, z + nz * .09, length, .23, .31, yaw);
      box(sills, x + nx * .085, Math.min(3.8, rise + .22), z + nz * .085, length, .23, .31, yaw);
      const loadingFace = building.id === "521929" && nz < -.92 && length > 24;
      for (let n = 0; n < count; n++) for (let f = 0; f < floors; f++) {
        const t = (n + .5) / count, door = f === 0 && n % 7 === index % 7;
        const px = ax + dx * t, pz = az + dz * t, bay = length / count, y = f * rise + (door ? rise * .43 : rise * .55);
        const w = Math.min(door ? 2.95 : 1.98, bay * .73), h = rise * (door ? .82 : .61);
        if (loadingFace && f === 0) {
          const opening = bay * .79, spring = 2.25, radius = opening / 2;
          const ox = px + nx * .16, oz = pz + nz * .16;
          const ux = dx / length, uz = dz / length;
          box(n % 3 ? glowing : windows, ox, 1.34, oz, opening, 2.56, .23, yaw);
          box(woodwork, ox + nx * .18, 1.26, oz + nz * .18, .1, 2.43, .09, yaw);
          box(sills, ox + nx * .18, 2.23, oz + nz * .18, opening, .12, .12, yaw);
          for (const side of [-1, 1]) {
            box(warehouseTrim, ox + ux * side * radius, 1.18, oz + uz * side * radius, .21, 2.25, .34, yaw);
          }
          for (let segment = 0; segment < 8; segment++) {
            const a0 = segment * Math.PI / 8, a1 = (segment + 1) * Math.PI / 8;
            const u = Math.cos(a0) * radius, v = Math.cos(a1) * radius;
            beam(warehouseTrim, ox + u * ux, spring + Math.sin(a0) * .75, oz + u * uz,
              ox + v * ux, spring + Math.sin(a1) * .75, oz + v * uz, .19, .3);
          }
          box(sills, ox, .19, oz, opening + .3, .24, .54, yaw);
          continue;
        }
        box((n * 3 + f * 13 + index) % 19 === 3 ? glowing : windows,
          px + nx * .08, y + .065, pz + nz * .08, w, h, .19, yaw);
        box(sills, px + nx * .09, y + h / 2 + .06, pz + nz * .09, w + .26, .15, .24, yaw);
        if (door) {
          if ((n + index * 3) % 5 === 0) {
            box(canopies, px + nx * .41, y + h * .51, pz + nz * .41, w + .6, .22, .85, yaw);
            box(rails, px + nx * .09, y + h * .32, pz + nz * .09, w + .2, .05, .22, yaw);
          }
          box(woodwork, px + nx * .19, y - h * .12, pz + nz * .19, w * .7, h * .77, .06, yaw);
        } else {
          box(sills, px + nx * .1, y - h / 2, pz + nz * .1, w + .28, .12, .28, yaw);
          box(rails, px + nx * .19, y, pz + nz * .19, .05, h, .045, yaw);
          box(rails, px + nx * .19, y + h * .23, pz + nz * .19, w, .05, .045, yaw);
        }
      }
    }
  }

  // The bridge runs north-west over the water. Two blue steel portal towers
  // and the suspended side trusses form the sightline looking up Washington.
  const bridge = ({ x: originX, z: originZ, yaw, deck: deckY, tower, width, steel: tint }: typeof harborBridges[number]) => {
    const ux = Math.sin(yaw), uz = Math.cos(yaw);
    const px = Math.cos(yaw), pz = -Math.sin(yaw);
    const deckSpan = 910;
    const parts = tint ? steel : pier, bars = tint ? truss : steel;
    const x = (t: number, s: number) => originX + t * ux + s * px;
    const z = (t: number, s: number) => originZ + t * uz + s * pz;
    box(bars, x(-270, 0), deckY, z(-270, 0), width, 2.8, deckSpan, yaw);
    for (const t of [0, -438]) {
      for (const s of [-width / 2, width / 2]) {
        box(parts, x(t, s), (tower - 3) / 2, z(t, s), tint ? 4.1 : 8, tower + 5, tint ? 6 : 13, yaw);
        if (tint) {
          box(pier, x(t, s), 4, z(t, s), 7.8, 12, 10, yaw);
          for (const side of [-1, 1]) beam(parts, x(t, s), tower - 8, z(t, s),
            x(t, s + side * 2.8), tower - 15, z(t, s + side * 2.8), .7);
        }
      }
      box(parts, x(t, 0), tower - 1.5, z(t, 0), width + 4, tint ? 3 : 5, tint ? 5 : 13, yaw);
      if (tint) {
        box(parts, x(t, 0), deckY + 8, z(t, 0), width + 3, 1.8, 4, yaw);
        beam(parts, x(t, -width / 2), deckY + 10, z(t, -width / 2),
          x(t, width / 2), tower - 3, z(t, width / 2), .92);
        beam(parts, x(t, width / 2), deckY + 10, z(t, width / 2),
          x(t, -width / 2), tower - 3, z(t, -width / 2), .92);
      } else {
        for (const s of [-4.5, 4.5]) {
          box(parts, x(t, s), (tower + deckY) / 2, z(t, s), 3.2, tower - deckY, 12, yaw);
          beam(parts, x(t, s), tower - 18, z(t, s), x(t, s * .55), tower - 8, z(t, s * .55), 3.2, 11);
        }
      }
    }
    const cable = (t: number) => {
      if (t > 0) return tower - 2 + (deckY + 4 - tower + 2) * Math.min(1, t / 176);
      if (t < -438) return tower - 2 + (deckY + 4 - tower + 2) * Math.min(1, (-438 - t) / 176);
      return deckY + 13 + (tower - deckY - 15) * ((t + 219) / 219) ** 2;
    };
    for (const s of [-width / 2, width / 2]) for (let t = -614; t < 170; t += 8) {
      const p = t + 8, top = cable(t);
      beam(bars, x(t, s), top, z(t, s), x(p, s), cable(p), z(p, s), .5);
      beam(bars, x(t, s), deckY, z(t, s), x(t, s), top, z(t, s), .12);
      if (tint) {
        beam(bridgeBraces, x(t, s), deckY - 1, z(t, s), x(p, s), deckY + 2.8, z(p, s), .23);
        beam(bridgeBraces, x(t, s), deckY + 2.8, z(t, s), x(p, s), deckY - 1, z(p, s), .23);
      } else beam(bars, x(t, s), deckY - 1, z(t, s), x(p, s), deckY + 2.8, z(p, s), .23);
    }
  };
  for (const landmark of harborBridges) bridge(landmark);

  // Park seating is set back from the railing so the ferry approach stays clear.
  for (const [x, z, yaw] of [[147, 351, -.27], [171, 357, -.1], [418, 241, -.58], [466, 249, -.23], [577, 217, -.55]]) {
    box(woodwork, x, .51, z, 1.7, .08, .48, yaw);
    box(woodwork, x, .84, z + .22, 1.7, .21, .08, yaw);
    for (const s of [-.67, .67]) box(rails, x + s, .28, z, .08, .49, .43, yaw);
  }
  for (const [x, z] of [[146, 360], [202, 350], [324, 310], [410, 311], [491, 318], [556, 317],
    [642, 319], [645, 370], [655, 291], [660, 245], [562, 256], [402, 241], [463, 243], [499, 244], [534, 245]]) {
    box(rails, x, 2.4, z, .13, 4.65, .13);
    box(glowing, x, 4.66, z, .35, .16, .36);
    if (night) {
      const pool = new THREE.PointLight(0xffc58a, 44, 16, 2);
      pool.position.set(x, 4.47, z);
      group.add(pool);
    }
  }
  const foliage = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), material(0x657249), 40);
  let crowns = 0;
  for (const [i, [x, z]] of [[641, 362], [658, 349], [644, 336], [645, 296], [664, 273],
    [584, 235], [595, 222], [625, 213], [617, 177], [475, 253], [162, 353], [188, 353], [127, 346]].entries()) {
    const h = 3.3 + (i % 4) * .52;
    box(planters, x, .12, z, 1.12, .19, 1.12);
    beam(woodwork, x, .14, z, x + .1, h, z + .08, .14);
    for (let j = 0; j < 3; j++) {
      const s = .79 + ((i * 5 + j * 9) % 7) * .1;
      object.position.set(x + (j - 1) * .65, h - .28 + j * .47, z + (j % 2 ? .41 : -.35));
      object.rotation.set(j * .63, i * 2, i * .13);
      object.scale.set(s * 1.33, s * 1.47, s * 1.2);
      object.updateMatrix();
      foliage.setMatrixAt(crowns++, object.matrix);
      foliage.setColorAt(crowns - 1, new THREE.Color(j === 2 ? 0xd1b873 : 0xc9dba8));
    }
    physics.box(x, 1.1, z, .16, 1.1, .16);
  }
  foliage.count = crowns;
  foliage.castShadow = foliage.receiveShadow = true;
  foliage.computeBoundingSphere();
  group.add(foliage);
  for (const z of [277, 312, 350, 376]) {
    const x = 650 + (391 - z) * .052;
    box(pier, x - 5.7, .4, z, .54, .77, .56);
    box(pier, x + 5.7, .4, z + 3.2, .56, .77, .56);
  }
  batch(group, paving, curb);
  batch(group, material(0x435750), canopies);
  batch(group, material(0x545048), planters);
  batch(group, stone, pier, true);
  batch(group, blue, steel, true);
  batch(group, darkBlue, truss);
  batch(group, stone, sills);
  batch(group, panes, windows);
  batch(group, lit, glowing);
  batch(group, iron, rails);
  batch(group, wood, woodwork);

  const warehouseDetail = new THREE.Group(), bridgeDetail = new THREE.Group();
  group.add(warehouseDetail, bridgeDetail);
  batch(warehouseDetail, stone, warehouseTrim);
  batch(bridgeDetail, darkBlue, bridgeBraces);

  // A small East River workboat and wake sit outside the walking bounds.
  const boat = new THREE.Group();
  const hull: THREE.Matrix4[] = [], cabin: THREE.Matrix4[] = [], cabinGlass: THREE.Matrix4[] = [];
  box(hull, -.75, .45, 0, 12.4, 1.15, 3.6);
  for (const side of [-1, 1]) box(hull, 5.9, .45, side * .91, 3.1, 1.15, 1.65, -side * .34);
  box(cabin, -.25, 1.65, 0, 5.65, 1.6, 2.9);
  box(cabin, -.25, 2.51, 0, 6.1, .19, 3.2);
  box(hull, -.88, 3.0, 0, .14, 1.02, .14);
  for (const side of [-1, 1]) for (const x of [-2.15, -.7, .75, 2.2]) {
    box(cabinGlass, x, 1.99, side * 1.46, 1.05, .58, .07);
  }
  box(cabinGlass, 2.64, 1.98, 0, .1, .61, 2.3);
  batch(boat, darkBlue, hull);
  batch(boat, stone, cabin);
  batch(boat, lit, cabinGlass);
  const wake: THREE.Matrix4[] = [];
  for (const side of [-1, 1]) {
    beam(wake, -6, .045, side * .9, -19, .045, side * 4.4, .13, .035);
  }
  batch(boat, blue, wake);
  group.add(boat);

  const skyline: THREE.Matrix4[] = [];
  for (let i = 0; i < 48; i++) {
    const h = 15 + Math.sin(i * 71 + .2) ** 2 * 112 + (i === 22 ? 106 : 0);
    box(skyline, -760 + i * 32, h / 2 - 5, -710 + Math.sin(i * 32) * 115, 19 + i % 4 * 5, h, 24);
  }
  batch(group, material(0x788593), skyline);
  return {
    update(elapsed: number, x: number, z: number) {
      warehouseDetail.visible = (x - 480) ** 2 + (z - 253) ** 2 < 155 ** 2;
      bridgeDetail.visible = (x - harborBridges[0].x) ** 2 + (z - harborBridges[0].z) ** 2 < 285 ** 2;
      // Turn on a continuous offshore loop so the vessel does not jump at a route endpoint.
      const angle = elapsed * .046;
      boat.position.set(465 + Math.sin(angle) * 81, -2.18 + Math.sin(elapsed * 1.6) * .065, 171 + Math.cos(angle) * 17);
      boat.rotation.y = Math.atan2(17 * Math.sin(angle), 81 * Math.cos(angle));
    },
  };
}
