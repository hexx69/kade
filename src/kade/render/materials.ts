// @ts-nocheck
// Ink materials, copied from lab/ink.ts with flat tones. Each object writes `albedo` (colour, tone) and `shape`
// (view normal, hatch); the light pass is white Lambert, and composite.ts turns the three into the print.
import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, color, float, floor, fract, int, length, log2, max, mix, mrt, normalGeometry, normalView, normalViewGeometry, normalWorld, positionGeometry, positionLocal, positionWorld, select, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { noise } from "./noise.ts";

export const UNLIT = vec4(0, 0, 0, 0);
/** The face of a box a point belongs to, so hatching lies flat without texture coordinates. */
export const flat = (p, n) => { const a = abs(n); return select(a.y.greaterThan(.62), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)); };
/**
 * Engraver's lines that belong to the surface. Going away, every second line thins out and is gone when the spacing
 * has doubled, while the others keep their place: no distance has an edge, so no sphere shows round the camera.
 * All lines together always cover the same share of the paper.
 */
export const hatch = Fn(([q, dist]) => {
  const reach = max(dist, .5).mul(.0052), l = log2(reach), k = floor(l), f = fract(l), s = k.exp2();
  const across = q.x.add(q.y.mul(.9)).add(noise(q.mul(1.7)).mul(.012)), n = floor(across.div(s).add(.5));
  // Half the width of a line, in metres. An odd line has what is left of it at this distance.
  const odd = fract(n.mul(.5)).mul(2), width = reach.mul(.2).mul(mix(1, f.oneMinus().exp2().sub(1), odd));
  const off = abs(across.sub(n.mul(s))), soft = reach.mul(.075);
  const line = smoothstep(width.add(soft), width.sub(soft), off).mul(smoothstep(0, soft, width));
  const gap = (size) => smoothstep(-.25, .30, noise(vec2(q.x.sub(q.y).mul(1.3).div(size).mul(.05), q.x.add(q.y).div(size).mul(.45))));
  return line.mul(mix(gap(s), gap(s.mul(2)), f));
});
export function ink(base, tone = float(1), murk = float(0)) {
  const m = new THREE.MeshLambertNodeMaterial();
  m.colorNode = vec3(1);
  m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(flat(positionWorld, normalWorld), length(positionWorld.sub(cameraPosition)))).mul(murk.oneMinus()) });
  return m;
}
/** For figures that move and bend: the hatching is pinned to the body as modelled, so it does not swim. */
export function skinned(base, tone, width = 1) {
  const m = new THREE.MeshLambertNodeMaterial();
  m.colorNode = vec3(1);
  m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(flat(positionGeometry, normalGeometry), length(positionWorld.sub(cameraPosition))).mul(width)) });
  return m;
}
export function unlit(colour, options = {}) {
  const m = new THREE.MeshBasicNodeMaterial(options);
  m.colorNode = colour; m.mrtNode = mrt({ albedo: vec4(colour, 1), shape: UNLIT });
  return m;
}
/** Where the sun stands: high and from the left, a little behind the first view. */
export const SUN = [-.45, .76, .47];
/** Seconds of game time, for everything the wind moves. */
export const time = uniform(0);
/** The one wind: a slow lean and a quick flutter, in gusts that travel across the land. */
const wind = (amount) => {
  const p = positionLocal, gust = sin(time.mul(.7).add(p.x.mul(.19)).add(p.z.mul(.13))).mul(.45).add(.8);
  const a = sin(time.mul(1.9).add(p.x.mul(1.7)).add(p.z.mul(1.1))), b = sin(time.mul(3.7).add(p.y.mul(4.3)).add(p.x.mul(2.9)));
  return p.add(vec3(a.mul(.8).add(.5), b.mul(.35), b.mul(.55).add(a.mul(.25))).mul(amount).mul(gust));
};

/**
 * The town's ink: flat colour from the vertices, the drawn tone from one channel of the tone map, warm and cool
 * weathering in large patches. `leaf` keeps the normal of the clump on both sides, `card` cuts leaves out of an
 * atlas, `cloth` turns its normal to whoever looks.
 */
