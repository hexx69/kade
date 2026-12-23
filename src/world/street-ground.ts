// @ts-nocheck
import { MeshStandardNodeMaterial } from "three/webgpu";
import { illustrated, stipple } from "./illustrated.ts";
import {
  Fn, If, float, vec2, vec3, vec4, mix, step, smoothstep, select, texture, normalMap, normalView,
  positionView, positionViewDirection, positionWorld, normalWorldGeometry,
  mx_noise_float, fract, floor, dot, max, fwidth, hash, mrt, dFdx, dFdy,
  normalize, transformNormalToView,
} from "three/tsl";

const metre = positionWorld.xz;
const distance = positionView.z.negate();
const noise = (uv, scale) => mx_noise_float(uv.mul(scale));
const cellHash = (cell) => hash(cell.x.toInt().mul(1543).add(cell.y.toInt().mul(3581)).add(2147483));
const fadeOut = (inner, outer, value) => float(1).sub(smoothstep(inner, outer, value));
const band = (d, width, feather) => fadeOut(width.sub(feather), width.add(feather), d.abs());
const fixedBand = (d, width, feather) => band(d, float(width), feather);

function streetGrid(X, Z, half) {
  const nearest = (value, lines) => lines.slice(1).reduce((d, line) => {
    const next = value.sub(line).toVar();
    return select(next.abs().lessThan(d.abs()), next, d).toVar();
  }, value.sub(lines[0]).toVar());
  const dx = nearest(metre.x, X), dz = nearest(metre.y, Z);
  const eastWest = dz.abs().lessThan(dx.abs());
  const across = select(eastWest, dz, dx).toVar();
  const approach = select(eastWest, dx, dz).toVar();
  const along = select(eastWest, metre.x, metre.y).toVar();
  const axis = select(eastWest, vec2(metre.x, metre.y), vec2(metre.y, metre.x)).toVar();
  const xLeg = metre.x.greaterThan(X[0]).and(metre.x.lessThan(X.at(-1)));
  const zLeg = metre.y.greaterThan(Z[0]).and(metre.y.lessThan(Z.at(-1)));
  const leg = select(select(eastWest, xLeg, zLeg), float(1), float(0));
  return { across, approach, along, axis, leg, eastWest, edge: across.abs().sub(half) };
}

function stripes(grid, half, grit) {
  const { across, approach, along, leg, eastWest } = grid;
  const lateralAA = fwidth(across).mul(.65).clamp(.004, .12);
  const alongAA = fwidth(approach).mul(.65).clamp(.005, .15);
  const run = approach.abs();
  const stopAt = half + 4.4;
  const beyond = smoothstep(stopAt + .58, stopAt + .80, run).mul(leg);
  const lane = across.abs();
  const brokenEdge = grit.mul(.022);
  const double = fixedBand(lane.sub(.126), .055, lateralAA.add(.005)).mul(beyond);
  const dash = fixedBand(fract(along.div(5.6)).sub(.5).mul(5.6), 1.05, alongAA);
  const parking = fixedBand(lane.sub(half - 2.25).add(brokenEdge), .054, lateralAA).mul(dash).mul(beyond);
  const cross = fixedBand(run.sub(half + 2), 1.26, alongAA)
    .mul(fixedBand(fract(across.div(1.15).add(.5)).sub(.5).mul(1.15), .245, lateralAA))
    .mul(fadeOut(4.87, 5.0, lane)).mul(leg);
  // Traffic keeps right. Only the lane approaching a junction gets its stop line and arrow.
  const inbound = select(eastWest, across.mul(approach).lessThan(0), across.mul(approach).greaterThan(0));
  const stop = fixedBand(run.sub(stopAt), .19, alongAA).mul(fixedBand(lane.sub(1.76), 1.60, lateralAA));
  const arrowX = lane.sub(1.72).abs(), arrowY = run.sub(stopAt + 5.8);
  const head = smoothstep(-.52, -.47, arrowY).mul(fadeOut(.16, .24, arrowY))
    .mul(band(arrowX, arrowY.add(.51).mul(.52).max(0), lateralAA));
  const shaft = fixedBand(arrowY.sub(.50), .65, alongAA).mul(fixedBand(arrowX, .105, lateralAA));
  const arrow = max(head, shaft);
  const white = max(max(cross, parking), select(inbound, max(stop, arrow).mul(leg), float(0)));
  // Black aggregate shows through the worn thermoplastic and chips the edges.
  const chips = smoothstep(-.32, .04, grit).mul(.60).add(.36);
  const fade = mix(chips, float(.72), smoothstep(18, 50, distance));
  return { yellow: double.mul(fade), white: white.mul(fade) };
}

