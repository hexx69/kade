// @ts-nocheck
// The kit: every reusable piece of the city. A piece is measured, stood on the ground and turned to face +z once, here,
// so that a street can simply say "this piece, there, turned so". Many copies of a piece cost one draw per material.
import * as THREE from "three/webgpu";
import { MeshoptSimplifier as Thin } from "meshoptimizer";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { distanceToApproach } from "./streaming.ts";
import { shopLayout } from "./shop-layout.ts";

function clearShopDoor(geometry, room, material) {
  const p = geometry.attributes.position, index = geometry.index, keep = [];
  const inDoor = material === "nyc_glass"
    ? i => Math.abs(p.getX(i) - room.entryX) < .54 &&
      Math.abs(p.getZ(i) - room.entryZ - .005) < .007 && p.getY(i) < room.height + .2
    : i => Math.abs(p.getX(i) - room.entryX - .40) < .024 &&
      Math.abs(p.getZ(i) - room.entryZ - .074) < .026 && Math.abs(p.getY(i) - 1.06) < .16;
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
    if (!(inDoor(a) && inDoor(b) && inDoor(c))) keep.push(a, b, c);
  }
  geometry.setIndex(keep);
}
/** One shape per material: every separate shape costs the processor a draw. */
export function join(parts) { const by = new Map(), out = []; for (const [g, m] of parts) (by.get(m) ?? by.set(m, []).get(m)).push(g); for (const [m, l] of by) { if (l.length === 1) { out.push([l[0], m]); continue; } const keep = ["position", "normal", "uv", "uv1", "color"].filter((k) => l.every((g) => g.attributes[k])), one = mergeGeometries(l.map((g) => { const o = new THREE.BufferGeometry(); for (const k of keep) { const a = g.attributes[k], f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); o.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } o.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i)); return o; })); one.computeBoundingBox(); one.computeBoundingSphere(); out.push([one, m]); } return out; }

/** Fewer triangles for a solid shape. */
function thin(g, want) { const have = (g.index ? g.index.count : g.attributes.position.count); want = Math.floor(want) * 3; if (have <= want) return g; const I = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: have }, (_, i) => i), P = g.attributes.position.isInterleavedBufferAttribute ? null : g.attributes.position.array; if (!(P instanceof Float32Array)) return g; let out = Thin.simplify(I, P, 3, want, .05)[0]; if (out.length > want * 1.8) out = Thin.simplifySloppy(I, P, 3, null, want, .08)[0]; const o = g.clone(); o.setIndex(new THREE.BufferAttribute(out, 1)); return o; }
/** Fewer leaves, each larger, so that the crown stays full. Leaves are loose cards. */
function prune(g, share) { const o = g.clone(), I = g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i), n = g.attributes.position.count, up = new Int32Array(n).map((_, i) => i), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < I.length; i += 3) { up[find(I[i])] = find(I[i + 1]); up[find(I[i + 1])] = find(I[i + 2]); } const cards = new Map(); for (let i = 0; i < I.length; i += 3) { const r = find(I[i]); (cards.get(r) ?? cards.set(r, []).get(r)).push(i); } const keep = [], p = o.attributes.position, grow = Math.min(2.1, Math.sqrt(1 / share) * .95); let acc = 0; for (const tris of cards.values()) { acc += share; if (acc < 1) continue; acc -= 1; const vs = new Set(); for (const t of tris) for (let k = 0; k < 3; k++) { keep.push(I[t + k]); vs.add(I[t + k]); } let x = 0, y = 0, z = 0; for (const v of vs) { x += p.getX(v); y += p.getY(v); z += p.getZ(v); } x /= vs.size; y /= vs.size; z /= vs.size; for (const v of vs) p.setXYZ(v, x + (p.getX(v) - x) * grow, y + (p.getY(v) - y) * grow, z + (p.getZ(v) - z) * grow); } o.setIndex(keep); return o; }

