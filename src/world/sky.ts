// @ts-nocheck
// The hour of the day. Sky, haze, sun, shadows, fill light, reflections, lamps and exposure all read one track of numbers, so they always agree.
// The atmosphere itself (src/world/air) is by Prasenjit Nayak, from world-taste / The Golden Line, MIT licence: src/world/air/LICENSE.
import * as THREE from "three/webgpu";
import { float, vec2, vec3, mix, smoothstep, texture, uv, uniform, attribute, floor } from "three/tsl";
import { CSMShadowNode } from "three/addons/csm/CSMShadowNode.js";
import { createAtmosphere } from "./air/atmosphere.js";
import { createNoiseTextures } from "./air/noise-textures.js";

/** West along the avenues and a little to the river: in the evening the sun stands at the end of the street. */
const AZIMUTH = -Math.PI / 2 + .2;
// h: hour. fog per metre. lamps: street lamps, signs and rooms. Colours are what a camera sees, not light temperatures.
const day = { valleyDensity: 0, groundFill: 1, stars: 0 }, dark = { ...day };
const track = [
  { h: 0, ...dark, sunElevation: -9, sunIntensity: .45, hemiIntensity: 2.0, fogDensity: .0010, exposure: 1.30, lamps: 1, cloudAmount: .42, glow: .25, stars: .8, sunColor: 0x7c8cc8, skyZenith: 0x070d1e, skyMid: 0x121a33, skyHorizonSun: 0x3a3246, skyHorizonAway: 0x1a2340, skyGlow: 0x4a3c50, fogSun: 0x2c2a3c, fogAway: 0x182036, hemiSky: 0x394c86, hemiGround: 0x2a2018, cloudLit: 0x34304a, cloudShade: 0x10162a },
  { h: 5, ...dark, sunElevation: -8, sunIntensity: .45, hemiIntensity: 2.0, fogDensity: .0011, exposure: 1.30, lamps: 1, cloudAmount: .42, glow: .3, stars: .6, sunColor: 0x7c8cc8, skyZenith: 0x0a1228, skyMid: 0x19233f, skyHorizonSun: 0x574a5c, skyHorizonAway: 0x212e4c, skyGlow: 0x5c4658, fogSun: 0x3a3448, fogAway: 0x1f2a44, hemiSky: 0x425490, hemiGround: 0x2a2220, cloudLit: 0x453e58, cloudShade: 0x161d34 },
  { h: 6.1, ...day, sunElevation: 1, sunIntensity: 1.7, hemiIntensity: 1.9, fogDensity: .0014, exposure: 1.12, lamps: .7, cloudAmount: .46, glow: .8, stars: .05, sunColor: 0xff9a70, skyZenith: 0x3a5688, skyMid: 0x8a93b4, skyHorizonSun: 0xffb48c, skyHorizonAway: 0x9c94ae, skyGlow: 0xffa078, fogSun: 0xd8a68e, fogAway: 0x8a8aa4, hemiSky: 0x8a98c8, hemiGround: 0x6a584c, cloudLit: 0xffb09a, cloudShade: 0x6a6a86 },
  { h: 7.6, ...day, sunElevation: 13, sunIntensity: 4.6, hemiIntensity: 1.1, fogDensity: .0011, exposure: .98, lamps: 0, cloudAmount: .42, glow: .8, sunColor: 0xffdcae, skyZenith: 0x4478b4, skyMid: 0x9cbbd4, skyHorizonSun: 0xf8dfc0, skyHorizonAway: 0xcbd2d8, skyGlow: 0xffd8a0, fogSun: 0xe4cfb4, fogAway: 0xb0bcc8, hemiSky: 0xa9c0e6, hemiGround: 0x9a8468, cloudLit: 0xfff0dc, cloudShade: 0x9aa4b4 },
  { h: 12.5, ...day, sunElevation: 54, sunIntensity: 5.2, hemiIntensity: 1.0, fogDensity: .00103, exposure: .86, lamps: 0, cloudAmount: .44, glow: .3, sunColor: 0xfff2de, skyZenith: 0x2a62ae, skyMid: 0x74a8da, skyHorizonSun: 0xcfe0ec, skyHorizonAway: 0xbcd4e8, skyGlow: 0xfff2dc, fogSun: 0xc6d6e4, fogAway: 0xaec6dc, hemiSky: 0xa4b4cc, hemiGround: 0x8e7e70, cloudLit: 0xffffff, cloudShade: 0xa4b2c6 },
  { h: 16, ...day, sunElevation: 29, sunIntensity: 5.4, hemiIntensity: 1.0, fogDensity: .00085, exposure: .92, lamps: 0, cloudAmount: .45, glow: .6, sunColor: 0xffe4b8, skyZenith: 0x3a6cae, skyMid: 0x8ab0d2, skyHorizonSun: 0xe8dcc8, skyHorizonAway: 0xc6d2dc, skyGlow: 0xffe0b0, fogSun: 0xdccdb8, fogAway: 0xb2c0cc, hemiSky: 0xacc2e4, hemiGround: 0x9e8464, cloudLit: 0xfff4e0, cloudShade: 0x9aa4b6 },
  { h: 17.8, ...day, sunElevation: 11.5, sunIntensity: 5.8, hemiIntensity: 1.0, fogDensity: .0010, exposure: .98, lamps: .06, cloudAmount: .46, glow: 1, sunColor: 0xffcc91, skyZenith: 0x537aa9, skyMid: 0xa8b2bb, skyHorizonSun: 0xf6cd98, skyHorizonAway: 0xe3cbac, skyGlow: 0xffbd72, fogSun: 0xe9bd8c, fogAway: 0xc3b1a6, hemiSky: 0x9aafcf, hemiGround: 0x8e7860, cloudLit: 0xffe0b6, cloudShade: 0x93929f },
  { h: 18.6, ...day, sunElevation: 6, sunIntensity: 5.4, hemiIntensity: 1.0, fogDensity: .0011, exposure: 1.02, lamps: .35, cloudAmount: .48, glow: 1.15, sunColor: 0xffac5e, skyZenith: 0x48699c, skyMid: 0x949db2, skyHorizonSun: 0xffbd78, skyHorizonAway: 0xc4aca8, skyGlow: 0xffa653, fogSun: 0xea9f68, fogAway: 0xa19dac, hemiSky: 0x93a8d2, hemiGround: 0x7f5b3c, cloudLit: 0xffc08a, cloudShade: 0x7f7890 },
  { h: 19.2, ...day, sunElevation: 1.8, sunIntensity: 3, hemiIntensity: 1.7, fogDensity: .0011, exposure: 1.10, lamps: .7, cloudAmount: .5, glow: 1.25, sunColor: 0xff7a34, skyZenith: 0x3d5880, skyMid: 0x8a8b92, skyHorizonSun: 0xff8c44, skyHorizonAway: 0x93809e, skyGlow: 0xff7a30, fogSun: 0xc48a72, fogAway: 0x7a7494, hemiSky: 0x8e92c2, hemiGround: 0x6a4f3e, cloudLit: 0xff8d58, cloudShade: 0x584f73 },
  { h: 19.8, ...day, sunElevation: -1.4, sunIntensity: .62, hemiIntensity: 2.1, fogDensity: .0010, exposure: 1.16, lamps: .92, cloudAmount: .5, glow: .9, stars: .08, sunColor: 0xff6a46, skyZenith: 0x233763, skyMid: 0x51598a, skyHorizonSun: 0xe8784e, skyHorizonAway: 0x5d628c, skyGlow: 0xf2663a, fogSun: 0x8c6c7c, fogAway: 0x51587c, hemiSky: 0x6a7ab4, hemiGround: 0x3c3944, cloudLit: 0xe97a6a, cloudShade: 0x353a5c },
  { h: 20.6, ...dark, sunElevation: -4.4, sunIntensity: .4, hemiIntensity: 2.1, fogDensity: .0010, exposure: 1.24, lamps: 1, cloudAmount: .46, glow: .55, stars: .4, sunColor: 0x8a8fd0, skyZenith: 0x142348, skyMid: 0x2e3d6c, skyHorizonSun: 0x9c6270, skyHorizonAway: 0x34426c, skyGlow: 0xb05a58, fogSun: 0x584a66, fogAway: 0x2f3b61, hemiSky: 0x4d609c, hemiGround: 0x2a2a38, cloudLit: 0x84607a, cloudShade: 0x222b4a },
]; track.push({ ...track[0], h: 22.2 }, { ...track[0], h: 24 });
track.push({ ...track[0], h: 24 });
const isColor = (k) => /^(sunColor|sky|fogSun|fogAway|hemiSky|hemiGround|cloudLit|cloudShade)/.test(k), keys = track.map((k) => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, isColor(n) ? new THREE.Color(v) : v])));
export const HOURS = { morning: 7.6, day: 12.5, afternoon: 16, gold: 18.1, sunset: 19.1, dusk: 19.8, night: 22.5 };
/** Far edge of each shadow square in metres. The last one holds only things that never move, so it is drawn rarely. */
const cobalt = new THREE.Color(0x3c6cbb), ivory = new THREE.Color(0xffedce);
const SPLITS = [20, 78, 330], MOVING = 2, STILL = 3;