export function roadSurface(S, X, Z, half) {
  const m = new MeshStandardNodeMaterial();
  const grid = streetGrid(X, Z, half), near = fadeOut(7, 30, distance);
  const uv = metre.div(3.65), turned = vec2(uv.x.add(uv.y), uv.y.sub(uv.x)).mul(.51).add(.41);
  const diffuse = S.tex("tex/asphalt_02/diff-1k.jpg", true);
  const normal = S.tex("tex/asphalt_02/nor-1k.jpg");
  const scan = texture(diffuse, uv).rgb.toVar();
  const grit = noise(metre, 11).toVar();
  const broad = noise(metre, .13).toVar();
  const broken = noise(metre, 1.15).toVar();
  const antiTile = smoothstep(-.26, .29, broad).mul(.75).add(.13);
  const stone = mix(scan, texture(diffuse, turned).rgb, antiTile).toVar();
  const chip = dot(stone, vec3(.24, .67, .09)).toVar();

  const kerb = fadeOut(.04, .70, grid.edge.abs()).mul(smoothstep(half - .3, half + 2, grid.approach.abs()));
  const track = grid.across.abs().sub(1.72).abs().sub(.72);
  const wheels = fadeOut(.06, .47, track.abs()).mul(smoothstep(half, half + 4, grid.approach.abs()))
    .mul(fadeOut(3.5, 4, grid.across.abs())).mul(broad.mul(.55).add(.8));
  const seam = grid.across.add(broken.mul(.16)).add(.38).abs();
  const tar = fadeOut(.007, .024, seam).mul(smoothstep(.10, .22, broad)).mul(near);
  const repairUV = grid.axis.add(vec2(4.6, 1.19)).div(vec2(17, 4.2));
  const repairCell = floor(repairUV);
  // Crews cut different widths and lengths. Keep the cut inside its cell to hide tile boundaries.
  const length = cellHash(repairCell.add(vec2(31, 79))).toVar();
  const width = cellHash(repairCell.add(vec2(53, 17))).toVar();
  const repairQ = fract(repairUV).sub(vec2(length.mul(.24).add(.38), width.mul(.32).add(.34))).abs();
  const rectangle = max(repairQ.x.mul(width.mul(2.3).add(1.58)), repairQ.y.mul(length.mul(2.8).add(1.88))).add(broken.mul(.075));
  const repair = fadeOut(.46, .51, rectangle).mul(step(.71, cellHash(repairCell)));
  const repairEdge = repair.mul(smoothstep(.425, .484, rectangle));
  const drips = smoothstep(.25, .50, noise(grid.axis.mul(vec2(.43, 1.65)), 1.4))
    .mul(fadeOut(.10, .43, grid.across.abs().sub(1.72).abs()));

  // Water gathers at the edge of the crown and in low spots. A film survives longest before sunrise.
  const pockets = noise(grid.axis.mul(vec2(.24, .70)), 1).add(broad.mul(.43)).add(broken.mul(.10));
  const standing = smoothstep(float(.64).sub(S.morningDamp), float(.74).sub(S.morningDamp), pockets.add(kerb.mul(.30))).toVar();
  const damp = max(standing, smoothstep(.03, .36, pockets.add(kerb.mul(.36))).mul(.78)).toVar();
  const leaf = smoothstep(.34, .49, noise(metre.mul(vec2(12, 8)), 1))
    .mul(kerb).mul(smoothstep(.04, .24, broken)).mul(near);
  const paint = stripes(grid, half, grit.add(chip.sub(.075).mul(4)));

  const base = stone.mul(vec3(.84, .84, .82)).mul(broad.mul(.44).add(.93))
    .mul(wheels.mul(-.26).add(1)).mul(drips.mul(-.45).add(1))
    .mul(repair.mul(length.mul(.49).sub(.22)).add(1)).mul(repairEdge.mul(-.40).add(1))
    .mul(tar.mul(-.58).add(1)).mul(kerb.mul(-.19).add(1));
  const gutter = mix(base, vec3(.092, .058, .024), leaf.mul(.82));
  const marked = mix(mix(gutter, vec3(.63, .39, .045), paint.yellow), vec3(.50, .49, .45), paint.white);
  const ink = stipple(metre.mul(.62)).mul(.34).mul(near);
  m.colorNode = marked.mul(mix(vec3(1), vec3(.42, .43, .44), damp))
    .mul(vec3(1).add(vec3(-.11, -.07, .01).add(ink).mul(illustrated).mul(float(1).sub(paint.white.max(paint.yellow)))));
  m.roughnessNode = mix(float(.92).sub(wheels.mul(.22)), float(.44), damp).mul(standing.mul(-.55).add(1));
  const n = Fn(() => {
    const basis = texture(normal, uv).xyz.mul(2).sub(1).toVar();
    const dx = dFdx(turned).toVar(), dy = dFdy(turned).toVar();
    If(S.streetDetail.greaterThan(1), () => {
      const alternate = texture(normal, turned).grad(dx, dy).xyz.mul(2).sub(1).toVar();
      const planar = vec2(alternate.x.sub(alternate.y), alternate.x.add(alternate.y)).mul(Math.SQRT1_2);
      basis.assign(mix(basis, vec3(planar, alternate.z), antiTile));
    });
    return basis;
  })().toVar();
  const bump = near.mul(.82).add(.27).mul(standing.mul(-.78).add(1));
  m.normalNode = transformNormalToView(normalize(vec3(n.x.mul(bump), n.z.max(.12), n.y.mul(bump))));
  const fresnel = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(3);
  m.mrtNode = mrt({ normal: vec4(normalView, standing.mul(fresnel.mul(.80).add(.06)).mul(fadeOut(30, 65, distance))) });
  return m;
}

