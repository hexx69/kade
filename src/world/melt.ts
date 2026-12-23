// @ts-nocheck
// One material for all cars, one for all people, one for all props, one for all trees. Their pictures lie in stacks of equal layers;
// each vertex knows its layer, tint, roughness, metalness and kind (see tools/assets/melt.mjs).
import { ACCESSORY, HEADWEAR, WARDROBE_UV_OFFSET } from "./looks.ts";
import { tintCloth } from "./outfit-shading.ts";
import { illustrated, illustratedSkin, stipple } from "./illustrated.ts";
import * as THREE from "three/webgpu";
import { attribute, uv, texture, vec2, vec3, float, mix, step, smoothstep, fract, floor, max, normalMap, normalView, positionViewDirection, positionGeometry, positionLocal, positionWorld, normalLocal, transformNormalToView, normalize, mx_noise_float, sin, time, hash, instanceIndex, dot, normalWorldGeometry, vec4, mrt, positionView } from "three/tsl";

export class Melt {
  constructor(loadStack, crowdNormals = true) { this.loadStack = loadStack; this.crowdNormals = crowdNormals; }
  has(file) { return /^(garage|people)\//.test(file) || /^kit\/(trees|streetpack|dumpsters|woodfence|urbanfence|busstop|streetlight|graffiti)\.glb$/.test(file) || /^models\/(water_manhole_cover|utility_box_02|trashbag)\//.test(file); }
  path(file) { return "melt/" + file.replace(/\.gltf$/, ".glb"); }
  // A cached index from the atlas era can point at deleted WebP tiles.
  stack(group, normals = false) { return this.loadStack(normals ? group + "-n" : group); }
  /** What a vertex says about its surface. */
  read(tex) { const m = attribute("uv1", "vec2"), c = attribute("color", "vec4"), layer = max(m.x.add(.5).floor(), 0).toInt(), has = step(-.5, m.x), t = texture(tex, uv()).depth(layer), kind = floor(m.y.add(.004)), is = (k) => step(k - .5, kind).mul(step(kind, k + .5)); return { layer, rgb: mix(vec3(1), t.rgb, has).mul(c.rgb.mul(c.rgb)), a: mix(float(1), t.a, has), rough: c.a, metal: fract(m.y).mul(2).clamp(0, 1), is }; }

  /** lamps: the shape carries an attribute "lamp" (x: head and rear lamps on, y: braking). */
  async car(lamps) { const s = this.read(await this.stack("cars")), m = new THREE.MeshPhysicalNodeMaterial({ alphaTest: .4 });
    const grazing = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(3), paint = illustrated.mul(s.is(4));
    m.colorNode = s.rgb.mul(vec3(1).add(vec3(-.12, .04, .14).mul(grazing).add(stipple(uv().mul(8)).mul(.22)).mul(paint)));
    m.opacityNode = s.a; m.roughnessNode = max(s.rough, .05).add(paint.mul(.07)); m.metalnessNode = s.metal;
    m.clearcoatNode = s.is(4); m.clearcoatRoughnessNode = mix(float(.08), float(.22), illustrated); if (lamps) {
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
  peopleTextures() {
    return Promise.all([this.stack("people"), this.crowdNormals ? this.stack("people", true) : null]);
  }
  /** pose: node that places the vertex and turns its normal. */
  person(pose, textures) {
    const [tex, nor] = textures;
    const surface = attribute("uv1", "vec2"), wardrobe = attribute("wardrobe", "vec4");
    const layer = max(surface.x.add(.5).floor(), 0).toInt(), kind = floor(surface.y.add(.004));
    const pic = texture(tex, uv()).depth(layer), tag = surface.x.negate().sub(WARDROBE_UV_OFFSET), piece = tag.greaterThanEqual(1);
    const hair = step(5.5, kind).mul(float(1).sub(float(piece)));
    const skin = step(4.5, kind).mul(float(1).sub(hair));
    const cloth = mix(tintCloth(pic.rgb, wardrobe.rgb), illustratedSkin(pic.rgb, uv()), skin);
    const body = mix(cloth, pic.rgb, hair);
    const seam = surface.y.greaterThan(.5), label = surface.y.greaterThan(1.5);
    const knit = seam.select(vec3(.055, .05, .065), vec3(.092, .079, .094));
    const canvas = seam.select(vec3(.028, .029, .034), vec3(.049, .055, .064));
    const apron = seam.select(vec3(.125, .176, .077), vec3(.110, .147, .063));
    const wrap = seam.select(vec3(.076, .026, .019), vec3(.168, .052, .033));
    const satchel = seam.select(vec3(.079, .046, .032), vec3(.127, .076, .045));
    const kit = tag.equal(HEADWEAR.beanie).select(knit,
      tag.equal(HEADWEAR.cap).select(canvas, tag.equal(HEADWEAR.headwrap).select(wrap,
        tag.equal(ACCESSORY.apron).select(apron, satchel))));
    const pigment = label.select(vec3(.55, .47, .29), kit.mul(wardrobe.rgb));
    const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, alphaTest: .4, side: THREE.DoubleSide });
    material.colorNode = piece.select(pigment, body);
    material.opacityNode = mix(float(1), pic.a, hair);
    material.roughnessNode = mix(mix(float(.86), float(.56), skin), float(.7), hair);
    if (nor) material.normalNode = piece.select(transformNormalToView(normalLocal), normalMap(texture(nor, uv()).depth(layer), vec2(.8)));
    material.positionNode = pose;
    return material;
  }
}