export class Sky {
  constructor({ scene, renderer, camera, night, morningDamp }) {
    Object.assign(this, { scene, renderer, camera, night, morningDamp }); this.p = {}; for (const [n, v] of Object.entries(keys[0])) this.p[n] = v.isColor ? v.clone() : v; this.hour = 18; this.weather = "Fair"; this.speed = 0; this.tick = 0;
    this.air = createAtmosphere({ renderer, scene, textures: createNoiseTextures(), sunAzimuth: AZIMUTH, haze: 30 });
    const s = this.sun = new THREE.DirectionalLight(0xffffff, 5); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); Object.assign(s.shadow.camera, { near: 1, far: 1600 }); s.shadow.bias = -.00004; s.shadow.normalBias = .02; s.shadow.radius = 1.6; scene.add(s, s.target); this.fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(this.fill);
    const csm = this.csm = new CSMShadowNode(s, { cascades: SPLITS.length, maxFar: SPLITS.at(-1), mode: "custom", lightMargin: 420, customSplitsCallback: (_n, _near, far, out) => { for (const x of SPLITS) out.push(Math.min(1, x / far)); } }); csm.fade = true; csm._init({ camera, renderer }); s.shadow.shadowNode = csm;
    csm.lights.forEach((l, i) => { const h = l.shadow; h.autoUpdate = false; h.needsUpdate = true; h.radius = [1.6, 2.2, 2][i]; h.normalBias = [.02, .05, .18][i]; const m = h.camera.layers; m.set(0); if (i < 2) m.enable(MOVING); else m.set(STILL); }); this.near = camera.projectionMatrix.elements.slice(); }
  set(hour) { this.hour = (((typeof hour === "string" ? HOURS[hour] ?? Number(hour) : hour) % 24) + 24) % 24; this.apply(true); }
  /** 0 none, 1 low, 2 high, 3 ultra */
  shadows(level) { this.shade = level; const size = [512, 1024, 2048, 3072][level]; this.csm.lights.forEach((l) => { l.shadow.mapSize.set(size, size); l.shadow.intensity = level ? 1 : 0; l.shadow.needsUpdate = true; }); }
  next() { const l = Object.values(HOURS); this.set(l.find((h) => h > this.hour + .05) ?? l[0]); }
  apply(force = false) { const h = this.hour; let i = 0; while (i < keys.length - 2 && h > keys[i + 1].h) i++; const a = keys[i], b = keys[i + 1], t = (h - a.h) / (b.h - a.h), p = this.p; for (const n in a) if (a[n].isColor) p[n].copy(a[n]).lerp(b[n], t); else p[n] = a[n] + (b[n] - a[n]) * t;
    if (this.illustrated) {
      const day = 1 - p.lamps;
      p.skyZenith.multiplyScalar(1 - day * .18);
      p.skyZenith.b *= 1.20;
      p.skyMid.lerp(cobalt, day * .40);
      p.skyHorizonAway.lerp(cobalt, day * .13);
      p.fogAway.lerp(cobalt, day * .16);
      p.cloudLit.lerp(ivory, day * .29);
      p.cloudShade.lerp(cobalt, day * .21);
    }
    if (this.weather !== "Fair") {
      const damp = this.weather === "Damp";
      p.cloudAmount = damp ? .9 : .78;
      p.sunIntensity *= damp ? .28 : .45;
      p.hemiIntensity *= .85;
      p.fogDensity *= damp ? 2.5 : 1.6;
      p.glow *= .35;
      p.stars *= .15;
      p.skyZenith.lerp(p.skyMid, .45);
      p.skyHorizonSun.lerp(p.skyHorizonAway, .65);
      p.cloudLit.lerp(p.cloudShade, .45);
    }
    p.t = h / 6; this.air.apply(p); const d = this.air.uniforms.lightDir.value; this.sun.position.copy(d).multiplyScalar(600); this.sun.target.position.set(0, 0, 0); this.sun.color.copy(p.sunColor); this.sun.intensity = p.sunIntensity; this.fill.color.copy(p.hemiSky); this.fill.groundColor.copy(p.hemiGround); const dark = p.lamps * p.lamps;
    this.fill.intensity = p.hemiIntensity * (.94 + .29 * dark);
    this.scene.environmentIntensity = .80 + .18 * dark;
    this.renderer.toneMappingExposure = p.exposure * (1.20 + .10 * dark) * (this.bright ?? 1);
    this.night.value = p.lamps;
    this.morningDamp.value = this.weather === "Damp" ? .22 : .10 * Math.max(0, 1 - Math.abs(h - 6) / 4); if (force) { this.air.update(0, p, true); this.csm.lights.forEach((l) => { l.shadow.needsUpdate = true; }); } }
  /** Once a frame, before drawing. */
  update(dt) { const c = this.camera, e = c.projectionMatrix.elements; if (this.speed) { this.hour = (this.hour + dt * this.speed / 3600) % 24; this.apply(); } this.air.update(dt, this.p); if (c.aspect !== this.aspect) { this.aspect = c.aspect; const f = c.fov; c.fov = 80; c.updateProjectionMatrix(); this.csm.updateFrustums(); c.fov = f; c.updateProjectionMatrix(); } /* the shadow squares fit the widest view, so that a changing lens never moves them */ const l = this.csm.lights, k = this.tick++; if (this.shade === 0) return; l[0].shadow.needsUpdate = true; if (k % 2 === 0) l[1].shadow.needsUpdate = true; if (k % 4 === 1) l[2].shadow.needsUpdate = true; }
}
/** Things that never move cast into the far shadow too. */
export const still = (o) => { o.layers.enable(STILL); return o; };