export function pavementSurface(S, X, Z, half) {
  const m = new MeshStandardNodeMaterial({ roughness: .89 });
  const { axis, edge, eastWest } = streetGrid(X, Z, half);
  const uv = axis.div(4.14), near = fadeOut(5, 26, distance);
  // The scan has six running-bond courses in a repeat, three slabs to a course.
  const row = floor(uv.y.mul(6)), slab = floor(uv.x.mul(3).add(fract(row.mul(.5))));
  const ageing = cellHash(vec2(slab, row));
  const scan = texture(S.tex("tex/concrete_pavement/diff-1k.jpg", true), uv).rgb;
  const dirt = noise(metre, .69).add(noise(metre, 3.5).mul(.28)).toVar();
  const grain = noise(metre, 37).mul(near);
  const stain = smoothstep(.13, .47, dirt);
  const vJoint = fract(uv.x.mul(3).add(fract(row.mul(.5)))).sub(.5).abs();
  const hJoint = fract(uv.y.mul(6)).sub(.5).abs();
  const seam = smoothstep(.483, .5, max(vJoint, hJoint)).mul(near);
  const curbDirt = fadeOut(.15, .84, edge).mul(dirt.mul(.55).add(.7));
  const moss = seam.mul(smoothstep(.12, .29, dirt)).mul(fadeOut(.2, 2.9, edge)).mul(.76);
  const gumUV = metre.mul(4.8), gumCell = floor(gumUV), gumQ = fract(gumUV).sub(.5);
  const gum = fadeOut(.072, .145, gumQ.mul(vec2(1.2, 1)).length().add(grain.mul(.035)))
    .mul(step(.95, cellHash(gumCell))).mul(near);
  const base = scan.mul(mix(vec3(.72, .77, .83), vec3(1.22, 1.15, 1.04), ageing))
    .mul(grain.mul(.17).add(1)).mul(stain.mul(-.32).add(1)).mul(curbDirt.mul(-.33).add(1))
    .mul(seam.mul(-.18).add(1));
  const aggregate = stipple(metre.mul(.46)).mul(.35).mul(near);
  m.colorNode = mix(mix(base, vec3(.065, .077, .025), moss), vec3(.20, .19, .17), gum.mul(.8))
    .mul(vec3(1).add(vec3(.035, -.025, -.075).add(aggregate).mul(illustrated)));
  const normal = texture(S.tex("tex/concrete_pavement/nor-1k.jpg"), uv).xyz.mul(2).sub(1);
  const relief = normal.xy.mul(near.mul(.65).add(.47));
  const xz = select(eastWest, relief, relief.yx);
  m.normalNode = transformNormalToView(normalize(vec3(xz.x, normal.z.max(.12), xz.y)));
  return m;
}

export function kerbSurface(S, X, Z, half) {
  const m = new MeshStandardNodeMaterial({ roughness: .88 });
  const { axis, along } = streetGrid(X, Z, half);
  const top = smoothstep(.25, .77, normalWorldGeometry.y.abs());
  const uv = vec2(axis.x, mix(positionWorld.y, axis.y, top)).mul(1.6);
  const scan = texture(S.tex("tex/concrete_floor_worn_001/diff-1k.jpg", true), uv).rgb;
  const grit = noise(uv, 18);
  const cut = fract(along.div(1.35)).sub(.5).abs().add(grit.mul(.003));
  const split = smoothstep(.485, .499, cut).mul(fadeOut(8, 34, distance));
  const grime = fadeOut(-.02, .12, positionWorld.y).mul(noise(metre, 2).mul(.33).add(.57));
  const tone = hash(floor(along.div(1.35)).add(1024).toInt()).mul(.40).add(.86);
  m.colorNode = scan.mul(vec3(1.27, 1.25, 1.20)).mul(tone).mul(grit.mul(.19).add(1))
    .mul(split.mul(-.66).add(1)).mul(grime.mul(-.55).add(1));
  m.normalNode = normalMap(texture(S.tex("tex/concrete_floor_worn_001/nor-1k.jpg"), uv), vec2(.64));
  return m;
}
