// @ts-nocheck
// Surfaces: ground laid in world metres, and the treatment that gives flat photographed facades real depth.
import * as THREE from "three/webgpu";
import { illustrated, stipple } from "./illustrated.ts";
import { Fn, float, vec2, vec3, vec4, texture, uv, positionWorld, positionView, normalView, normalWorldGeometry, normalMap, mix, smoothstep, dot, max, min, abs, clamp, sin, step, dFdx, dFdy, fract, floor, mx_noise_float, mx_fractal_noise_float, time, cameraPosition, normalize, transformNormalToView, select, hash, uniform, renderGroup, instanceIndex, attribute, positionViewDirection } from "three/tsl";

export const P = positionWorld;
export class Surfaces {
  constructor(manager, base, packedTextures) { this.packedTextures = packedTextures; this.tl = new THREE.TextureLoader(manager); this.base = base; this.seen = new Map(); this.windows = null; this.night = uniform(0).setGroup(renderGroup); /* shared by things that never move: must live in the group that is sent every frame */ this.morningDamp = uniform(0).setGroup(renderGroup); this.streetDetail = uniform(2).setGroup(renderGroup); }
  tex(path, srgb = false, repeat = true, o = {}) { const k = path + srgb; if (this.seen.has(k)) return this.seen.get(k); const t = this.packedTextures?.get(path) ?? this.tl.load(this.base + path); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; Object.assign(t, o); this.seen.set(k, t); return t; }

  /** Ground. metres: size of one tile. tint, gain: colour. patchy: broad light and dark areas, so that repetition never shows. */
  floor(name, metres, o = {}) {
    const at = P.xz.div(metres), far = P.xz.div(metres * 3.7).add(.37), d1 = texture(this.tex(`tex/${name}/diff-1k.jpg`, true), at).rgb, d2 = texture(this.tex(`tex/${name}/diff-1k.jpg`, true), far).rgb, r = texture(this.tex(`tex/${name}/arm-1k.jpg`), at), m = new THREE.MeshStandardNodeMaterial(), broad = mx_fractal_noise_float(vec3(P.xz.mul(.045), 8), 3).mul(o.patchy ?? .28).add(1), spots = mx_fractal_noise_float(vec3(P.xz.mul(.6), 3), 3);
    const d = mix(d1, d2, .35); m.colorNode = d.mul(o.gain ?? 1).mul(broad).mul(float(1).sub(smoothstep(.25, .6, spots).mul(o.stain ?? .22))).mul(vec3(...(o.tint ?? [1, 1, 1]))); m.roughnessNode = r.g.mul(.35).add(.62); m.metalnessNode = float(0); m.aoNode = r.r; m.normalNode = normalMap(texture(this.tex(`tex/${name}/nor-1k.jpg`), at), vec2(o.bump ?? 1)); return m; }

