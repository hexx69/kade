// @ts-nocheck
// Turns the town's shapes and places into meshes: still things merged per tile, repeated parts instanced.
// Draws are few because everything shares one ink material of each kind.
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import decor from "../data/town.json" with { type: "json" };
import { buildTown } from "../town/build.ts";
import { cliffs, headland, makerSlab, scrub, shoreRocks, talus, temple } from "../town/coast.ts";
import { ridge, slope } from "../town/masonry.ts";
import { random, rgb, Shape } from "../town/shape.ts";
import { gulls, quarry } from "./cliff-works.ts";
import { SEA } from "./sea.ts";
import { attribute, positionLocal, positionWorld, sin, vec3 } from "three/tsl";
import { detailCoverage, detailMask, showDetail } from "./detail.ts";
import { time, town as townInk, unlit } from "./materials.ts";

const SURFACES = ["", "paving", "block", "rubble", "plaster", "tile", "wood", "pottery", "cloth", "iron"];
const PAINT = Object.fromEntries(SURFACES.map((name, layer) => [name, layer]));

// Assemble one array texture so every stone, tile and prop can share the same draw and sampler.
async function inkSheets(files) {
  const size = 1024, stride = size * size * 4;
  const layers = new Uint8Array(stride * SURFACES.length).fill(255);
  const canvas = new OffscreenCanvas(size, size), ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("The town ink sheets need a 2D canvas.");
  for (let layer = 1; layer < SURFACES.length; layer++) {
    const name = SURFACES[layer], bitmap = await createImageBitmap(new Blob([files[`${name}-ink.webp`]]),
      { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    try {
      if (bitmap.width !== size || bitmap.height !== size) throw Error(`Wrong ink sheet size: ${name}`);
      ctx.drawImage(bitmap, 0, 0);
      layers.set(ctx.getImageData(0, 0, size, size).data, layer * stride);
    } finally { bitmap.close(); }
  }
  const texture = new THREE.DataArrayTexture(layers, size, size, SURFACES.length);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function assignSurface(g, kind = "solid", part = "") {
  const pick = g.attributes.pick, normal = g.attributes.normal, color = g.attributes.color;
  const surface = new Float32Array(pick.count);
  const override = kind === "cloth" || /^(Bag|Pouch)/.test(part) ? PAINT.cloth
    : /^Vase/.test(part) ? PAINT.pottery : 0;
  const step = 3;
  for (let i = 0; i < pick.count; i += step) {
    const red = color.getX(i), green = color.getY(i), blue = color.getZ(i);
    // Brown-red roof faces carry the original plaster channel in the procedural kit.
    const firedClay = red > green * 2 && green > blue * 1.45;
    const darkIron = /^(Door|Prop_Door|Barrel)/.test(part) && !pick.getX(i) && !pick.getY(i) && red < .16 && red < blue * 1.5;
    const layer = override || (pick.getZ(i) ? PAINT.wood : pick.getY(i) ? (firedClay ? PAINT.tile : PAINT.plaster)
      : pick.getX(i) ? (normal.getY(i) > .62 ? PAINT.paving : (red < .38 ? PAINT.rubble : PAINT.block))
        : darkIron ? PAINT.iron : 0);
    surface.fill(layer, i, i + step);
  }
  return g.setAttribute("surface", new THREE.BufferAttribute(surface, 1));
}

const LINEAR = new THREE.Color();

/** Any attribute, as plain floats of `size`, so that everything can be merged. */
function floats(attribute, size, fill = 0) {
  const n = attribute.count, out = new Float32Array(n * size).fill(fill);
  for (let i = 0; i < n; i++) for (let k = 0; k < Math.min(size, attribute.itemSize); k++) out[i * size + k] = attribute.getComponent(i, k);
  return new THREE.BufferAttribute(out, size);
}
function geometry(position, normal, uv, color, pick, sway) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", position); g.setAttribute("normal", normal); g.setAttribute("uv", uv);
  g.setAttribute("color", color); g.setAttribute("pick", pick); g.setAttribute("sway", sway);
  return g;
}
const fromShape = (s, kind) => assignSurface(geometry(
  new THREE.Float32BufferAttribute(s.position, 3), new THREE.Float32BufferAttribute(s.normal, 3), new THREE.Float32BufferAttribute(s.uv, 2),
  new THREE.Float32BufferAttribute(s.color, 3), new THREE.Float32BufferAttribute(s.pick, 4), new THREE.Float32BufferAttribute(s.sway, 1),
), kind);
const plain = (g, tint) => {
  const n = g.attributes.position.count, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) out.set(tint, i * 4);
  g.setAttribute("tint", new THREE.BufferAttribute(out, 4));
  return g;
};

async function image(buffer) {
  const texture = new THREE.Texture(await createImageBitmap(new Blob([buffer]), { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** The kit's parts by name: up to a solid and a cut-out geometry each. */
async function kit(buffer) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  const parts = new Map();
  for (const node of gltf.scene.children) {
    const list = [];
    node.traverse((o) => {
      if (!o.isMesh) return;
      const a = o.geometry.attributes;
      const g = geometry(floats(a.position, 3), floats(a.normal, 3), floats(a.uv, 2), floats(a.color, 3), floats(a._pick, 4), floats(a.position, 1));
      g.attributes.sway.array.fill(0);
      g.setIndex(o.geometry.index);
      const name = node.userData.name ?? node.name;
      list.push({ kind: o.material.name === "card" ? "card" : "solid", geometry: assignSurface(g.index ? g.toNonIndexed() : g, "solid", name) });
    });
    parts.set(node.userData.name ?? node.name, list);
  }
  return parts;
}

export async function createTown(world, files) {
  const [tones, leaves, parts, sheets] = await Promise.all([image(files.tones), image(files.leaves), kit(files.town), inkSheets(files)]);
  tones.wrapS = tones.wrapT = THREE.RepeatWrapping;
  const built = buildTown(world.area, decor);
  for (const [name, shape] of Object.entries(built.parts)) parts.set(name, [{ kind: "leaf", geometry: fromShape(shape) }]);

  const materials = {
    solid: townInk(tones, { sheets }), leaf: townInk(tones, { kind: "leaf" }), cloth: townInk(tones, { kind: "cloth", sheets }), card: townInk(tones, { kind: "card", atlas: leaves }),
  };
  const makeCrabRoof = () => {
    const shape = new Shape(), r = random(522), wood = { colour: rgb("#6d5038"), tone: "wood" };
    for (const side of [-1, 1]) {
      const z = side * .83;
      slope(shape, r, [-1.16, .22, z], [1.16, .22, z], [-1.16, .69, 0]);
      for (let n = 0; n < 8; n++) shape.box([-1.07 + n * .296, .10 - r() * .07, z * .88], .08, .15, .29, (r() - .5) * .34, wood, true);
    }
    ridge(shape, r, [-1.16, .69, 0], [1.16, .69, 0]);
    const roofParts = [plain(fromShape(shape), [1, 1, 1, 1])];
    const ivy = (geometry, flag) => geometry.setAttribute("ivy", new THREE.Float32BufferAttribute(
      new Float32Array(geometry.attributes.position.count).fill(flag), 1));
    ivy(roofParts[0], 0);
    for (const [name, at, scale, spin] of [
      ["Prop_Chimney2", [.48, .43, -.13], [.37, .32, .37], .14],
      ["Prop_Vine5", [-.83, .33, .58], [.44, .43, .45], -.38],
    ]) {
      const transform = new THREE.Matrix4().compose(new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(.11, spin, -.12)), new THREE.Vector3(...scale));
      for (const part of parts.get(name) ?? []) {
        const g = plain(part.geometry.clone().applyMatrix4(transform), [1, 1, 1, 1]);
        ivy(g, part.kind === "card" ? 1 : 0);
        roofParts.push(g);
      }
    }
    const group = new THREE.Group();
    const solid = new THREE.Mesh(mergeGeometries(roofParts), townInk(tones, { atlas: leaves, roofTrim: true, sheets }));
    solid.castShadow = solid.receiveShadow = true; group.add(solid);
    return group;
  };
  const group = new THREE.Group(), merged = new Map(), trees = [];
  group.userData.makeCrabRoof = makeCrabRoof;
  const add = (mesh, cast, receive = true) => { mesh.castShadow = cast; mesh.receiveShadow = receive; group.add(mesh); };
  const into = (key, kind, cast, g) => {
    let m = merged.get(key);
    if (!m) merged.set(key, (m = { kind, cast, list: [] }));
    m.list.push(g);
  };
  for (const [key, chunk] of built.chunks) {
    if (!chunk.shape.position.length) continue;
    const g = plain(fromShape(chunk.shape, chunk.kind), [1, 1, 1, 1]);
    into(key, chunk.kind === "cloth" ? chunk.kind : "solid", chunk.kind === "solid" || chunk.kind === "cloth", g);
  }

  // Where each part stands, as matrices, grouped by part and by the half of the level, so that what is behind
  // the camera can be left out.
  const boxes = new Map(), groups = new Map();
  const bounds = (name) => {
    let b = boxes.get(name);
    if (!b) {
      b = new THREE.Box3();
      for (const { geometry: g } of parts.get(name)) { g.computeBoundingBox(); b.union(g.boundingBox); }
      boxes.set(name, b);
    }
    return b;
  };
  const q = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, "YXZ"), size = new THREE.Vector3(), scale = new THREE.Vector3(), at = new THREE.Vector3(), anchor = new THREE.Matrix4();
  for (const p of built.places) {
    if (!parts.has(p.part)) throw Error(`No part called ${p.part}`);
    const box = bounds(p.part);
    box.getSize(size);
    if (p.fit) scale.set(p.fit[0] / size.x, p.fit[1] / size.y, Math.min(1.15, p.fit[0] / size.x));
    else if (Array.isArray(p.scale)) scale.fromArray(p.scale);
    else scale.setScalar(p.scale ?? 1);
    // Clumps turn about their middle and tumble; everything else stands on the middle of its underside.
    const clump = built.parts[p.part] && p.part !== "tuft";
    anchor.makeTranslation(clump ? 0 : -(box.min.x + box.max.x) / 2, clump ? 0 : -box.min.y, clump ? 0 : -(box.min.z + box.max.z) / 2);
    euler.set(clump ? (p.lean ?? 0) : 0, p.yaw ?? 0, clump ? 0 : (p.lean ?? 0));
    const matrix = new THREE.Matrix4().compose(at.fromArray(p.at), q.setFromEuler(euler), scale).multiply(anchor);
    LINEAR.set(p.tint ?? "#ffffff");
    const vary = p.vary ?? 1, tint = [LINEAR.r, LINEAR.g, LINEAR.b, vary];
    const key = `${p.part},${p.at[2] < -2 ? 0 : p.at[2] < 14 ? 1 : 2}${p.center ? "," + p.center.join(",") : ""}`;
    if (!groups.has(key)) groups.set(key, { name: p.part, center: p.center, list: [] });
    groups.get(key).list.push({ matrix, tint });
  }
  const instance = (g, kind, list) => {
    const copy = g.clone(), mesh = new THREE.InstancedMesh(copy, materials[kind], list.length), tints = new Float32Array(list.length * 4);
    list.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); tints.set(tint, i * 4); });
    copy.setAttribute("tint", new THREE.InstancedBufferAttribute(tints, 4));
    mesh.computeBoundingSphere();
    return mesh;
  };
  const major = /^(Stall|Table)/;
  const treeMaterials = new Map();
  const treeMaterial = (kind, near) => {
    const key = kind + near;
    if (!treeMaterials.has(key)) treeMaterials.set(key, detailMask(materials[kind].clone(), near));
    return treeMaterials.get(key);
  };
  for (const [key, { name, center, list }] of groups) {
    for (const { kind, geometry: g } of parts.get(name)) {
      const cast = kind === "solid" && major.test(name);
      if (center) {
        const near = instance(g, kind, list);
        near.visible = false;
        const far = instance(parts.get("cypressFar")[0].geometry, kind, list);
        near.material = treeMaterial(kind, true); far.material = treeMaterial(kind, false);
        trees.push({ center, near, far });
        add(near, false); add(far, false);
      } else if (list.length < 18 && !built.parts[name]) {
        for (const { matrix, tint } of list) into(`${kind},${key.split(",")[1]},${cast}`, kind, cast, plain(g.clone().applyMatrix4(matrix), tint));
      } else {
        add(instance(g, kind, list), cast);
      }
    }
  }
  for (const { kind, cast, list } of merged.values()) {
    const g = list.length === 1 ? list[0] : mergeGeometries(list);
    if (!g) throw Error("town geometry does not merge");
    g.computeBoundingSphere();
    add(new THREE.Mesh(g, materials[kind]), cast);
  }
  const coast = await createCoast(group, tones, materials.solid, files);
  group.userData.detail = (camera, range, compiling) => {
    for (const { center, near, far } of trees) {
      const { x, z } = camera.position;
      const distance = Math.hypot(x - center[0], z - center[2]);
      const coverage = detailCoverage(distance, 11 * range);
      showDetail(near, coverage, true, compiling);
      showDetail(far, coverage, false, compiling);
    }
    coast(camera, range, compiling);
  };
  group.traverse((o) => { o.matrixAutoUpdate = false; });
  return group;
}

