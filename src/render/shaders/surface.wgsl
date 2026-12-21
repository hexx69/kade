// Procedural, world-space, anti-aliased surface detail per MATERIAL. Everything fades to its average as the pixel
// footprint (metres per pixel, `fp`) approaches the feature size, so nothing shimmers.

struct SIn {
  wp: vec3f, n: vec3f, ns: vec3f,
  inst: Instance, part: u32, fp: f32, V: vec3f, em: f32, bid: f32,
}
struct Surf {
  albedo: vec3f, rough: f32, metal: f32, f0: f32,
  emis: vec3f, n: vec3f, ao: f32, alpha: f32, clear: f32, sss: f32, wet: f32, puddle: f32,
}
struct Pf { uv: vec2f, T: vec3f, B: vec3f, up: bool }

fn snapNormal(inst: Instance, n: vec3f) -> vec3f {
  let ln = qrot(qinv(inst.rot), n);
  let a = abs(ln);
  var l = vec3f(0.0);
  if (a.x >= a.y && a.x >= a.z) { l.x = select(-1.0, 1.0, ln.x >= 0.0); }
  else if (a.y >= a.z) { l.y = select(-1.0, 1.0, ln.y >= 0.0); }
  else { l.z = select(-1.0, 1.0, ln.z >= 0.0); }
  return qrot(inst.rot, l);
}
fn planar(n: vec3f, p: vec3f) -> Pf {
  var r: Pf;
  if (abs(n.y) > 0.7) {
    r.uv = p.xz; r.T = vec3f(1.0, 0.0, 0.0); r.B = vec3f(0.0, 0.0, 1.0); r.up = true;
  } else {
    let t = normalize(vec3f(n.z, 0.0, -n.x));
    r.uv = vec2f(dot(p, t), p.y); r.T = t; r.B = vec3f(0.0, 1.0, 0.0); r.up = false;
  }
  return r;
}

// x = puddle coverage, y = overall wet film. Used by the prepass and the main pass so both agree.
fn wetness(mat: u32, wp: vec3f, n: vec3f, fp: f32, em: f32) -> vec2f {
  let w0 = lookv(5u, em).w;
  let resp = materials[mat].a.z;
  var pud = 0.0;
  let horiz = smoothstep(0.75, 0.95, n.y);
  if (horiz > 0.0 && resp > 0.5) {
    let q = fbm2(wp.xz * 0.21 + vec2f(13.7, 4.1), fp * 0.21);
    let q2 = fbm2(wp.xz * 0.83 + vec2f(31.0, 8.0), fp * 0.83);
    let m = q * 0.72 + q2 * 0.28;
    let t = 0.64 - 0.28 * w0;
    pud = smoothstep(t, t + 0.05, m) * horiz;
  }
  let film = w0 * resp * mix(0.45, 1.0, horiz);
  return vec2f(pud, film);
}

// Rain drops landing on puddles: expanding rings. Returns the height gradient.
fn ripples(p: vec2f, fp: f32) -> vec2f {
  let fade = (1.0 - smoothstep(0.004, 0.02, fp)) * F.rainAmount;
  if (fade <= 0.0) { return vec2f(0.0); }
  let cell = floor(p * 3.2);
  var g = vec2f(0.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let c = cell + vec2f(f32(i), f32(j));
      let h = hash32(c);
      if (h.z < 0.35) { continue; }
      let center = (c + h.xy) / 3.2;
      let life = fract(F.time * (0.7 + 0.5 * h.z) + h.z * 9.0 + h.x * 3.0);
      let d = distance(p, center);
      let R = life * 0.2;
      let ring = (d - R) / 0.014;
      let amp = (1.0 - life) * (1.0 - life);
      let e = exp(-ring * ring);
      let dh = amp * e * (-2.0 * ring * cos(ring * 2.4) - 2.4 * sin(ring * 2.4)) / 0.014;
      g += (p - center) / max(d, 1e-3) * dh;
    }
  }
  return g * 0.0035 * fade;
}

fn palette(i: f32) -> vec3f {
  let k = floor(i * 6.0);
  if (k < 1.0) { return vec3f(1.0, 0.62, 0.30); }
  if (k < 2.0) { return vec3f(1.0, 0.80, 0.45); }
  if (k < 3.0) { return vec3f(0.75, 0.92, 1.0); }
  if (k < 4.0) { return vec3f(0.35, 0.55, 1.0); }
  if (k < 5.0) { return vec3f(1.0, 0.45, 0.65); }
  return vec3f(0.6, 1.0, 0.7);
}