  /** Water: slow waves in the normal only. deep: colour looking down. */
  water(deep = [.012, .034, .036], scale = 1) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: .07, metalness: 0 }), q = P.xz.div(scale), wave = (s, v, a) => { const e = vec3(q.mul(s).add(vec2(time.mul(v), time.mul(v * .6))), time.mul(.14)), c = mx_noise_float(e); return vec2(mx_noise_float(e.add(vec3(.25, 0, 0))).sub(c), mx_noise_float(e.add(vec3(0, .25, 0))).sub(c)).mul(a); }, far = smoothstep(260, 20, P.sub(cameraPosition).length()), g = wave(.12, .08, .20).add(wave(.45, .2, .20).mul(far.mul(.7).add(.3))).add(wave(1.7, .5, .14).mul(far));
    const ripple = g.mul(mix(float(1), float(.57), illustrated));
    m.normalNode = transformNormalToView(normalize(vec3(ripple.x.negate(), 1, ripple.y.negate())));
    const grading = illustrated.mul(mix(float(1), float(.35), this.night));
    const pigment = scale > 1 ? vec3(.009, .026, .105) : vec3(.017, .045, .044);
    const bands = stipple(q.mul(vec2(.11, .85)).add(vec2(time.mul(.025), time.mul(.012))));
    m.colorNode = mix(vec3(...deep), pigment.mul(bands.mul(.45).add(1)), grading);
    m.roughnessNode = mix(float(.07), float(.16), illustrated);
    return m; }

  /** A photographed facade: panes sink into the wall and reflect, brick grain appears near the eye, dirt gathers at the foot. */
  facade(m, sheet) {
    const n = new THREE.MeshStandardNodeMaterial(), map = m.map, u0 = uv(), same = this.windows?.same?.[sheet] ?? sheet, has = this.windows?.list?.includes(same); map.anisotropy = 16; if (m.alphaTest || m.transparent) { n.alphaTest = .5; n.side = THREE.DoubleSide; }
    const plain = { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, foot = smoothstep(3.2, 0, P.y.add(mx_fractal_noise_float(P.mul(vec3(.8, .5, .8)), 3).mul(1.4))), run = smoothstep(.2, .8, mx_noise_float(vec3(P.x.add(P.z).mul(2.7), P.y.mul(.18), 5))), near = smoothstep(26, 5, positionView.z.negate());
    const wallAt = vec2(P.x.add(P.z), P.y).div(1.32), brick = texture(this.tex("tex/brick_wall_001/diff-1k.jpg", true), wallAt).rgb, grain = dot(brick, vec3(.3, .59, .11)).div(.18).clamp(.72, 1.22), upright = smoothstep(.7, .4, normalWorldGeometry.y.abs());
    if (!has) { const c = texture(map, u0); n.colorNode = c.rgb.mul(mix(float(1), grain, near.mul(.55).mul(upright))).mul(float(1).sub(foot.mul(.35))).mul(float(1).sub(run.mul(.12))); if (n.alphaTest) n.opacityNode = c.a; n.roughnessNode = float(.86); n.metalnessNode = float(0); return n; }
    const holes = this.tex(`kit/relief/${same}-h.png`, false, true, plain), sizes = this.tex(`kit/relief/${same}-s.png`, false, true, plain), rel = this.tex(`kit/relief/${same}-n.png`, false, true, { flipY: false });
    const blunt = texture(map, u0).bias(4).rgb, plainWall = texture(this.tex(`kit/relief/${same}-s.png`, false, true, plain), u0).b.mul(near).mul(upright);
    const parts = Fn(() => { // x: colour u, y: colour v, z: how deep inside (0 wall, 1 pane), w: shade
      const h = texture(holes, u0), s = texture(sizes, u0), kind = h.b.mul(255), inside = step(.5, kind), px = dFdx(positionView), py = dFdy(positionView), ux = dFdx(u0), uy = dFdy(u0), det = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)), T = px.mul(uy.y).sub(py.mul(ux.y)).div(det), B = py.mul(ux.x).sub(px.mul(uy.x)).div(det), V = normalize(positionView.negate()), vn = max(dot(V, normalView), .1), depth = select(kind.greaterThan(230), float(.07), float(.20));
      const du = dot(V, T).div(dot(T, T)).mul(depth).div(vn).negate(), dv = dot(V, B).div(dot(B, B)).mul(depth).div(vn).negate(), w = max(s.r.mul(1020 / 1024), .002), t = max(s.g.mul(1020 / 1024), .002), q = vec2(h.r.add(du.div(w)), h.g.add(dv.div(t))), out = max(max(q.x.negate(), q.x.sub(1)), max(q.y.negate(), q.y.sub(1))), pane = smoothstep(.02, -.005, out), top = smoothstep(.0, .22, q.y.mul(t).div(.12).clamp(0, 1)), side = smoothstep(0, 1, min(q.x, float(1).sub(q.x)).mul(w).div(.02).clamp(0, 1)), fade = smoothstep(70, 35, positionView.z.negate());
      const move = inside.mul(fade); return vec4(u0.x.add(du.mul(pane).mul(move)), u0.y.add(dv.mul(pane).mul(move)), inside.mul(pane), mix(float(1), mix(float(.42), top.mul(.4).add(side.mul(.2)).add(.4), pane), move)); })().toVar();
    const wall = texture(map, parts.xy), glassy = parts.z.mul(step(texture(holes, u0).b.mul(255), 180)), soft = texture(rel, u0), nn = soft.xy.mul(2).sub(1), c = mix(wall.rgb, blunt.mul(dot(brick, vec3(.3, .59, .11)).div(.17).clamp(.35, 1.7)).mul(brick.div(dot(brick, vec3(.3, .59, .11)).add(.02)).mul(.35).add(.65)), plainWall.mul(float(1).sub(parts.z))).mul(parts.w);
    n.colorNode = mix(c.mul(float(1).sub(foot.mul(.35))).mul(float(1).sub(run.mul(.12))), wall.rgb.mul(.55), glassy); if (n.alphaTest) n.opacityNode = wall.a; n.roughnessNode = mix(float(.86), float(.09), glassy); n.metalnessNode = float(0); n.normalNode = normalMap(vec4(nn.x.mul(float(1).sub(glassy)).mul(.5).add(.5), nn.y.mul(float(1).sub(glassy)).mul(.5).add(.5), 1, 1), vec2(smoothstep(3, 16, positionView.z.negate()).mul(1.3).add(.1)));
    // at night most rooms are lit, each in its own colour; shops more often and brighter
    const id = texture(holes, u0).b.mul(255).add(.5).floor(), room = id.add(floor(u0.x).mul(17)).add(floor(u0.y).mul(31)).add(float(instanceIndex).mul(7.3)), dice = fract(sin(room.mul(12.9898)).mul(43758.5453)), dice2 = fract(sin(room.mul(78.233)).mul(12543.123)), shop = step(120.5, id).mul(step(id, 180.5)), lampOn = mix(step(.52, dice), step(.22, dice), shop), tone = mix(vec3(1, .50, .17), vec3(1, .76, .48), dice2), body = dot(wall.rgb, vec3(.3, .59, .11)).mul(1.8).add(.16);
    n.emissiveNode = tone.mul(body).mul(glassy).mul(lampOn).mul(mix(float(3.4), float(4.6), shop)).mul(dice2.mul(.7).add(.5)).mul(this.night); return n; }

  /** Our own street furniture: two tiled surfaces, times colour, times baked shade. */
  street(m) { this.streetSkins ??= new Map(); if (this.streetSkins.has(m.name)) return this.streetSkins.get(m.name); const n = m.name, l = this.furniture?.[n] ?? {}, vc = attribute("color", "vec4"); let q; if (n === "glazing") { q = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0e10, roughness: .08, transparent: true, depthWrite: false }); q.opacityNode = mix(float(.24), float(.9), float(1).sub(normalView.dot(positionViewDirection).abs()).pow(4)); } else if (/^lens/.test(n)) { q = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(...(l.baseColorFactor ?? [1, 1, 1]).slice(0, 3)), roughness: .3 }); } else { q = new THREE.MeshStandardNodeMaterial({ metalness: 0 }); const pic = (f, srgb) => (f ? this.tex("furniture/" + f, srgb, true, { flipY: false }) : null); q.map = pic(l.diff, true); q.normalMap = pic(l.nor_gl, false); q.roughnessMap = pic(l.arm, false); q.normalScale.set(.6, .6); const grime = mx_noise_float(P.mul(vec3(2.4, 1.6, 2.4))).mul(.14).add(1); q.colorNode = texture(q.map).rgb.mul(1.5).mul(vc.rgb).mul(vc.a.mul(.75).add(.25)).mul(grime); q.aoNode = vc.a; } this.streetSkins.set(n, q); return q; }
  /** Our own houses: tiled surface, times the colour baked into the shape, times baked shade. Every house differs a little in tone. */
  nyc(m, fitted = false) { const room = fitted && /room/.test(m.name), key = room ? m.name + ":fitted" : m.name; this.houseSkins ??= new Map(); if (this.houseSkins.has(key)) return this.houseSkins.get(key); const out = this.house_(m, room); this.houseSkins.set(key, out); return out; }
  house_(m, fitted) { const n = m.name, tone = hash(instanceIndex.add(3)), vc = attribute("color", "vec4"), u1 = attribute("uv1", "vec2"), dice = fract(sin(u1.x.mul(91.7).add(float(instanceIndex).mul(3.17))).mul(43758.5)), dice2 = fract(dice.mul(17.3));
    if (/glass/.test(n)) { const g = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0e10, roughness: .04, metalness: 0, transparent: true, depthWrite: false }), f = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(4); g.opacityNode = mix(mix(float(.60), float(.30), u1.y), float(.97), f); return g; }
    const q = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }); const l = this.house?.[n], pic = (f, srgb) => f ? this.tex("buildings/tex/" + f, srgb, true, { flipY: false }) : null; if (l) { q.map = pic(l.map, true); q.normalMap = pic(l.normal, false); q.roughnessMap = pic(l.arm, false); q.normalScale.set(l.strength ?? 1, l.strength ?? 1); } const base = q.map ? texture(q.map).rgb : vec3(1), foot = smoothstep(2.6, 0, P.y.add(mx_noise_float(P.mul(vec3(.9, .6, .9))).mul(.9))), shade = vc.a.mul(.75).add(.25);
    let pigment = vc.rgb;
    if (n === "nyc_wood_painted") {
      q.userData.shopPaint = true;
      const wear = smoothstep(.19, .43, mx_noise_float(P.mul(vec3(7, 9, 7)))).mul(.46).add(foot.mul(.16));
      pigment = mix(vc.rgb, vec3(.215, .176, .129), wear);
    }
    q.colorNode = base.mul(vec3(m.color.r, m.color.g, m.color.b)).mul(pigment).mul(shade).mul(/brick|stone|paint/.test(n) ? tone.mul(.30).add(.84) : 1).mul(float(1).sub(foot.mul(.28)));
    if (/brick|stone|paint/.test(n)) {
      const pores = stipple(vec2(P.x.add(P.z), P.y).mul(.31));
      const patina = shade.mul(.28).add(.69).add(pores.mul(.29));
      q.colorNode = q.colorNode.mul(mix(float(1), patina, illustrated));
    }
    q.aoNode = vc.a;
    if (/room/.test(n)) { const occupied = step(mix(float(.50), float(.12), u1.y), dice), on = fitted ? mix(occupied, float(1), step(.5, u1.y)) : occupied; q.emissiveNode = base.mul(vc.rgb).add(.10).mul(mix(vec3(1, .52, .20), vec3(1, .78, .50), dice2)).mul(on).mul(mix(float(1.5), float(1.2), u1.y)).mul(this.night); }
    else if (/interior/.test(n)) q.emissiveNode = base.mul(vc.rgb).mul(vec3(1, .74, .46)).mul(this.night.mul(1.1).add(.16));
    return q; }

  /** Any other piece: its own material, a little dirtier at the foot. */
  plain(m, o = {}) { if (o.glow === "off") { m.emissive?.set(0); m.emissiveMap = null; m.transparent = false; m.alphaTest = 0; m.opacity = 1; } if (m.map) m.map.anisotropy = 8; m.envMapIntensity = o.env ?? 1; if (m.transparent && o.cut !== false) { m.transparent = false; m.alphaTest = .4; m.side = THREE.DoubleSide; } return m; }
}