/** Fit the scans in metres and batch by atlas. Open shells face the harbour (positive Z). */
async function createCoast(group, tones, solid, files) {
  const shore = headland(), foam = new Shape(), r = random(701);
  const lods = [];
  let makerWall;
  const sets = new Map();
  for (const rock of [...cliffs, ...talus, ...shoreRocks]) {
    if (!sets.has(rock.scan)) sets.set(rock.scan, []);
    sets.get(rock.scan).push(rock);
  }
  const put = (shape, material) => {
    const mesh = new THREE.Mesh(plain(fromShape(shape), [1, 1, 1, 1]), material);
    group.add(mesh);
  };
  const matrix = new THREE.Matrix4(), center = new THREE.Vector3(), point = new THREE.Vector3();
  const scale = new THREE.Vector3(), turn = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, "YXZ");
  const foamPaint = { colour: rgb("#c9e8e9"), tone: "none" };
  for (const [scan, rocks] of sets) {
    const [model, map] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(files[`${scan}.glb`], ""),
      image(files[`${scan}-tone.webp`]),
    ]);
    const material = townInk(tones, { cliff: map });
    const sources = Object.fromEntries(model.scene.children.map((mesh) => [mesh.name, mesh.geometry]));
    const chunks = new Map(), fixed = [];
    for (const rock of rocks) {
      const shoreRock = shoreRocks.includes(rock), fallen = talus.includes(rock);
      const build = (lod) => {
        const source = sources[lod];
        source.computeBoundingBox();
        const bounds = source.boundingBox, size = bounds.getSize(point);
        bounds.getCenter(center); center.y = bounds.min.y;
        scale.set(rock.size[0] / size.x, rock.size[1] / size.y, rock.size[2] / size.z);
        turn.setFromEuler(euler.set(0, rock.yaw, rock.roll ?? 0));
        matrix.compose(point.fromArray(rock.at), turn, scale);
        const g = source.clone().translate(-center.x, -center.y, -center.z).applyMatrix4(matrix);
        const colour = rgb(rock.tint), colors = new Float32Array(g.attributes.position.count * 3);
        const pos = g.attributes.position, norm = g.attributes.normal;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i), x = pos.getX(i);
          const patch = Math.sin(x * .31 + y * .45) * Math.cos(x * .13 - y * .28);
          const green = !shoreRock && !fallen && y > rock.at[1] + 9 && norm.getY(i) > .73 && patch > .26;
          const wet = y < SEA + (shoreRock ? .35 : 3);
          const tint = green ? rgb("#96906d") : colour;
          const shade = wet ? .72 : 1;
          for (let j = 0; j < 3; j++) colors[i * 3 + j] = tint[j] * shade;
        }
        g.deleteAttribute("tangent");
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        g.setAttribute("pick", new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4));
        g.setAttribute("sway", new THREE.BufferAttribute(new Float32Array(pos.count), 1));
        return plain(g, [1, 1, 1, 1]);
      };
      const low = build("far");
      if (shoreRock) {
        fixed.push(build(rock.at[2] > -31 ? "near" : "far"));
        continue;
      }
      if (rock === makerSlab) makerWall = low;
      if (fallen || scan === "boulder_01") fixed.push(low);
      else {
        const key = `${Math.floor(rock.at[0] / 45)},${Math.floor(rock.at[2] / 45)}`;
        if (!chunks.has(key)) chunks.set(key, { low: [], high: [] });
        const chunk = chunks.get(key);
        chunk.low.push(low); chunk.high.push(build("near"));
      }
      const pos = low.attributes.position;
      const crest = new Map(), tide = new Map(), step = fallen ? 2.8 : 4;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), bin = Math.floor(x / step);
        if (y > (crest.get(bin)?.[1] ?? -Infinity)) crest.set(bin, [x, y, z]);
        if (!fallen && y > 13 && i % 57 === 0 && low.attributes.normal.getY(i) > .56 && r() < .54) scrub(shore, [x, y - .35, z], 2.75, r);
      }
      // Follow the actual intersection of the scan and water, including the detached blocks.
      const ids = low.index.array;
      for (let i = 0; i < ids.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = ids[i + k], b = ids[i + (k + 1) % 3], ay = pos.getY(a), by = pos.getY(b);
        if ((ay < SEA) === (by < SEA)) continue;
        const t = (SEA - ay) / (by - ay);
        const x = THREE.MathUtils.lerp(pos.getX(a), pos.getX(b), t);
        const z = THREE.MathUtils.lerp(pos.getZ(a), pos.getZ(b), t), bin = Math.floor(x / step);
        if (z > (tide.get(bin)?.[2] ?? -Infinity)) tide.set(bin, [x, SEA + .035, z]);
      }
      if (!fallen) for (const [bin, p] of crest) {
        if (rock === makerSlab && Math.abs(p[0] - makerSlab.at[0]) < 10) continue;
        if (bin % 2 === 0 && r() < .78) scrub(shore, [p[0], p[1] - .44, p[2]], 2.65, r);
      }
      if (rock === makerSlab) {
        const top = [...crest.values()].filter((p) => Math.abs(p[0] - rock.at[0]) < 9).sort((a, b) => b[1] - a[1])[0];
        if (top) temple(shore, [rock.at[0], top[1] + .2, top[2] - 1.9]);
      }
      for (const [bin, a] of tide) {
        const b = tide.get(bin + 1);
        if (!b || Math.abs(a[2] - b[2]) > step * 1.8 || r() < .10) continue;
        const p = [a[0], a[1], a[2] + .65], q = [b[0], b[1], b[2] + .65];
        foam.quad(p, q, [q[0], q[1], q[2] + 1.55], [p[0], p[1], p[2] + r() * 1.85], foamPaint, [0, 1, 0]);
        if (fallen && r() < .6) foam.tri([p[0], p[1], p[2] + 2.2],
          [q[0], q[1], q[2] + 2.35], [p[0] + step * .57, p[1], p[2] + 2.65], foamPaint, [0, 1, 0]);
      }
    }
    const merged = (list, ink) => {
      if (!list.length) return null;
      const g = mergeGeometries(list);
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, ink);
      group.add(mesh);
      return mesh;
    };
    merged(fixed, material);
    if (chunks.size) {
      const distant = detailMask(material.clone(), false), detailed = detailMask(material.clone(), true);
      for (const { low, high } of chunks.values()) lods.push([merged(low, distant), merged(high, detailed)]);
    }
  }
  const [carving, plate] = await Promise.all([
    new GLTFLoader().parseAsync(files["maker.glb"], ""),
    image(files["maker-tone.webp"]),
  ]);
  const relief = carving.scene.children[0].geometry;
  const count = relief.attributes.position.count;
  const limestone = rgb("#fff2df");
  relief.setAttribute("color", new THREE.Float32BufferAttribute(
    Float32Array.from({ length: count * 3 }, (_, index) => limestone[index % 3]), 3));
  relief.setAttribute("pick", new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4));
  relief.setAttribute("sway", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
  group.add(new THREE.Mesh(plain(relief, [1, 1, 1, 1]), townInk(tones, { cliff: plate, carved: true })));
  quarry(shore, makerWall, relief);
  group.add(gulls());
  put(shore, solid);
  const whitewater = unlit(attribute("color", "vec3"));
  whitewater.positionNode = positionLocal.add(vec3(0, 0, sin(time.mul(1.2).add(positionWorld.x.mul(.38))).mul(.34)));
  put(foam, whitewater);
  return (camera, range, compiling) => {
    const zoom = 55 / camera.fov;
    for (const [far, near] of lods) {
      const distance = near.geometry.boundingBox.distanceToPoint(camera.position);
      const coverage = detailCoverage(distance, 75 * range * zoom);
      showDetail(near, coverage, true, compiling);
      showDetail(far, coverage, false, compiling);
    }
  };
}