// Interior mapping: a box room behind the glass. `o` is the point on the window plane (metres from the room centre line,
// y from the window centre), `rd` the unit view ray in (along wall, up, into wall).
fn roomView(o: vec2f, rd: vec3f, seed: f32) -> vec3f {
  let d = vec3f(select(rd.x, 1e-4, abs(rd.x) < 1e-4), select(rd.y, 1e-4, abs(rd.y) < 1e-4), max(rd.z, 0.03));
  let tx = (select(-1.6, 1.6, d.x > 0.0) - o.x) / d.x;
  let ty = (select(-1.9, 1.5, d.y > 0.0) - o.y) / d.y;
  let tz = 4.2 / d.z;
  let t = min(tx, min(ty, tz));
  let h = vec3f(o, 0.0) + d * t;
  let lampC = palette(hash11(seed * 3.7));
  let lamp = vec3f((hash11(seed * 1.3) - 0.5) * 2.0, 1.2, 2.0 + hash11(seed * 5.1) * 1.5);
  let wallC = 0.25 + 0.55 * hash32(vec2f(seed, 3.1));
  var base = wallC;
  var shade = 1.0;
  if (t == tz) {
    // back wall: furniture block, picture frame
    let cx = (hash11(seed * 9.1) - 0.5) * 2.2;
    let cab = step(abs(h.x - cx), 0.55 + hash11(seed * 2.2) * 0.4) * step(h.y, -0.85 + hash11(seed * 4.4) * 0.8);
    base = mix(base, vec3f(0.18, 0.1, 0.06), cab);
    let pic = step(abs(h.x + cx * 0.5), 0.3) * step(abs(h.y - 0.35), 0.25) * (1.0 - cab);
    base = mix(base, palette(hash11(seed * 6.6)) * 0.7, pic * 0.8);
  } else if (t == ty) {
    base = select(vec3f(0.30, 0.18, 0.10) * (0.7 + 0.3 * step(0.5, fract(h.x * 5.0))), vec3f(0.85), d.y > 0.0);
    shade = 1.15;
  } else {
    base *= 0.75;
  }
  let dl = distance(h, lamp);
  shade *= 0.25 + 1.3 / (1.0 + 0.22 * dl * dl);
  return base * lampC * shade;
}

fn avgLit(seed: f32) -> vec3f { return palette(hash11(seed * 3.7)) * 0.4; }

// ---- materials ----------------------------------------------------------------------------------------------------------

fn matAsphalt(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let uv = pf.uv; let fp = i.fp;
  let grain = fbm2(uv * 40.0, fp * 40.0);
  let blotch = fbm2(uv * 0.35 + 7.0, fp * 0.35);
  let patch = fbm2(uv * 1.3 + 3.0, fp * 1.3);
  var c = vec3f(0.050, 0.050, 0.055) * (0.55 + 0.9 * grain) * (0.7 + 0.6 * blotch);
  let spk = hash12(floor(uv * 160.0));
  let fadeS = 1.0 - smoothstep(0.003, 0.01, fp);
  c += step(0.965, spk) * 0.07 * fadeS;
  // patched repairs and cracks
  c *= mix(1.0, 0.75, smoothstep(0.55, 0.62, patch));
  let n1 = fbm2(uv * 1.9 + 11.0, fp * 1.9);
  let crack = (1.0 - smoothstep(0.0, 0.008 + fp * 0.9, abs(n1 - 0.5))) * smoothstep(0.5, 0.58, blotch);
  c *= 1.0 - crack * 0.8;
  s.albedo = c;
  s.rough = mix(0.62, 0.93, grain) ;
  s.ao = 1.0 - crack * 0.6;
  return s;
}
fn heightAsphalt(uv: vec2f, fp: f32) -> f32 {
  return fbm2(uv * 70.0, fp * 70.0) * 0.6 + fbm2(uv * 17.0, fp * 17.0) * 0.4;
}