export function town(tones, { kind = "solid", atlas = null, sheets = null, cliff = null, carved = false, roofTrim = false } = {}) {
  const two = kind !== "solid" || roofTrim;
  const m = new THREE.MeshLambertNodeMaterial({ side: two ? THREE.DoubleSide : THREE.FrontSide });
  // Walls are facings with nothing behind them, so they must throw their shadows from the front.
  m.shadowSide = THREE.DoubleSide;
  if (kind === "leaf" || kind === "card") m.normalNode = normalViewGeometry;
  const pick = attribute("pick", "vec4"), tint = attribute("tint", "vec4"), drawn = texture(tones, attribute("uv", "vec2"));
  const P = positionWorld, stain = noise(P.xz.mul(.23).add(vec2(P.y.mul(.31), P.y.mul(.17)))), patch = noise(P.xz.mul(.83).add(vec2(P.y.mul(1.13), 7.3)));
  let base = attribute("color", "vec3").mul(mix(vec3(tint.a), tint.rgb, pick.w));
  base = base.mul(mix(vec3(.93, .955, 1.02), vec3(1.05, 1.0, .925), smoothstep(-.28, .28, stain)));
  let tone;
  if (sheets) {
    const layer = int(floor(attribute("surface", "float").add(.5)));
    const coords = attribute("uv", "vec2").mul(select(layer.greaterThanEqual(7), 2.4, 1));
    const ink = texture(sheets, coords).depth(layer);
    tone = mix(mix(ink.r, ink.g, smoothstep(-.25, -.08, stain)), ink.b, smoothstep(.08, .25, stain));
    const masonry = layer.equal(2).or(layer.equal(3)).or(layer.equal(4));
    const grade = select(P.z.greaterThan(0), 4, 0);
    const foot = smoothstep(.51, .025, P.y.sub(grade)).mul(smoothstep(-.18, .29, patch));
    const damp = select(masonry, foot, 0);
    base = base.mul(mix(vec3(1), vec3(.66, .72, .51), damp));
    tone = tone.mul(damp.mul(.24).oneMinus());
  } else {
    tone = mix(float(1), drawn.r, pick.x).mul(mix(float(1), drawn.g, pick.y)).mul(mix(float(1), drawn.b, pick.z));
  }
  tone = tone.mul(smoothstep(.23, .38, patch).mul(.16).oneMinus());
  if (cliff) {
    const marks = texture(cliff, attribute("uv", "vec2")).r;
    const paper = carved ? marks : mix(.54, .86, smoothstep(.35, .53, marks)).add(smoothstep(.57, .85, marks).mul(.14));
    const distance = length(P.sub(cameraPosition));
    // The cliff's recesses carry the same drawing into the distance, with reflected light between the cuts.
    const afar = carved ? float(0) : smoothstep(85, 245, distance);
    const cut = mix(smoothstep(.035, carved ? .17 : .29, marks), smoothstep(.02, .55, marks), afar);
    const haze = smoothstep(100, 450, distance).mul(.11);
    base = mix(base, vec3(.62, .74, .88), haze).mul(mix(mix(.025, .36, afar), 1, cut));
    const bed = P.y.add(P.x.mul(.09)).add(stain.mul(.95)).div(5.3).fract();
    const seam = smoothstep(.93, .99, bed).mul(smoothstep(-.22, .24, patch)).mul(.23);
    const facing = normalWorld.dot(vec3(...SUN).normalize());
    const undercut = smoothstep(-.43, -.1, facing);
    const facet = smoothstep(.03, .24, facing);
    const grain = P.x.add(P.z.mul(.61)).add(P.y.mul(.22)).add(stain.mul(1.55)).div(1.16).fract();
    const toolMarks = smoothstep(.78, .97, grain).mul(smoothstep(.07, .35, patch)).mul(.27);
    base = base.mul(mix(mix(.065, .31, afar), mix(.57, 1, facet), undercut));
    tone = carved ? paper : paper.mul(max(seam, toolMarks).oneMinus());
  }
  if (atlas) {
    const card = texture(atlas, attribute("uv", "vec2"));
    const cut = card.a.greaterThan(.45);
    if (roofTrim) {
      const ivy = attribute("ivy", "float").greaterThan(.5);
      tone = select(ivy, card.r, tone);
      m.maskNode = ivy.not().or(cut);
    } else {
      tone = card.r;
      m.maskNode = cut;
    }
  }
  m.colorNode = vec3(1);
  if (kind !== "solid") m.positionNode = wind(attribute("sway", "float"));
  // What is turned from the sun is drawn hatched; only a shadow cast on it is solid ink.
  const away = smoothstep(.08, -.12, normalWorld.dot(vec3(...SUN).normalize()));
  m.emissiveNode = vec3(kind === "leaf" || kind === "card" ? float(.15) : cliff ? float(.18) : away.mul(.14));
  const hatching = hatch(flat(positionWorld, normalWorld), length(positionWorld.sub(cameraPosition)));
  m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), carved ? hatching.mul(.19) : kind === "leaf" || cliff ? hatching.mul(.45) : hatching) });
  return m;
}
export function sky() {
  const height = positionWorld.sub(cameraPosition).normalize().y;
  return unlit(mix(color(0x86addf), color(0x17418f), smoothstep(-.02, .45, height)), { side: THREE.BackSide, depthWrite: false });
}