/** Where a piece comes from. scale: file units to metres. turn: radians that make its front face +z.
 *  stand "wall": the front face lies on z = 0 and the body goes back to -z (buildings). "middle": centred on its foot (objects).
 *  body: how it behaves. "box" stands still, "none" can be walked through, a number is a loose thing of that many kilograms. */
export const pieces = {};
const add = (file, list) => { for (const [name, node, o] of list) pieces[name] = { file, node, stand: "middle", scale: 1, turn: 0, body: "box", ...o }; };
export const define = add;

// Linear pigment multipliers, chosen by location so the paint holds its tone through every LOD.
const shopPaint = [[1.48, .70, .62], [.78, .91, 1.21], [1.28, 1.02, .81], [.94, 1.07, .88], [.76, .76, .75]];

export class Kit {
  constructor(gl, base) { this.gl = gl; this.base = base; this.files = new Map(); this.ready = new Map(); this.pending = new Map(); this.resident = new Map(); this.placed = new Map(); this.skins = new Map(); this.meshes = []; this.dress = (m) => m; }

  load(name) {
    if (this.ready.has(name)) return Promise.resolve(this.ready.get(name));
    let job = this.pending.get(name);
    if (!job) {
      job = this.prepare(name).finally(() => this.pending.delete(name));
      this.pending.set(name, job);
    }
    return job;
  }