fn matPavement(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let slab = vec2f(0.6, 0.6);
  let g = pf.uv / slab;
  let id = floor(g);
  let f = fract(g);
  let de = min(min(f.x, 1.0 - f.x) * slab.x, min(f.y, 1.0 - f.y) * slab.y);
  let fp = i.fp;
  let joint = 1.0 - aastep(de - 0.008, fp);
  let h = hash12(id);
  let grain = fbm2(pf.uv * 25.0, fp * 25.0);
  let stain = fbm2(pf.uv * 0.9 + id * 1.7, fp * 0.9);
  var c = vec3f(0.30, 0.295, 0.285) * (0.7 + 0.5 * h) * (0.75 + 0.5 * grain) * mix(1.0, 0.65, smoothstep(0.55, 0.8, stain));
  let far = smoothstep(0.1, 0.35, fp);
  c = mix(c, vec3f(0.2), joint * 0.7 * (1.0 - far * 0.4));
  s.albedo = c;
  s.rough = mix(0.82, 0.95, grain);
  s.ao = 1.0 - joint * 0.5;
  return s;
}
fn heightPavement(uv: vec2f, fp: f32) -> f32 {
  let slab = 0.6;
  let g = uv / slab;
  let f = fract(g);
  let de = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * slab;
  let id = floor(g);
  return smoothstep(0.0, 0.02, de) * 0.9 + (hash12(id) - 0.5) * 0.3 + fbm2(uv * 30.0, fp * 30.0) * 0.15;
}

fn matBrick(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let fp = i.fp;
  let bs = vec2f(0.225, 0.075);
  let row = floor(pf.uv.y / bs.y);
  let bx = pf.uv.x / bs.x + 0.5 * (row - 2.0 * floor(row * 0.5));
  let id = vec2f(floor(bx), row);
  let f = vec2f(fract(bx), fract(pf.uv.y / bs.y));
  let d = min(min(f.x, 1.0 - f.x) * bs.x, min(f.y, 1.0 - f.y) * bs.y);
  let mortar = 1.0 - aastep(d - 0.006, fp);
  let h = hash12(id + vec2f(i.bid * 31.0));
  var brick = mix(vec3f(0.30, 0.10, 0.07), vec3f(0.48, 0.20, 0.12), h) * (0.8 + 0.4 * fbm2(pf.uv * 30.0, fp * 30.0));
  brick = mix(brick, brick.bgr * 0.8 + vec3f(0.05), step(0.93, h) * 0.5);
  // soot streaks hanging from ledges
  let streak = fbm2(vec2f(pf.uv.x * 7.0, pf.uv.y * 0.35), fp * 7.0);
  brick *= mix(1.0, 0.55, smoothstep(0.55, 0.85, streak));
  let mort = vec3f(0.22, 0.21, 0.19) * (0.8 + 0.4 * fbm2(pf.uv * 60.0, fp * 60.0));
  var c = mix(brick, mort, mortar);
  let far = smoothstep(0.03, 0.12, fp);
  c = mix(c, mix(brick, mort, 0.13), far);
  s.albedo = c;
  s.rough = mix(0.78, 0.92, mortar);
  s.ao = 1.0 - mortar * 0.45;
  return s;
}
fn heightBrick(uv: vec2f, fp: f32) -> f32 {
  let bs = vec2f(0.225, 0.075);
  let row = floor(uv.y / bs.y);
  let bx = uv.x / bs.x + 0.5 * (row - 2.0 * floor(row * 0.5));
  let f = vec2f(fract(bx), fract(uv.y / bs.y));
  let d = min(min(f.x, 1.0 - f.x) * bs.x, min(f.y, 1.0 - f.y) * bs.y);
  return smoothstep(0.0, 0.012, d) + fbm2(uv * 45.0, fp * 45.0) * 0.12;
}

fn matConcrete(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let fp = i.fp;
  let uv = pf.uv;
  let n1 = fbm2(uv * 2.2, fp * 2.2);
  let grain = fbm2(uv * 28.0, fp * 28.0);
  var c = s.albedo * (0.65 + 0.7 * n1) * (0.85 + 0.3 * grain);
  if (!pf.up) {
    let streak = fbm2(vec2f(uv.x * 4.5, uv.y * 0.25 + 3.0), fp * 4.5);
    c *= mix(1.0, 0.5, smoothstep(0.5, 0.85, streak));
    let seamV = abs(fract(uv.x / 3.0 + 0.5) - 0.5) * 3.0;
    let seamH = abs(fract(uv.y / 1.5) - 0.5) * 1.5;
    let seam = 1.0 - aastep(min(seamV, seamH) - 0.006, fp);
    c *= 1.0 - 0.5 * seam;
    s.ao = 1.0 - 0.4 * seam;
  }
  let pit = step(0.985, hash12(floor(uv * 55.0))) * (1.0 - smoothstep(0.004, 0.012, fp));
  c *= 1.0 - pit * 0.5;
  s.albedo = c;
  s.rough = mix(0.8, 0.95, grain);
  return s;
}
fn heightConcrete(uv: vec2f, fp: f32) -> f32 { return fbm2(uv * 40.0, fp * 40.0) * 0.5 + fbm2(uv * 9.0, fp * 9.0) * 0.5; }

