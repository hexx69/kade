import * as THREE from "three/webgpu";
import { attribute, cameraPosition, float, fract, hash, instanceIndex, mix, mx_noise_float, positionLocal, positionWorld, sin, smoothstep, texture, uniform, uv, vec3 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { lay, plan } from "./city.ts";

type Point = readonly [number, number, number];
type Kind = "wall" | "party" | "alley" | "shutter" | "fence" | "glass" | "pole" | "box" |
  "fireEscape" | "vent" | "door" | "bus" | "corner" | "park" | "stop" | "tree" |
  "gutter" | "drain" | "grate" | "repair" | "lane" | "flock";
export type DirtAnchor = {
  kind: Kind; at: Point; yaw?: number; width?: number; height?: number;
  tint?: Point;
};
type Cable = readonly [Point, Point];
type City = {
  kerbs?: number[][]; trees?: number[][]; holes?: [number, number, number, string][];
  dirtAnchors?: readonly DirtAnchor[]; dirtCables?: readonly Cable[];
};
type Options = {
  scene: THREE.Scene; base: string; city: City; houses?: readonly DirtAnchor[];
  seed: number; night?: { value: number };
};
type Tile = { kind: string; rect: [number, number, number, number]; metres: [number, number]; roughness: number; strength: number; artwork?: number[] };
type Sheet = { file: string; width: number; height: number; items: Record<string, Tile> };
type Entry = { name: string; sheet: number; tile: Tile };
type Mark = { entry: Entry; x: number; y: number; z: number; yaw: number; tilt: number; tint: Point; near: number; horizontal: boolean };

const CELL = 60;
const GROUND = plan.kerb + .004;
const WHITE: Point = [1, 1, 1];
const TURN = Math.PI / 2;
const NO_THREATS: readonly THREE.Vector3[] = [];
const ROAD_MARKS = ["arrow", "bus", "stopText", "only"];

function fromPlan(city: City): DirtAnchor[] {
  const anchors: DirtAnchor[] = [];
  const add = (kind: Kind, x: number, y: number, z: number, yaw = 0) =>
    anchors.push({ kind, at: [x, y, z], yaw });
  if (!city.kerbs?.length) return anchors;
  for (const [ax, az, bx, bz, yaw] of city.kerbs) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    for (let i = 0; i < 2; i++) {
      const t = .06 + i * .88, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      add("corner", x, GROUND, z, yaw);
      add("drain", x + nx * .92, 0, z + nz * .92, yaw);
    }
    for (let t = .25; t <= .76; t += .25) {
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      add("park", x + nx * 1.95, 0, z + nz * 1.95, yaw + TURN);
      add("gutter", x + nx * .94, 0, z + nz * .94, yaw);
    }
  }
  for (const [x, z] of city.trees ?? []) add("tree", x, GROUND + .012, z);
  for (const [a, b, line, dir] of city.holes ?? []) {
    // Chain-link has no continuous projection plane. Keep decals on explicit backing surfaces.
    if ((dir === "s" || dir === "n") && b - a > 3) add("gutter", (a + b) / 2, GROUND, line, dir === "n" ? Math.PI : 0);
  }
  const half = plan.road / 2;
  for (const x of lay.X) for (const z of lay.Z) {
    add("stop", x - half / 2, 0, z - half - 7.4, Math.PI);
    add("stop", x + half + 7.4, 0, z - half / 2, TURN);
    add("repair", x + half + 16, 0, z, TURN);
  }
  return anchors;
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function place(anchors: readonly DirtAnchor[], sheets: Sheet[], rng: () => number) {
  const pool = new Map<string, Entry[]>(), used = new Map<Entry | number, Mark[]>(), marks: Mark[] = [];
  sheets.forEach((sheet, i) => {
    for (const [name, tile] of Object.entries(sheet.items)) {
      const list = pool.get(tile.kind) ?? [];
      if (!list.length) pool.set(tile.kind, list);
      list.push({ name, sheet: i, tile });
    }
  });
  for (const a of anchors) {
    const angle = a.yaw ?? 0, upright = /^(wall|party|alley|shutter|fence|glass|pole|box|fireEscape|vent)$/.test(a.kind);
    const sn = Math.sin(angle), cs = Math.cos(angle);
    function stamp(kind: string, u = 0, v = 0, turn = 0, layer = 0) {
      const source = pool.get(kind);
      if (!source?.length) return;
      const lift = .0045 + layer * .0014;
      const x = a.at[0] + u * cs + (upright ? lift : -v) * sn;
      const y = a.at[1] + (upright ? v : lift);
      const z = a.at[2] - u * sn + (upright ? lift : -v) * cs;
      const start = Math.floor(rng() * source.length);
      for (let i = 0; i < source.length; i++) {
        const entry = source[(start + i) % source.length];
        const [w, h] = entry.tile.metres;
        if (upright && (Math.abs(u) * 2 + w > (a.width ?? Infinity) || Math.abs(v) * 2 + h > (a.height ?? Infinity))) continue;
        const identities = entry.tile.artwork ?? [entry];
        const reach = entry.sheet < 2 ? 86 : 18;
        if (source.length > 1 && identities.some(id => used.get(id)?.some(p => Math.hypot(x - p.x, z - p.z) < reach))) continue;
        const mark = { entry, x, y, z, yaw: angle, tilt: turn, tint: a.tint ?? WHITE, near: Math.max(w, h) >= 1.1 ? 160 : 45, horizontal: !upright };
        for (const id of identities) {
          const prior = used.get(id);
          if (prior) prior.push(mark);
          else used.set(id, [mark]);
        }
        marks.push(mark);
        break;
      }
    }
    switch (a.kind) {
      case "alley": stamp("tag", -.55, .1, -.08); stamp("throw", .38, -.08, .06, 1); stamp("stencil", .85, -.43, .04, 2); break;
      case "party": stamp("ghost", 0, .9); stamp("piece", -.55, -.35, 0, 1); stamp("tag", .63, -.46, -.11, 2); stamp("water", .95, .15, 0, 2); break;
      case "shutter": stamp("buff"); stamp("tag", -.4, .18, .08, 1); stamp("throw", .38, -.18, -.05, 2); break;
      case "wall": stamp("water", -.22, .1); stamp("brick", .52, -.24, 0, 1); break;
      case "fence": stamp("torn", -.58, -.22, -.11, 1); stamp("layered", -.22, -.09, .06, 2); stamp("poster", .36, -.31, -.08, 1); stamp("tag", .63, .31, .04); break;
      case "glass": stamp("notice"); break;
      case "pole": case "box": stamp("sticker", 0, .11, -.19); stamp("sticker", 0, -.10, .13, 1); break;
      case "fireEscape": stamp("rust", -.33); stamp("salt", .28); break;
      case "vent": stamp("soot", 0, .22); break;
      case "door": case "bus": case "corner":
        for (let k = 0; k < 8; k++) stamp("gum", (rng() - .5) * 1.5, (rng() - .5) * .7, rng() * 6);
        if (a.kind !== "corner") stamp("spill", .68, -.2, -.4, 1);
        break;
      case "park": stamp("oil", .38, .4, -.2); break;
      case "stop": stamp("tyre", -.56, .12); stamp("tyre", .59, -.21); stamp("oil", .13, -1.1, .26, 1); break;
      case "tree": stamp("leaves", .76, .12, -.2); stamp("leaves", -.7, -.44, 2.9); break;
      case "gutter": stamp("leaves"); stamp("damp", .85, -.16, .2); break;
      case "drain": case "grate": stamp("drain"); break;
      case "repair": stamp("strip", 0, 0, TURN); stamp("seal", .7, 0, .28, 1); stamp("square", -1.98, -.48, -.04); stamp("manhole", -2.9, 1.1); stamp("utility", -.97, .56, .27, 2); break;
      case "lane": stamp(ROAD_MARKS[Math.floor(rng() * ROAD_MARKS.length)]); break;
    }
  }
  return marks;
}

async function bitmap(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} loading ${url}`);
  return createImageBitmap(await response.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

function decalBatch(sheet: Sheet, map: THREE.Texture, list: Mark[], wet: ReturnType<typeof uniform<"float">>) {
  const g = new THREE.PlaneGeometry(), rect = new Float32Array(list.length * 4), params = new Float32Array(list.length * 4);
  const cell = new Float32Array(list.length * 2), anchor = new Float32Array(list.length * 3), tint = new Float32Array(list.length * 3);
  g.setAttribute("decalRect", new THREE.InstancedBufferAttribute(rect, 4));
  g.setAttribute("decalParams", new THREE.InstancedBufferAttribute(params, 4));
  g.setAttribute("decalCell", new THREE.InstancedBufferAttribute(cell, 2));
  g.setAttribute("decalAnchor", new THREE.InstancedBufferAttribute(anchor, 3));
  g.setAttribute("decalTint", new THREE.InstancedBufferAttribute(tint, 3));
  const m = new THREE.MeshStandardNodeMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const tile = attribute("decalRect", "vec4"), style = attribute("decalParams", "vec4");
  const c = texture(map, tile.xy.add(uv().mul(tile.zw)));
  const distance = attribute("decalAnchor", "vec3").sub(cameraPosition).length();
  const delta = attribute("decalCell", "vec2").sub(cameraPosition.xz).abs().sub(CELL / 2).max(0);
  const inCell = delta.length().lessThan(style.x);
  const visible = inCell.and(distance.lessThan(style.x));
  m.positionNode = positionLocal.mul(visible.select(1, 0));
  const breakup = mx_noise_float(positionWorld.mul(84)).mul(.07).add(.93);
  m.colorNode = c.rgb.mul(attribute("decalTint", "vec3")).mul(breakup);
  m.opacityNode = c.a.mul(style.z).mul(float(1).sub(smoothstep(style.x.mul(.82), style.x, distance)));
  m.roughnessNode = mix(style.y, style.y.mul(.57), wet.mul(style.w));
  const mesh = new THREE.InstancedMesh(g, m, list.length);
  const o = new THREE.Object3D();
  list.forEach((mark, i) => {
    const { tile } = mark.entry, [x, y, w, h] = tile.rect, [width, height] = tile.metres;
    const horizontal = mark.horizontal;
    rect.set([(x + .5) / sheet.width, 1 - (y + h - .5) / sheet.height, (w - 1) / sheet.width, (h - 1) / sheet.height], i * 4);
    params.set([mark.near, tile.roughness, tile.strength, horizontal ? 1 : .32], i * 4);
    cell.set([(Math.floor(mark.x / CELL) + .5) * CELL, (Math.floor(mark.z / CELL) + .5) * CELL], i * 2);
    anchor.set([mark.x, mark.y, mark.z], i * 3);
    tint.set(mark.tint, i * 3);
    o.position.set(mark.x, mark.y, mark.z);
    o.rotation.set(horizontal ? -TURN : 0, mark.yaw, mark.tilt, "YXZ");
    o.scale.set(width, height, 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  mesh.name = `dirt/${sheet.file}`;
  return mesh;
}

function vapour(anchors: readonly DirtAnchor[], clock: ReturnType<typeof uniform<"float">>, rng: () => number) {
  const grates = anchors.filter(a => a.kind === "grate").slice(0, 3);
  if (!grates.length) return;
  const g = new THREE.PlaneGeometry(), data = new Float32Array(grates.length * 16 * 4);
  g.setAttribute("vapour", new THREE.InstancedBufferAttribute(data, 4));
  const a = attribute("vapour", "vec4"), phase = fract(clock.mul(.28).add(a.w));
  const wind = sin(clock.mul(.55).add(a.x)).mul(.32).add(.66);
  const facing = cameraPosition.xz.sub(a.xz).normalize();
  const spread = phase.mul(.56).add(.085), across = positionLocal.x.mul(spread);
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 1, color: 0xbfc6c7 });
  const d = uv().sub(.5).length();
  m.opacityNode = float(.115).mul(float(1).sub(smoothstep(.06, .49, d)))
    .mul(smoothstep(0, .13, phase)).mul(float(1).sub(smoothstep(.44, 1, phase)))
    .mul(mx_noise_float(vec3(uv().mul(6), phase.mul(4))).mul(.46).add(.7));
  m.positionNode = vec3(facing.y.mul(across).add(phase.mul(phase).mul(wind)),
    positionLocal.y.mul(spread).add(phase.mul(1.12).mul(a.w.mul(.65).add(.64))).add(.08), facing.x.negate().mul(across).add(phase.mul(a.w.sub(.4)).mul(.38)));
  const mesh = new THREE.InstancedMesh(g, m, data.length / 4), matrix = new THREE.Matrix4();
  grates.forEach(({ at }, i) => {
    for (let j = 0; j < 16; j++) {
      const id = i * 16 + j, x = at[0] + (rng() - .5) * .34, z = at[2] + (rng() - .5) * .25;
      data.set([x, at[1], z, (j + rng() * .5) / 16], id * 4);
      mesh.setMatrixAt(id, matrix.makeTranslation(x, at[1], z));
    }
  });
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 2;
  mesh.renderOrder = 5;
  mesh.name = "dirt/steam";
  return mesh;
}

function litter(anchors: readonly DirtAnchor[], clock: ReturnType<typeof uniform<"float">>, rng: () => number) {
  const gutters = anchors.filter(a => a.kind === "gutter").slice(0, 5);
  if (!gutters.length) return;
  const g = new THREE.PlaneGeometry(.16, .11, 2, 1).rotateX(-TURN);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .88 });
  const phase = fract(clock.mul(.15).add(hash(instanceIndex)));
  m.positionNode = positionLocal.add(vec3(phase.mul(3).sub(1.5),
    sin(phase.mul(24)).abs().mul(.05).add(sin(positionLocal.x.mul(26).add(clock.mul(12))).mul(.018)),
    sin(phase.mul(7)).mul(.14)));
  m.colorNode = mix(vec3(.43, .38, .25), vec3(.16, .064, .023), hash(instanceIndex));
  const mesh = new THREE.InstancedMesh(g, m, gutters.length * 3), o = new THREE.Object3D();
  for (let i = 0; i < mesh.count; i++) {
    const { at, yaw } = gutters[Math.floor(i / 3)];
    o.position.set(at[0], at[1] + .024 + rng() * .012, at[2] + (rng() - .5) * .26);
    o.rotation.y = yaw ?? 0;
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 1.7;
  mesh.receiveShadow = true;
  mesh.name = "dirt/litter";
  return mesh;
}

type Prop = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardNodeMaterial };

async function prop(path: string): Promise<Prop | undefined> {
  try {
    const gltf = await new GLTFLoader().loadAsync(path);
    let mesh: THREE.Mesh | undefined;
    gltf.scene.traverse(o => { if (o instanceof THREE.Mesh && !mesh) mesh = o; });
    if (!mesh || !(mesh.material instanceof THREE.MeshStandardMaterial)) throw new Error("missing standard mesh");
    const original = mesh.material, g = mesh.geometry;
    const material = new THREE.MeshStandardNodeMaterial({
      map: original.map, normalMap: original.normalMap, color: original.color,
      roughness: .86, side: original.side,
    });
    material.name = path.slice(path.lastIndexOf("/") + 1);
    if (material.map) material.map.name = `dirt/${material.name}/albedo`;
    if (material.normalMap) material.normalMap.name = `dirt/${material.name}/normal`;
    original.dispose();
    return { geometry: g, material };
  } catch (error) {
    console.warn("[dirt] skipping prop", path, error);
  }
}

function pigeons(flocks: readonly DirtAnchor[], clock: ReturnType<typeof uniform<"float">>, rng: () => number, model: Prop) {
  const { geometry: g, material: m } = model;
  const position = g.getAttribute("position"), weights = new Float32Array(position.count * 3);
  for (let k = 0; k < position.count; k++) {
    const x = Math.abs(position.getX(k)), y = position.getY(k), z = position.getZ(k);
    const wing = Math.max(0, (x - .033) * 22) * Number(y > .064 && y < .19 && z < .052);
    const head = Math.min(1, Math.max(0, (y - .185) * 17)) * Number(z > .035);
    const foot = Math.max(0, 1 - y * 29) * Math.sign(position.getX(k));
    weights.set([wing, head, foot], k * 3);
  }
  g.setAttribute("birdMotion", new THREE.BufferAttribute(weights, 3));
  const count = 24, states = new Float32Array(count * 9), flight = new Float32Array(count);
  const flyAttribute = new THREE.InstancedBufferAttribute(flight, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("birdFlight", flyAttribute);
  const flutter = sin(clock.mul(36).add(hash(instanceIndex).mul(7)));
  const motion = attribute("birdMotion", "vec3"), airborne = attribute("birdFlight", "float");
  const peck = sin(clock.mul(4.1).add(hash(instanceIndex).mul(30))).max(0).pow(9).mul(float(1).sub(airborne));
  const step = sin(clock.mul(12).add(hash(instanceIndex).mul(16))).mul(motion.z).mul(float(1).sub(airborne));
  m.positionNode = positionLocal.add(vec3(
    positionLocal.x.sign().mul(motion.x).mul(airborne).mul(.15),
    motion.x.mul(flutter).mul(airborne).mul(.13).sub(motion.y.mul(peck).mul(.089)).add(step.max(0).mul(.014)),
    motion.y.mul(peck).mul(.04).add(step.mul(.026))));
  const mesh = new THREE.InstancedMesh(g, m, count), o = new THREE.Object3D();
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = "dirt/pigeons";
  for (let i = 0; i < count; i++) {
    const { at } = flocks[i % flocks.length], j = i * 9;
    states.set([at[0] + (rng() - .5) * 4.2, at[1], at[2] + (rng() - .5) * 2.8, rng() * 6.28, 0, 0, rng() * 11, 0, 0], j);
  }
  function update(dt: number, eye: THREE.Vector3, threats: readonly THREE.Vector3[]) {
    for (let i = 0; i < count; i++) {
      const j = i * 9, t = states[j + 6] += dt;
      let x = states[j] + Math.sin(t * .6) * .43, z = states[j + 2] + Math.cos(t * .6) * .43;
      let y = states[j + 1], alpha = states[j + 3] - t * .13, f = states[j + 4];
      let nearest = eye, best = (x - eye.x) ** 2 + (z - eye.z) ** 2;
      for (let k = 0; k < threats.length; k++) {
        const p = threats[k], d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < best && Math.abs(y - p.y) < 2.5) { nearest = p; best = d; }
      }
      if (f === 0 && best < 5.1 && Math.abs(y - nearest.y) < 2.5) {
        states[j + 5] = Math.atan2(x - nearest.x, z - nearest.z) + Math.sin(t) * .7;
        states[j + 7] = x; states[j + 8] = z; f = .001;
      }
      if (f > 0) {
        f += dt * .24;
        const cycle = f * 6.283, dx = Math.sin(states[j + 5]), dz = Math.cos(states[j + 5]);
        const lateral = (Math.cos(cycle) - 1) * 1.3, forward = Math.sin(cycle) * 1.4 + f * 2.8;
        const lift = 1 - Math.cos(cycle);
        x = states[j + 7] + dx * forward + dz * lateral;
        z = states[j + 8] + dz * forward - dx * lateral;
        alpha = Math.atan2(dx * (Math.cos(cycle) + .32) - dz * Math.sin(cycle), dz * (Math.cos(cycle) + .32) + dx * Math.sin(cycle));
        y += lift * 1.17;
        if (f >= 1) {
          states[j] = x; states[j + 2] = z; states[j + 3] = alpha;
          f = 0;
        }
      }
      states[j + 4] = f;
      flight[i] = f > 0 ? 1 : 0;
      o.position.set(x, y, z);
      o.rotation.set(f > 0 ? -Math.sin(f * 6.283) * .27 : 0, alpha, f > 0 ? -.22 : 0, "YXZ");
      o.scale.setScalar(best > 85 * 85 ? 0 : .85 + i % 5 * .062);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    flyAttribute.needsUpdate = true;
  }
  update(0, new THREE.Vector3(1e5, 1e5, 1e5), NO_THREATS);
  return { mesh, update };
}

function cableMesh(cables: readonly Cable[], clock: ReturnType<typeof uniform<"float">>) {
  if (!cables.length) return;
  const positions: number[] = [], colors: number[] = [], sway: number[] = [], index: number[] = [];
  function cord(a: Point, b: Point, sag: number, radius: number) {
    const start = positions.length / 3;
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1;
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, bow = Math.sin(t * Math.PI), y = a[1] + (b[1] - a[1]) * t - bow * sag;
      for (let k = 0; k < 5; k++) {
        const angle = k * 6.283185 / 5;
        positions.push(a[0] + dx * t - dz / len * Math.cos(angle) * radius,
          y + Math.sin(angle) * radius, a[2] + dz * t + dx / len * Math.cos(angle) * radius);
        colors.push(.036, .034, .032); sway.push(bow * .12);
        if (i) {
          const before = start + (i - 1) * 5 + k, next = start + (i - 1) * 5 + (k + 1) % 5;
          index.push(before, next, next + 5, before, next + 5, before + 5);
        }
      }
    }
  }
  for (const [a, b] of cables.slice(0, 4)) cord(a, b, .7, .019);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .86 });
  const wind = sin(clock.mul(2.1).add(positionLocal.x.mul(1.3))).mul(attribute("sway", "float"));
  m.positionNode = positionLocal.add(vec3(wind.mul(.023), wind.mul(.013), wind.mul(.065)));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "dirt/cables";
  mesh.receiveShadow = true;
  return mesh;
}

function washing(escapes: readonly DirtAnchor[], clock: ReturnType<typeof uniform<"float">>, model: Prop) {
  const { geometry, material } = model;
  const v = positionLocal.y.mul(-3.2).clamp(0, 1);
  const wind = sin(clock.mul(2).add(positionLocal.x.mul(1.8)).add(hash(instanceIndex).mul(2))).mul(v);
  material.side = THREE.DoubleSide;
  material.positionNode = positionLocal.add(vec3(wind.mul(.012), wind.mul(.017), wind.mul(.073)));
  const mesh = new THREE.InstancedMesh(geometry, material, escapes.length), o = new THREE.Object3D();
  for (const [i, a] of escapes.entries()) {
    const yaw = a.yaw ?? 0;
    o.position.set(a.at[0] + Math.sin(yaw) * .42, a.at[1] + .54, a.at[2] + Math.cos(yaw) * .42);
    o.rotation.y = yaw;
    o.scale.x = Math.min(1, (a.width ?? 1.8) / 1.8);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.receiveShadow = true;
  mesh.name = "dirt/washing";
  return mesh;
}

export async function dirt({ scene, base, city, houses = [], seed, night }: Options) {
  const root = new THREE.Group();
  root.name = "street dirt";
  const clock = uniform(0), wet = uniform(.45), rng = random(seed);
  const anchors = [...(city.dirtAnchors ?? fromPlan(city)), ...houses];
  const meshes: THREE.Mesh[] = [];
  const maps: THREE.Texture<ImageBitmap>[] = [];
  const path = `${base.replace(/\/$/, "")}/dirt/`;
  try {
    const response = await fetch(path + "atlas.json");
    if (!response.ok) throw new Error(`${response.status} loading dirt atlas`);
    const { sheets } = await response.json() as { sheets: Sheet[] };
    const marks = place(anchors, sheets, rng);
    for (const [index, sheet] of sheets.entries()) {
      const list = marks.filter(m => m.entry.sheet === index);
      if (!list.length) continue;
      try {
        const image = await bitmap(path + sheet.file), map = new THREE.Texture(image);
        map.name = `dirt/${sheet.file}`;
        map.colorSpace = THREE.SRGBColorSpace;
        map.flipY = false;
        map.anisotropy = 4;
        map.needsUpdate = true;
        maps.push(map);
        meshes.push(decalBatch(sheet, map, list, wet));
      } catch (error) {
        console.warn("[dirt] skipping sheet", sheet.file, error);
      }
    }
  } catch (error) {
    console.warn("[dirt] decals unavailable", error);
  }
  const flocks = anchors.filter(a => a.kind === "flock").slice(0, 4);
  const escapes = anchors.filter(a => a.kind === "fireEscape").slice(0, 4);
  const [birdModel, clothesModel] = await Promise.all([
    flocks.length ? prop(path + "pigeon-lod.glb") : undefined,
    escapes.length ? prop(path + "washing-lod.glb") : undefined,
  ]);
  const birds = birdModel && pigeons(flocks, clock, rng, birdModel);
  const clothes = clothesModel && washing(escapes, clock, clothesModel);
  const steam = vapour(anchors, clock, rng), paper = litter(anchors, clock, rng);
  const lines = cableMesh(city.dirtCables ?? [], clock);
  if (birds) meshes.push(birds.mesh);
  if (steam) meshes.push(steam);
  if (paper) meshes.push(paper);
  if (lines) meshes.push(lines);
  if (clothes) meshes.push(clothes);
  let triangles = 0, bytes = 0;
  for (const mesh of meshes) {
    root.add(mesh);
    const m = mesh.material as THREE.MeshStandardNodeMaterial;
    for (const map of [m.map, m.normalMap]) if (map && !maps.includes(map as THREE.Texture<ImageBitmap>)) {
      maps.push(map as THREE.Texture<ImageBitmap>);
    }
    const g = mesh.geometry, count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    triangles += (g.index?.count ?? g.getAttribute("position").count) * count / 3;
    bytes += g.index?.array.byteLength ?? 0;
    for (const a of Object.values(g.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength;
    if (mesh instanceof THREE.InstancedMesh) bytes += mesh.instanceMatrix.array.byteLength;
  }
  for (const map of maps) bytes += Math.ceil(map.image.width * map.image.height * 4 * 4 / 3);
  scene.add(root);
  return {
    root, budgets: { draws: meshes.length, triangles, bytes },
    update(dt: number, eye: THREE.Vector3, threats = NO_THREATS) {
      clock.value += dt;
      wet.value = .45 + (night?.value ?? 0) * .44;
      birds?.update(dt, eye, threats);
    },
    dispose() {
      root.removeFromParent();
      for (const mesh of meshes) {
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      for (const map of maps) { map.dispose(); map.image.close?.(); }
    },
  };
}
