// @ts-nocheck
// One material for all cars, one for all people, one for all props, one for all trees. Their pictures lie in stacks of equal layers;
// each vertex knows its layer, tint, roughness, metalness and kind (see tools/assets/melt.mjs).
import * as THREE from "three/webgpu";
import { attribute, uv, texture, vec2, vec3, float, mix, step, smoothstep, fract, floor, max, normalMap, normalView, positionViewDirection, positionGeometry, positionLocal, positionWorld, normalLocal, transformNormalToView, normalize, mx_noise_float, sin, time, hash, instanceIndex, dot, normalWorldGeometry, vec4, mrt, positionView } from "three/tsl";

export class Melt {
  constructor(base, loadStack) { this.loadStack = loadStack; this.base = base + "melt/"; this.stacks = new Map(); }
  async start() { this.index = await (await fetch(this.base + "index.json")).json(); }
  has(file) { return /^(garage|people)\//.test(file) || /^kit\/(trees|streetpack|dumpsters|woodfence|urbanfence|busstop|streetlight|graffiti)\.glb$/.test(file) || /^models\/(water_manhole_cover|utility_box_02|trashbag)\//.test(file); }
  path(file) { return "melt/" + file.replace(/\.gltf$/, ".glb"); }
  /** All layers of a group as one array texture. */
  stack(group, normals = false) { const k = group + (normals ? "-n" : ""); if (this.index[group]?.packed) return this.loadStack(k); if (!this.stacks.has(k)) this.stacks.set(k, (async () => { const g = this.index[group], S = g.size, data = new Uint8Array(S * S * 4 * g.layers); let at = 0; const parts = await Promise.all((normals ? g.normals : g.files).map(async (f) => createImageBitmap(await (await fetch(this.base + f)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }))); for (const b of parts) { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(b, 0, 0); data.set(x.getImageData(0, 0, b.width, b.height).data, at); at += b.width * b.height * 4; b.close(); await new Promise((r) => setTimeout(r, 0)); }
    const t = new THREE.DataArrayTexture(data, S, S, g.layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = normals ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; })()); return this.stacks.get(k); }
  /** What a vertex says about its surface. */
  read(tex) { const m = attribute("uv1", "vec2"), c = attribute("color", "vec4"), layer = max(m.x.add(.5).floor(), 0).toInt(), has = step(-.5, m.x), t = texture(tex, uv()).depth(layer), kind = floor(m.y.add(.004)), is = (k) => step(k - .5, kind).mul(step(kind, k + .5)); return { layer, rgb: mix(vec3(1), t.rgb, has).mul(c.rgb.mul(c.rgb)), a: mix(float(1), t.a, has), rough: c.a, metal: fract(m.y).mul(2).clamp(0, 1), is }; }

  /** lamps: the shape carries an attribute "lamp" (x: head and rear lamps on, y: braking). */
  async car(lamps) { const s = this.read(await this.stack("cars")), m = new THREE.MeshPhysicalNodeMaterial({ alphaTest: .4 }); m.colorNode = s.rgb; m.opacityNode = s.a; m.roughnessNode = max(s.rough, .05); m.metalnessNode = s.metal; m.clearcoatNode = s.is(4); m.clearcoatRoughnessNode = float(.08); if (lamps) {
    const grazing = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(3);
    m.mrtNode = mrt({ normal: vec4(normalView, s.is(4).mul(grazing.mul(.56).add(.15))
      .mul(float(1).sub(smoothstep(28, 60, positionView.z.negate())))) });
    const l = attribute("lamp", "vec2"), tint = s.rgb.mul(1.6).add(.12), front = step(0, positionGeometry.z), red = vec3(1, .03, .012).mul(l.y.mul(3.4).add(l.x.mul(.6))); m.emissiveNode = tint.mul(mix(red, vec3(1, .90, .72).mul(l.x.mul(7)), front)).mul(s.is(1)).add(red.mul(s.is(2))); } return m; }
  glass() { const q = new THREE.MeshPhysicalNodeMaterial({ color: 0x05080a, roughness: .03, metalness: 0, transparent: true, depthWrite: false }); q.opacityNode = mix(float(.98), float(.55), smoothstep(0, .75, normalView.dot(positionViewDirection).abs())); return q; }
  async prop() { const s = this.read(await this.stack("props")), m = new THREE.MeshStandardNodeMaterial({ alphaTest: .4, side: THREE.DoubleSide }); m.colorNode = s.rgb; m.opacityNode = s.a; m.roughnessNode = max(s.rough, .1); m.metalnessNode = s.metal; return m; }
  /** Crowns bend in the wind. Street trees are cut so that people can pass under them; low plants are not. */
  async tree(low, air) { const s = this.read(await this.stack("trees")), leaf = s.is(6).mul(step(.5, attribute("uv1", "vec2").x)) /* the first layer is bark: trunks are never trimmed */, m = new THREE.MeshStandardNodeMaterial({ alphaTest: .45, side: THREE.DoubleSide, roughness: .8 }), y = positionLocal.y, sway = smoothstep(1.5, 9, y), g = mx_noise_float(vec3(positionWorld.x.mul(.05).add(time.mul(.35)), positionWorld.z.mul(.05), 1)).mul(.6).add(.5); const tree = hash(instanceIndex.add(73)), cluster = mx_noise_float(positionLocal.mul(.65));
    const tint = mix(vec3(.80, .91, .58), vec3(1.05, .96, .58), tree)
      .mul(cluster.mul(.33).add(tree.mul(.16).add(.84)));
    m.colorNode = mix(s.rgb, s.rgb.mul(tint), leaf);
    const through = dot(normalWorldGeometry, air.lightDir).negate().clamp(0, 1);
    m.emissiveNode = s.rgb.mul(tint).mul(vec3(.32, .26, .105))
      .mul(leaf).mul(through).mul(air.sunVisible).mul(air.sunIntensity.mul(.12)); const cut = low ? float(1) : smoothstep(0, .25, positionWorld.y.sub(2.5).sub(mx_noise_float(positionWorld.mul(1.7)).mul(.5))); m.opacityNode = mix(float(1), s.a.mul(cut), leaf); m.normalNode = transformNormalToView(normalize(mix(normalLocal, normalLocal.mul(.35).add(vec3(0, .75, 0)).add(normalize(positionLocal.sub(vec3(0, 3, 0))).mul(.6)), leaf))); m.positionNode = positionLocal.add(vec3(g.mul(sway).mul(.16), 0, g.mul(sway).mul(.08))).add(sin(time.mul(4).add(positionLocal.x.mul(5)).add(positionLocal.z.mul(4))).mul(.012).mul(sway).mul(leaf)); return m; }
  /** pose: node that places the vertex and turns its normal. */
  async person(pose) { const [tex, nor] = await Promise.all([this.stack("people"), this.stack("people", true)]), m1 = attribute("uv1", "vec2"), layer = max(m1.x.add(.5).floor(), 0).toInt(), t = texture(tex, uv()).depth(layer), n = texture(nor, uv()).depth(layer), kind = floor(m1.y.add(.004)), hair = step(5.5, kind), skin = step(4.5, kind).mul(float(1).sub(hair)), m = new THREE.MeshStandardNodeMaterial({ metalness: 0, alphaTest: .4, side: THREE.DoubleSide }); m.colorNode = t.rgb; m.opacityNode = mix(float(1), t.a, hair); m.roughnessNode = mix(mix(float(.86), float(.56), skin), float(.7), hair); m.normalNode = normalMap(n, vec2(.8)); m.positionNode = pose; return m; }
}