fn matFacadeOld(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let fp = i.fp;
  let cellSz = vec2f(3.2, 3.4);
  let off = vec2f(hash11(i.bid * 17.0) * 3.2, 0.0);
  let g = (pf.uv + off) / cellSz;
  let id = floor(g);
  let f = fract(g);
  let lm = vec2f((f.x - 0.5) * cellSz.x, f.y * cellSz.y);
  let ground = i.wp.y < 3.2;
  let hw = select(vec2f(0.75, 0.95), vec2f(1.15, 0.95), ground);
  let wc = select(1.9, 1.75, ground);
  let q = abs(vec2f(lm.x, lm.y - wc)) - hw;
  let dwin = max(q.x, q.y);
  let seed = hash12(id + vec2f(i.bid * 57.0, 3.0));
  let litProb = 0.18 + 0.5 * hash11(i.bid * 11.0) + select(0.0, 0.25, ground);
  let flick = floor(F.time * 0.05 + seed * 20.0);
  let lit = step(hash11(seed * 91.0 + flick * 0.37), litProb);
  // wall: plaster over brick, stained and grimy near the ground
  let uvw = pf.uv;
  let stain = fbm2(vec2f(uvw.x * 1.2, uvw.y * 0.18) + vec2f(i.bid * 9.0, 0.0), fp * 1.2);
  let gr = fbm2(uvw * 12.0, fp * 12.0);
  var wall = s.albedo * mix(vec3f(1.0), vec3f(0.6, 0.55, 0.5), smoothstep(0.5, 0.85, stain)) * (0.8 + 0.4 * gr);
  wall *= mix(0.55, 1.0, smoothstep(0.0, 4.0, i.wp.y));
  // floor-line cornice
  let cornice = 1.0 - aastep(abs(lm.y - cellSz.y + 0.12) - 0.1, fp);
  wall *= 1.0 + 0.25 * cornice;
  var albedo = wall;
  var rough = 0.85;
  var emis = vec3f(0.0);
  var metal = 0.0;
  let inGlass = 1.0 - aastep(dwin + 0.09, fp);
  let inFrame = (1.0 - aastep(dwin, fp)) - inGlass;
  let sill = (1.0 - aastep(abs(lm.y - (wc - hw.y - 0.06)) - 0.06, fp)) * (1.0 - aastep(abs(lm.x) - hw.x - 0.14, fp));
  albedo = mix(albedo, wall * 1.3 + 0.05, sill);
  albedo = mix(albedo, vec3f(0.05, 0.05, 0.06) + wall * 0.08, inFrame);
  // glass: interior mapped when near, averaged when far
  let rv = normalize(i.wp - F.camPos);
  let rd = vec3f(dot(rv, pf.T), select(rv.y, dot(rv, pf.B), pf.up), -dot(rv, i.ns));
  let room = roomView(vec2f(lm.x, lm.y - wc), rd, seed * 100.0 + i.bid * 7.0);
  let tvc = vec3f(0.2, 0.4, 1.0) * (0.5 + 0.5 * vnoise1(F.time * 9.0 + seed * 50.0));
  let isTv = step(0.9, hash11(seed * 13.0));
  var roomC = mix(room, room * 0.3 + tvc * 0.8, isTv * 0.7);
  // curtains and blinds
  let curt = smoothstep(hw.x - 0.35, hw.x - 0.2, abs(lm.x)) * step(0.5, hash11(seed * 33.0));
  roomC = mix(roomC, palette(hash11(seed * 8.0)) * 0.25, curt);
  let blindTop = hash11(seed * 5.5) * 0.9 * step(0.6, hash11(seed * 19.0));
  let rel = (lm.y - (wc - hw.y)) / (2.0 * hw.y);
  let blind = step(1.0 - blindTop, rel) * (0.55 + 0.45 * step(0.5, fract(rel * 22.0)));
  roomC = mix(roomC, vec3f(0.5, 0.45, 0.35) * 0.35, blind * step(0.001, blindTop));
  let farFade = smoothstep(0.3, 0.8, fp);
  let glassEm = roomC * lit * 3.2;
  emis = mix(glassEm, avgLit(seed * 100.0) * litProb * 0.9, farFade) * mix(inGlass, (0.2 + 0.5 * litProb) * 0.6, farFade);
  albedo = mix(albedo, vec3f(0.01, 0.012, 0.015), inGlass * (1.0 - farFade));
  rough = mix(rough, 0.04, inGlass);
  s.albedo = albedo; s.rough = rough; s.emis = emis; s.metal = metal;
  s.f0 = mix(0.04, 0.05, inGlass);
  s.ao = 1.0 - 0.3 * inFrame;
  s.clear = inGlass;
  return s;
}

