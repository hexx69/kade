// Vertex stages for the camera and the shadow cascades. Instances come from the GPU-built visible lists.
struct Draw { base: u32, view: u32, p0: u32, p1: u32 }
@group(1) @binding(0) var<storage, read> visible: array<u32>;
@group(1) @binding(1) var<uniform> draw: Draw;

struct VIn {
  @builtin(instance_index) ii: u32,
  @location(0) pos: vec3f,
  @location(1) nrm: vec4f,
}
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wpos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) @interpolate(flat) inst: u32,
  @location(3) @interpolate(flat) part: u32,
  @location(4) cur: vec4f,
  @location(5) prev: vec4f,
}

fn xformP(q: vec4f, s: vec3f, t: vec3f, p: vec3f) -> vec3f { return qrot(q, p * s) + t; }

@vertex
fn vs_main(v: VIn) -> VOut {
  let idx = visible[draw.base + v.ii];
  let inst = instances[idx];
  let wp = xformP(inst.rot, inst.scale, inst.pos, v.pos);
  var pwp = wp;
  if (idx >= DYN_BASE) {
    let pi = dynPrev[idx - DYN_BASE];
    pwp = xformP(pi.rot, pi.scale, pi.pos, v.pos);
  }
  var o: VOut;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.wpos = wp;
  o.nrm = normalize(qrot(inst.rot, v.nrm.xyz / max(inst.scale, vec3f(1e-4))));
  o.inst = idx;
  o.part = u32(round(v.nrm.w * 32.767));
  o.cur = F.viewProjU * vec4f(wp, 1.0);
  o.prev = F.prevViewProjU * vec4f(pwp, 1.0);
  return o;
}

@vertex
fn vs_shadow(v: VIn) -> @builtin(position) vec4f {
  let idx = visible[draw.base + v.ii];
  let inst = instances[idx];
  let wp = xformP(inst.rot, inst.scale, inst.pos, v.pos);
  return F.cascadeVP[draw.view - 1u] * vec4f(wp, 1.0);
}