const names = [["DELI", "#ff5a36"], ["BAR", "#ff2f6d"], ["PAWN", "#ffc531"], ["HOTEL", "#4cc3ff"], ["SLICE", "#ff4b3e"], ["NAILS", "#ff6ad5"], ["LIQUOR", "#7dff7a"], ["DINER", "#ff3b30"], ["TATTOO", "#a77bff"], ["LAUNDRY", "#5ad1ff"], ["RECORDS", "#ffd23f"], ["BOOKS", "#9fe870"], ["KEYS", "#ffb03a"], ["BAKERY", "#ffd9a0"], ["REPAIR", "#6ee7ff"], ["OPEN", "#ff4242"]];
/** Signs that stick out from the shops: tubes of light on a dark board. places: [x, y, z, ry] with ry the way the shop faces. */
export function signs(scene, places, night, pick) {
  const S = 2048, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, S, S); names.forEach(([t, col], i) => { const u = (i % 8) * 256, v = Math.floor(i / 8) * 1024; x.save(); x.beginPath(); x.rect(u, v, 256, 1024); x.clip(); x.strokeStyle = col; x.lineWidth = 9; x.shadowColor = col; x.shadowBlur = 26; x.strokeRect(u + 22, v + 22, 212, 980); x.fillStyle = col; x.textAlign = "center"; x.textBaseline = "middle"; const step = Math.min(210, 900 / t.length), size = Math.min(200, step * .98); x.font = `700 ${size}px "Futura","Avenir Next Condensed","Helvetica Neue",sans-serif`; [...t].forEach((l, k) => { const y = v + 512 + (k - (t.length - 1) / 2) * step; for (let n = 0; n < 2; n++) x.fillText(l, u + 128, y, 190); }); x.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const H = 3, W = .75, box = new THREE.BoxGeometry(.16, H, W), cell = new Float32Array(places.length); places.forEach((_, i) => { cell[i] = pick(names.length); }); box.setAttribute("cell", new THREE.InstancedBufferAttribute(cell, 1));
  const m = new THREE.MeshStandardNodeMaterial({ roughness: .5 }), n = attribute("cell"), u = uv(), at = vec2(u.x.add(n.mod(8)).div(8), float(1).sub(float(1).sub(u.y).add(floor(n.div(8))).div(2))), ink = texture(t, at).rgb, flat = attribute("side"); { const q = box.attributes.normal, s = new Float32Array(q.count); for (let i = 0; i < q.count; i++) s[i] = Math.abs(q.getX(i)) > .5 ? 1 : 0; box.setAttribute("side", new THREE.BufferAttribute(s, 1)); } m.colorNode = mix(vec3(.02), ink.mul(.5).add(.015), flat); m.emissiveNode = ink.mul(flat).mul(mix(float(.35), float(5.5), night)); m.metalnessNode = float(.1);
  const im = new THREE.InstancedMesh(box, m, places.length), o = new THREE.Object3D(); places.forEach(([a, b, d, ry], i) => { o.position.set(a + Math.sin(ry) * (W / 2 + .18), b, d + Math.cos(ry) * (W / 2 + .18)); o.rotation.y = ry; o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.castShadow = true; im.frustumCulled = false; scene.add(im);
  // colour that the sign throws on the pavement
  const gm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), tint = new Float32Array(places.length * 3), k = new THREE.Color(); places.forEach((_, i) => { k.set(names[cell[i]][1]); tint.set([k.r, k.g, k.b], i * 3); }); const g = new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2); g.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3)); gm.colorNode = attribute("tint").mul(smoothstep(1, 0, uv().sub(.5).length().mul(2)).pow(2)).mul(night.sub(.3).max(0)).mul(.55); const pool = new THREE.InstancedMesh(g, gm, places.length); places.forEach(([a, , d, ry], i) => { o.position.set(a + Math.sin(ry) * 1.6, .18, d + Math.cos(ry) * 1.6); o.rotation.y = 0; o.updateMatrix(); pool.setMatrixAt(i, o.matrix); }); pool.frustumCulled = false; pool.renderOrder = 3; scene.add(pool);
}