fn matFacadeFuture(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let fp = i.fp;
  let t = F.time;
  let uv = pf.uv + vec2f(hash11(i.bid * 3.0) * 4.8, 0.0);
  // panels
  let panel = vec2f(1.2, 1.2);
  let g = uv / panel;
  let id = floor(g);
  let f = fract(g);
  let de = min(min(f.x, 1.0 - f.x) * panel.x, min(f.y, 1.0 - f.y) * panel.y);
  let seam = 1.0 - aastep(de - 0.012, fp);
  let ph = hash12(id + vec2f(i.bid * 17.0));
  var base = mix(vec3f(0.035, 0.04, 0.05), vec3f(0.12, 0.13, 0.16), ph * ph) * s.albedo * 8.0;
  base *= 0.85 + 0.3 * fbm2(uv * 18.0, fp * 18.0);
  // vertical ribs
  let rib = 1.0 - aastep(abs(fract(uv.x / 4.8 + 0.5) - 0.5) * 4.8 - 0.07, fp);
  base = mix(base, vec3f(0.01), rib * 0.8);
  // tall window bays
  let bay = vec2f(2.4, 3.6);
  let bg = uv / bay;
  let bid2 = floor(bg);
  let bf = fract(bg);
  let bm = vec2f((bf.x - 0.5) * bay.x, bf.y * bay.y);
  let q = abs(vec2f(bm.x, bm.y - 1.8)) - vec2f(0.85, 1.35);
  let dwin = max(q.x, q.y);
  let inWin = 1.0 - aastep(dwin, fp);
  let seed = hash12(bid2 + vec2f(i.bid * 41.0, 9.0));
  let bcol = mix(mix(vec3f(0.15, 0.85, 1.0), vec3f(1.0, 0.2, 0.75), step(0.45, seed)), vec3f(1.0, 0.62, 0.15), step(0.78, seed));
  let wcol = mix(vec3f(0.75, 0.88, 1.0), bcol, step(0.35, hash11(seed * 7.7)));
  let litp = 0.35 + 0.5 * hash11(i.bid * 5.0);
  let isLit = step(hash11(seed * 51.0 + floor(t * 0.04 + seed * 9.0) * 0.3), litp);
  // fake depth: ceiling bars scrolling and a floor glow
  let par = pf.uv * 0.0 + vec2f(dot(normalize(i.wp - F.camPos), pf.T), 0.0) * 0.35;
  let bars = 0.55 + 0.45 * step(0.5, fract((bm.y + par.y) * 1.6 + sin(seed * 40.0)));
  let col = wcol * (0.8 + 0.6 * smoothstep(0.0, 1.0, bm.y / bay.y)) * bars * (0.7 + 0.5 * hash11(seed * 3.3));
  let mull = 1.0 - aastep(abs(bm.x) - 0.03, fp) * 0.0;
  let farFade = smoothstep(0.4, 1.2, fp);
  var emis = col * isLit * 3.0 * inWin * mull;
  emis = mix(emis, bcol * litp * 0.5 * 0.35, farFade * inWin);
  // light strips every two floors, pulsing along the wall
  let sy = abs(fract(pf.uv.y / 7.2 + 0.5) - 0.5) * 7.2 - 3.45;
  let strip = 1.0 - aastep(abs(sy) - 0.045, fp);
  let sc = mix(vec3f(1.0, 0.15, 0.7), vec3f(0.1, 0.9, 1.0), step(0.5, hash11(i.bid * 13.0)));
  let pulse = 0.55 + 0.45 * smoothstep(0.2, 1.0, sin(pf.uv.x * 0.35 - t * 2.2 + i.bid * 30.0));
  emis += sc * strip * pulse * 6.0 * (1.0 - farFade * 0.5);
  var albedo = mix(base, vec3f(0.005, 0.008, 0.012), inWin * (1.0 - farFade));
  albedo = mix(albedo, vec3f(0.0), seam * 0.8);
  s.albedo = albedo;
  s.rough = mix(mix(0.32, 0.55, ph), 0.05, inWin);
  s.metal = mix(0.65, 0.0, inWin);
  s.f0 = 0.04;
  s.emis = emis;
  s.ao = 1.0 - seam * 0.6;
  s.clear = inWin;
  return s;
}