  async prepare(name) {
    const p = pieces[name]; if (!p) throw new Error("no such piece: " + name);
    const file = await (this.files.get(p.file) ?? this.files.set(p.file, this.gl.loadAsync(this.base + (this.melt?.has(p.file) ? this.melt.path(p.file) : p.file))).get(p.file));
    file.scene.updateMatrixWorld(true);
    const roots = []; if (!p.node) roots.push(file.scene); else file.scene.traverse((o) => { if ((Array.isArray(p.node) ? p.node : [p.node]).some((n) => o.name === THREE.PropertyBinding.sanitizeNodeName(n))) roots.push(o); });
    if (!roots.length) throw new Error("no node " + p.node + " in " + p.file);
    const turn = new THREE.Matrix4().makeRotationY(p.turn).multiply(new THREE.Matrix4().makeScale(p.scale, p.scale, p.scale)), parts = [], box = new THREE.Box3();
    for (const r of roots) r.traverse((o) => { if (!o.isMesh || p.skip?.test(o.name + " " + o.material.name)) return; const g = o.geometry.clone().applyMatrix4(turn.clone().multiply(o.matrixWorld)); if (turn.clone().multiply(o.matrixWorld).determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } } g.computeBoundingBox(); box.union(g.boundingBox); parts.push([g, o.material]); });
    const mid = box.getCenter(new THREE.Vector3()); if (p.stand === "foot") { const lim = box.min.y + (box.max.y - box.min.y) * .03, f = new THREE.Box3(), v = new THREE.Vector3(); for (const [g] of parts) { const q = g.attributes.position; for (let i = 0; i < q.count; i++) if (q.getY(i) < lim) f.expandByPoint(v.fromBufferAttribute(q, i)); } f.getCenter(v); mid.x = v.x; mid.z = v.z; }
    const dy = -box.min.y + (p.lift ?? 0), dz = p.stand === "wall" ? -(p.front ?? box.max.z) : -mid.z;
    for (const [g] of parts) { g.translate(-mid.x, dy, dz); g.computeBoundingBox(); g.computeBoundingSphere(); }
    box.translate(new THREE.Vector3(-mid.x, dy, dz)); await Thin.ready;
    if (p.max) { const all = parts.reduce((n, [g]) => n + (g.index?.count ?? 0) / 3, 0); if (all > p.max) for (const q of parts) q[0] = thin(q[0], (q[0].index?.count ?? 0) / 3 * p.max / all); }
    const leafy = (g) => { const k = g.attributes.uv1; return k && Math.floor(k.getY(0) + .004) === 6 && k.getX(0) > .5; }, thinner = p.lod && p.dress === "tree" ? join(parts.map(([g, m]) => [leafy(g) ? prune(g, p.lod) : thin(g, (g.index?.count ?? 0) / 3 * .16), m])).map(([g]) => g) : null;
    { const one = join(parts); parts.length = 0; parts.push(...one); }
    let face = 0; if (p.stand === "wall") { // where the wall itself is: most of the area that looks at the street; stairs and fire escapes stand in front of it
      const hist = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(); for (const [g] of parts) { const q = g.attributes.position, I = g.index?.array; for (let i = 0; i < (I?.length ?? q.count); i += 3) { A.fromBufferAttribute(q, I ? I[i] : i); B.fromBufferAttribute(q, I ? I[i + 1] : i + 1); C.fromBufferAttribute(q, I ? I[i + 2] : i + 2); N.copy(B).sub(A).cross(C.clone().sub(A)); const l = N.length(); if (N.z < l * .9 || A.z < box.max.z - 5) continue; const k = Math.round((A.z + B.z + C.z) / 3 * 5); hist.set(k, (hist.get(k) ?? 0) + l); } } let best = 0; for (const [k, v] of hist) if (v > best) { best = v; face = k / 5; } if (!p.steps) { for (const [g] of parts) { g.translate(0, 0, -face); g.computeBoundingBox(); g.computeBoundingSphere(); } box.translate(new THREE.Vector3(0, 0, -face)); face = 0; } }
    if (p.levels) {
      const house = this.houses?.[name], store = house?.shop ? shopLayout(house) : undefined;
      const level = (n) => {
        const l = [];
        file.scene.getObjectByName(n).traverse((o) => {
          if (!o.isMesh) return;
          const g = o.geometry.clone().applyMatrix4(turn.clone().multiply(o.matrixWorld));
          if (store && ["nyc_glass", "nyc_iron"].includes(o.material.name)) clearShopDoor(g, store, o.material.name);
          l.push([g, o.material]);
        });
        return join(l).map(([g, m]) => { g.computeBoundingSphere(); return [g, this.skin(m, p)]; });
      };
      const piece = { name, ...p, store, face: 0, near: level("near"), mid: level("mid"), least: level("far"), parts: [], box, size: box.getSize(new THREE.Vector3()) };
      this.ready.set(name, piece);
      return piece;
    }
    const lod = thinner ?? (p.lod ? parts.map(([g, m]) => m.transparent || m.alphaTest > 0 || /branch|leaf|leaves/i.test(m.name) ? prune(g, p.lod) : thin(g, (g.index?.count ?? 0) / 3 * .16)) : null);
    const piece = { name, ...p, face, lod, parts: parts.map(([g, m]) => [g, this.skin(m, p)]), box, size: box.getSize(new THREE.Vector3()) };
    this.ready.set(name, piece); return piece;
  }
  skin(m, p) { if (!this.skins.has(m)) this.skins.set(m, this.dress(m, p)); return this.skins.get(m); }

  /** Note that a piece stands at x, y, z, turned by ry. Returns a handle: handle.i is its number among the copies. */
  async place(name, x, z, ry = 0, y = 0, scale = 1) { const piece = await this.load(name), l = this.placed.get(name) ?? this.placed.set(name, []).get(name), h = { piece, x, y, z, ry, scale, i: l.length }; l.push(h); return h; }

  /** Turn all notes into instanced meshes. Still things are split into squares so that only what is in view is drawn. */
  bake(scene, cell = 60) {
    this.scene=scene;
    const o = new THREE.Object3D(), pigment = new THREE.Color();
    for (const [name, list] of this.placed) { const piece = this.ready.get(name), loose = typeof piece.body === "number", groups = new Map();
      for (const h of list) { const k = loose ? "all" : piece.levels && !piece.small ? h.i : piece.small ? Math.floor(h.x / 40) + "," + Math.floor(h.z / 40) : Math.floor(h.x / cell) + "," + Math.floor(h.z / cell); (groups.get(k) ?? groups.set(k, []).get(k)).push(h); }
      for (const l of groups.values()) for (const [which, [g, m]] of [...(piece.levels ? [...piece.near.map((q) => ["near", q]), ...piece.mid.map((q) => ["mid", q]), ...piece.least.map((q) => ["least", q]), ...piece.mid.filter(([, m]) => !m.transparent).map((q) => ["shade", q]), ...(piece.small ? [] : piece.least.filter(([, m]) => !m.transparent).map((q) => ["shadeFar", q]))] : []), ...piece.parts.map((q) => ["", q]), ...(piece.lod ?? []).flatMap((g, i) => [["far", [g, piece.parts[i][1]]], ["shade", [g, piece.parts[i][1]]]])]) { const im = new THREE.InstancedMesh(g, m, l.length), painted = m.userData.shopPaint && piece.tags?.split(" ").includes("shop"); im.receiveShadow = true; im.castShadow = !m.transparent && (which.startsWith("shade") || (!piece.lod && !piece.levels)); im.userData.levels = !!piece.levels; if (which === "shadeFar") im.layers.set(3); im.userData.which = which; im.userData.lod = !!piece.lod; if (which === "shade") im.layers.set(2); l.forEach((h, i) => { o.position.set(h.x, h.y, h.z); o.rotation.set(0, h.ry, 0); o.scale.setScalar(h.scale); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
        if (painted) {
          const lot = Math.imul(Math.round(h.x * 100), 1597334677) ^ Math.imul(Math.round(h.z * 100), 3812015801);
          im.setColorAt(i, pigment.setRGB(...shopPaint[(lot >>> 0) % shopPaint.length]));
        }
        (h.meshes ??= []).push([im, i]); }); im.computeBoundingSphere(); if (loose) { im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); } im.userData.reach = piece.reach ?? 0; im.name = name; scene.add(im); this.meshes.push(im); } }
    // Some procedural batches, including park grass, are registered while
    // the city is being built and share a single geometry across tiles.
    for (const { geometry } of this.meshes) this.resident.set(geometry, (this.resident.get(geometry) ?? 0) + 1);
  }
  /** Keep CPU transforms and collision alive for damage while retiring distant
   * instance buffers. Shared geometry and materials belong to the kit. */
  look(eye, reach = 1, origin = eye, dx = 0, dz = 0) {
    // Keep the entire approach resident, including the current street while
    // the player turns away. Actual LOD visibility still follows the camera.
    for (const im of this.meshes) {
      const u = im.userData;
      if (u.which?.startsWith("shade") || (!u.lod && !u.reach && !u.levels)) continue;
      const b = im.boundingSphere, d = Math.max(0,b.center.distanceTo(eye)-b.radius);
      const x = b.center.x - origin.x, z = b.center.z - origin.z;
      const predicted = Math.min(d, Math.max(0, distanceToApproach(x, z, dx, dz) - b.radius));
      const range = u.levels ? (u.which==="near" ? 26 : u.which==="mid" ? 100 : Infinity)*reach
        : u.lod ? (u.which==="far" ? 420 : 26) : u.reach*reach;
      const limit = u.levels && u.reach ? Math.min(range,u.reach*reach) : range;
      if (im.instanceMatrix.usage !== THREE.DynamicDrawUsage) {
        if (u.retired) {
          if (predicted > limit + 16) continue;
          this.scene.add(im);
          this.resident.set(im.geometry, (this.resident.get(im.geometry) ?? 0) + 1);
          im.instanceMatrix.needsUpdate=true;
          if (im.instanceColor) im.instanceColor.needsUpdate=true;
          u.retired=false;
        } else if (predicted > limit + 52) {
          im.visible=false;
          this.scene.remove(im);
          im.dispose();
          const users = this.resident.get(im.geometry) - 1;
          if (users) this.resident.set(im.geometry, users);
          else {
            this.resident.delete(im.geometry);
            im.geometry.dispose();
          }
          u.retired=true;
          continue;
        }
      }
      const start=u.levels ? (u.which==="near"?0:u.which==="mid"?26:100)*reach : u.which==="far"?26:0;
      im.visible=d>=start && d<limit;
    }
  }
}