const shopNames = { station: ["HARBOR POLICE"], deli: ["ORCHARD DELI", "CORNER GROCERY"], laundry: ["SUDS & SONS", "PIKE LAUNDRY"], barber: ["REED BARBER", "SHARP CUTS"], bookshop: ["MERCER BOOKS", "SECOND PAGE"], bakery: ["PORTER BAKERY", "RISE & CRUST"], hardware: ["HARBOR ARMS", "HARBOR ARMS"], diner: ["WHARF DINER", "HALF HOUR DINER"], bar: ["SWITCHYARD", "THE LAST STOP"] };
/** Names over the shops, painted on their boards: [x, y, z, ry, wide, high, kind]. */
export function fascias(scene, list, night) { const all = Object.values(shopNames).flat(), W = 2048, row = 128, c = document.createElement("canvas"); c.width = W; c.height = row * 16; const x = c.getContext("2d"); x.textAlign = "center"; x.textBaseline = "middle"; const looks = [["#f3ead2", '700 92px "Futura","Avenir Next Condensed",sans-serif'], ["#e8c25a", '700 88px Georgia,serif'], ["#ffffff", '800 90px "Helvetica Neue",Arial,sans-serif']]; all.forEach((t, i) => { const [col, font] = looks[i % 3]; if (t === "HARBOR POLICE") { x.fillStyle="#102346"; x.fillRect(0,i*row,W,row); } x.font = font; x.fillStyle = col; x.fillText([...t].join("\u200a"), W / 2, row * (i + .5) + 4); }); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = new THREE.PlaneGeometry(1, 1), at = new Float32Array(list.length * 2), o = new THREE.Object3D(), m = new THREE.MeshStandardNodeMaterial({ roughness: .6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), cell = attribute("cell", "vec2"), q = uv(), t = texture(tex, vec2(q.x.sub(.5).mul(cell.y).add(.5), float(1).sub(cell.x.add(float(1).sub(q.y)).div(16)))); m.colorNode = t.rgb; m.opacityNode = t.a; m.emissiveNode = t.rgb.mul(night).mul(.7); const im = new THREE.InstancedMesh(g, m, list.length); list.forEach(([X, Y, Z, ry, w, h, kind], i) => { const names = shopNames[kind] ?? ["OPEN"], n = names[Math.floor(Math.abs(X * 7.3 + Z * 3.1)) % names.length], wide = Math.min(w * .92, h * 9), tall = Math.min(h * .92, .62); at[i * 2] = all.indexOf(n); at[i * 2 + 1] = Math.min(1, wide / tall / 16); o.position.set(X, Y, Z); o.rotation.y = ry; o.scale.set(wide, tall, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); g.setAttribute("cell", new THREE.InstancedBufferAttribute(at, 2)); im.receiveShadow = true; im.frustumCulled = false; im.renderOrder = 2; scene.add(im); }