// 7-segment-like glyph with a couple of extra strokes: reads as lettering without being text.
fn glyph(p: vec2f, seed: f32, fw: f32) -> f32 {
  // p in [0,1]^2 cell, y up
  let bits = u32(hash11(seed) * 16777216.0);
  var m = 0.0;
  let t = 0.075;
  let x0 = 0.2; let x1 = 0.8;
  // segments as boxes (centre, half size)
  for (var k = 0u; k < 9u; k++) {
    if (((bits >> k) & 1u) == 0u) { continue; }
    var c = vec2f(0.5, 0.5); var h = vec2f(0.3, t);
    switch (k) {
      case 0u: { c = vec2f(0.5, 0.88); h = vec2f(0.3, t); }
      case 1u: { c = vec2f(0.5, 0.5); h = vec2f(0.3, t); }
      case 2u: { c = vec2f(0.5, 0.12); h = vec2f(0.3, t); }
      case 3u: { c = vec2f(x1, 0.7); h = vec2f(t, 0.2); }
      case 4u: { c = vec2f(x1, 0.3); h = vec2f(t, 0.2); }
      case 5u: { c = vec2f(x0, 0.7); h = vec2f(t, 0.2); }
      case 6u: { c = vec2f(x0, 0.3); h = vec2f(t, 0.2); }
      case 7u: { c = vec2f(0.5, 0.7); h = vec2f(t, 0.2); }
      default: { c = vec2f(0.5, 0.3); h = vec2f(t, 0.2); }
    }
    let d = abs(p - c) - h;
    let sd = max(d.x, d.y);
    m = max(m, 1.0 - aastep(sd, fw));
  }
  return m;
}

fn matSign(i: SIn, s0: Surf, pf: Pf) -> Surf {
  var s = s0;
  let tint = unpack4x8unorm(i.inst.tint).rgb;
  let cellSz = vec2f(0.42, 0.7);
  let g = (pf.uv + vec2f(i.bid * 5.0, 0.0)) / cellSz;
  let id = floor(g);
  let f = fract(g);
  let fw = i.fp / cellSz.y;
  let seed = hash12(id + vec2f(i.bid * 13.0, 5.0));
  let rowSeed = hash11(id.y + i.bid * 7.0);
  let blank = step(0.8 + 0.2 * rowSeed * 0.0, hash12(id * 1.7 + 3.0));
  var ink = glyph(f, seed * 0.9 + 0.05, fw) * (1.0 - blank);
  let flick = 1.0 - step(0.97, hash11(floor(F.time * 6.0) + id.x * 3.1 + id.y * 17.0)) * 0.8;
  let far = smoothstep(0.05, 0.2, i.fp);
  ink = mix(ink, 0.3 * (1.0 - blank), far);
  // border bar and dark backing
  let border = 1.0 - aastep(abs(f.y - 0.5) - 0.48, fw) * 0.0;
  let col = tint * (0.5 + 0.8 * hash11(id.y * 3.0 + i.bid)) ;
  s.albedo = vec3f(0.01) + tint * 0.02;
  s.rough = 0.35;
  s.emis = col * ink * flick * max(i.inst.emissive, 1.0) * border + tint * 0.01;
  return s;
}

fn matNeon(i: SIn, s0: Surf) -> Surf {
  var s = s0;
  let tint = unpack4x8unorm(i.inst.tint).rgb;
  let core = pow(sat(dot(i.n, i.V)), 2.0);
  let fl = 1.0 - 0.85 * step(0.985, hash11(floor(F.time * 9.0) + f32(i.inst.entity) * 1.37 + i.bid * 11.0));
  let hum = 0.94 + 0.06 * sin(F.time * 100.0 + i.bid * 50.0);
  s.albedo = vec3f(0.0);
  s.emis = (tint * (0.7 + 0.5 * core) + vec3f(0.45) * core * core) * max(i.inst.emissive, 1.0) * fl * hum;
  s.rough = 0.2;
  return s;
}

fn matHologram(i: SIn, s0: Surf) -> Surf {
  var s = s0;
  let tint = unpack4x8unorm(i.inst.tint).rgb;
  let ndv = sat(dot(i.n, i.V));
  let fres = pow(1.0 - ndv, 2.0);
  let scan = 0.5 + 0.5 * sin(i.wp.y * 90.0 - F.time * 4.0);
  let band = smoothstep(0.45, 0.55, scan);
  let glitchY = floor(i.wp.y * 7.0 + F.time * 3.0);
  let glitch = step(0.92, hash11(glitchY + floor(F.time * 4.0)));
  let wob = vnoise(vec2f(i.wp.y * 20.0, F.time * 20.0));
  s.albedo = vec3f(0.0);
  s.emis = tint * max(i.inst.emissive, 1.0) * (0.35 + 0.9 * fres + 0.4 * band) * (1.0 + glitch * 1.5) * (0.85 + 0.3 * wob);
  // screen-door transparency from scanlines and a stable dither
  let dither = ign(i.wp.xz * 400.0 + i.wp.y * 300.0, 0u);
  s.alpha = select(0.0, 1.0, (0.28 + 0.45 * band + 0.3 * fres) > dither * 0.9);
  s.rough = 0.1;
  return s;
}

fn matCarPaint(i: SIn, s0: Surf) -> Surf {
  var s = s0;
  let tint = unpack4x8unorm(i.inst.tint).rgb;
  let fp = i.fp;
  if (i.part == 1u) {
    s.albedo = vec3f(0.006, 0.008, 0.010); s.rough = 0.03; s.metal = 0.0; s.f0 = 0.06; s.clear = 0.0;
    return s;
  }
  if (i.part == 2u) { s.albedo = vec3f(0.012); s.rough = 0.55; s.metal = 0.0; s.clear = 0.0; return s; }
  if (i.part == 3u) { s.albedo = vec3f(0.4); s.rough = 0.1; s.emis = vec3f(1.0, 0.92, 0.75) * 14.0; return s; }
  if (i.part == 4u) { s.albedo = vec3f(0.1, 0.0, 0.0); s.rough = 0.1; s.emis = vec3f(1.0, 0.04, 0.02) * 5.0; return s; }
  let flake = hash12(floor(i.wp.xz * 900.0 + i.wp.y * 700.0));
  let fadeF = 1.0 - smoothstep(0.002, 0.008, fp);
  s.albedo = tint * tint * 0.9 + vec3f(0.01);
  s.albedo *= 1.0 + step(0.9, flake) * 0.5 * fadeF;
  s.rough = 0.3;
  s.metal = 0.0;
  s.f0 = 0.04;
  s.clear = 1.0;
  return s;
}

fn makeSIn(in: VOut, fp: f32, inst: Instance, em: f32) -> SIn {
  var si: SIn;
  si.wp = in.wpos;
  si.n = normalize(in.nrm);
  si.ns = snapNormal(inst, si.n);
  si.inst = inst;
  si.part = in.part;
  si.fp = fp;
  si.V = normalize(F.camPos - in.wpos);
  si.em = em;
  si.bid = hash12(floor(inst.pos.xz * 0.37) + vec2f(f32(inst.material)));
  return si;
}

fn evalSurface(i: SIn) -> Surf {
  let mat = min(i.inst.material, MATERIAL_COUNT - 1u);
  let M = materials[mat];
  let tint = unpack4x8unorm(i.inst.tint);
  var s: Surf;
  s.albedo = M.b.rgb * tint.rgb;
  s.rough = M.a.x; s.metal = M.a.y; s.f0 = 0.04;
  s.emis = vec3f(0.0); s.n = i.n; s.ao = 1.0; s.alpha = 1.0; s.clear = 0.0; s.sss = 0.0; s.wet = 0.0; s.puddle = 0.0;
  let pf = planar(i.ns, i.wp);
  var bump = 0.0;   // 0 none, 1 asphalt, 2 pavement, 3 brick, 4 concrete
  var bumpK = 0.0;
  switch (mat) {
    case MATERIAL_ASPHALT: { s = matAsphalt(i, s, pf); bump = 1.0; bumpK = 0.5; }
    case MATERIAL_PAVEMENT: { s = matPavement(i, s, pf); bump = 2.0; bumpK = 0.35; }
    case MATERIAL_BRICK: { s = matBrick(i, s, pf); bump = 3.0; bumpK = 0.12; }
    case MATERIAL_CONCRETE: { s = matConcrete(i, s, pf); bump = 4.0; bumpK = 0.2; }
    case MATERIAL_FACADE_OLD: { s = matFacadeOld(i, s, pf); }
    case MATERIAL_FACADE_FUTURE: { s = matFacadeFuture(i, s, pf); }
    case MATERIAL_SIGN: { s = matSign(i, s, pf); }
    case MATERIAL_NEON: { s = matNeon(i, s); }
    case MATERIAL_HOLOGRAM: { s = matHologram(i, s); }
    case MATERIAL_CAR_PAINT: { s = matCarPaint(i, s); }
    case MATERIAL_GLASS: { s.albedo = vec3f(0.01, 0.015, 0.02) * (0.5 + tint.rgb); s.rough = 0.04; s.f0 = 0.05; }
    case MATERIAL_METAL: {
      let br = fbm2(vec2f(i.wp.x * 40.0 + i.wp.z * 40.0, i.wp.y * 2.0), i.fp * 40.0);
      s.albedo = M.b.rgb * tint.rgb * (0.75 + 0.5 * br); s.rough = mix(0.28, 0.5, br);
    }
    case MATERIAL_PAINTED_METAL: {
      let chips = smoothstep(0.7, 0.8, fbm2(pf.uv * 14.0, i.fp * 14.0)) * (1.0 - smoothstep(0.02, 0.06, i.fp));
      s.albedo = mix(M.b.rgb * tint.rgb, vec3f(0.3, 0.12, 0.05), chips * 0.6);
      s.rough = mix(0.42, 0.7, chips);
    }
    case MATERIAL_SKIN: { s.sss = 1.0; s.rough = 0.5 + 0.1 * fbm2(pf.uv * 300.0, i.fp * 300.0); }
    case MATERIAL_CLOTH: {
      let weave = 0.8 + 0.2 * sin(pf.uv.x * 900.0) * sin(pf.uv.y * 900.0) * (1.0 - smoothstep(0.001, 0.004, i.fp));
      s.albedo = M.b.rgb * tint.rgb * weave * (0.8 + 0.4 * fbm2(pf.uv * 6.0, i.fp * 6.0));
    }
    case MATERIAL_FOLIAGE: {
      let leaf = fbm2(i.wp.xz * 9.0 + i.wp.y * 7.0, i.fp * 9.0);
      s.albedo = mix(vec3f(0.03, 0.09, 0.03), vec3f(0.09, 0.2, 0.05), leaf) * tint.rgb;
      s.sss = 0.6;
    }
    case MATERIAL_LEATHER: { s.rough = 0.45 + 0.2 * fbm2(pf.uv * 200.0, i.fp * 200.0); }
    default: {}
  }
  // wetness: darker, glossier, with puddles that mirror the street
  let wf = wetness(mat, i.wp, i.ns, i.fp, i.em);
  s.puddle = wf.x; s.wet = wf.y;
  // procedural height to normal
  var nn = i.n;
  if (bump > 0.5) {
    let eps = clamp(i.fp * 0.8, 0.0015, 0.04);
    let uv = pf.uv;
    var h0 = 0.0; var hx = 0.0; var hy = 0.0;
    if (bump < 1.5) { h0 = heightAsphalt(uv, i.fp); hx = heightAsphalt(uv + vec2f(eps, 0.0), i.fp); hy = heightAsphalt(uv + vec2f(0.0, eps), i.fp); }
    else if (bump < 2.5) { h0 = heightPavement(uv, i.fp); hx = heightPavement(uv + vec2f(eps, 0.0), i.fp); hy = heightPavement(uv + vec2f(0.0, eps), i.fp); }
    else if (bump < 3.5) { h0 = heightBrick(uv, i.fp); hx = heightBrick(uv + vec2f(eps, 0.0), i.fp); hy = heightBrick(uv + vec2f(0.0, eps), i.fp); }
    else { h0 = heightConcrete(uv, i.fp); hx = heightConcrete(uv + vec2f(eps, 0.0), i.fp); hy = heightConcrete(uv + vec2f(0.0, eps), i.fp); }
    // attenuate with distance so the bump never turns into noise, and flatten inside puddles
    let k = bumpK * (1.0 - smoothstep(0.02, 0.08, i.fp)) * (1.0 - s.puddle);
    let gr = vec2f(hx - h0, hy - h0) / eps * 0.01 * k * 8.0;
    nn = normalize(i.n - pf.T * gr.x - pf.B * gr.y);
  }
  if (s.puddle > 0.01 && pf.up) {
    let rp = ripples(pf.uv, i.fp);
    nn = normalize(nn - vec3f(rp.x, 0.0, rp.y) * s.puddle);
  }
  s.n = nn;
  let filmK = s.wet;
  s.albedo *= mix(1.0, 0.62, filmK);
  s.albedo *= mix(1.0, 0.4, s.puddle);
  s.rough = mix(s.rough, s.rough * 0.42, filmK);
  s.rough = mix(s.rough, 0.025, s.puddle);
  return s;
}
