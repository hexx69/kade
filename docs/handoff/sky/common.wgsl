// Shared by every module. The generated header (constants + struct Frame) is prepended at load time.

struct Instance {
  pos: vec3f, mesh: u32,
  rot: vec4f,
  scale: vec3f, flags: u32,
  entity: u32, tint: u32, emissive: f32, material: u32,
}
struct Light {
  pos: vec3f, range: f32,
  color: vec3f, intensity: f32,
  dir: vec3f, cosOuter: f32,
  era: u32, flicker: f32, pad0: f32, pad1: f32,
}
struct MeshInfo { indexCount: u32, firstIndex: u32, baseVertex: i32, radius: f32, center: vec3f, pad: f32, halfExtent: vec3f, glassCount: u32 }
struct AssetInfo { lod: vec4u, screen: vec4f, flags: vec4u }
struct GeometryInfo { meshes: array<MeshInfo,DRAW_BUCKETS>, assets: array<AssetInfo,ASSET_MESH_SLOTS> }
// a: roughness, metallic, wet response, unused    b: base albedo rgb, unused
struct Material { a: vec4f, b: vec4f }

@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<uniform> materials: array<Material, MATERIAL_SLOTS>;
@group(0) @binding(2) var<storage, read> instances: array<Instance>;
@group(0) @binding(3) var<storage, read> dynPrev: array<Instance>;
@group(0) @binding(4) var<storage, read> geometry: GeometryInfo;
@group(0) @binding(5) var<storage, read> lights: array<Light>;
@group(0) @binding(6) var smpLinear: sampler;
@group(0) @binding(7) var smpCmp: sampler_comparison;
@group(0) @binding(8) var smpRepeat: sampler;

const PI = 3.14159265359;
const TAU = 6.28318530718;

// full-screen triangle
@vertex
fn vs_full(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

// ---- maths ------------------------------------------------------------------------------------------------------------
fn qrot(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// Classify the exponent bits before arithmetic so NaNs cannot enter a
// weighted average or propagate from one frame through the history textures.
fn finite1(v:f32) -> bool { return (bitcast<u32>(v)&0x7f800000u)!=0x7f800000u; }
fn finite2(v:vec2f) -> bool {
  return all((bitcast<vec2u>(v)&vec2u(0x7f800000u))!=vec2u(0x7f800000u));
}
fn finite3(v:vec3f) -> bool {
  return all((bitcast<vec3u>(v)&vec3u(0x7f800000u))!=vec3u(0x7f800000u));
}
fn finite4(v:vec4f) -> bool {
  return all((bitcast<vec4u>(v)&vec4u(0x7f800000u))!=vec4u(0x7f800000u));
}
fn validColor(v:vec3f, fallback:vec3f) -> vec3f {
  if(!finite3(v)){return fallback;}
  return clamp(v,vec3f(0),vec3f(6e4));
}
fn unitOr(v:vec3f,fallback:vec3f) -> vec3f {
  if(!finite3(v)){return fallback;}
  let magnitude=dot(v,v);
  if(magnitude<1e-10 || !finite1(magnitude)){return fallback;}
  return v*inverseSqrt(magnitude);
}
fn linZ(d:f32) -> f32 { return F.near/max(select(0.0,d,finite1(d)),1e-7); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let w = F.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  return w.xyz / w.w;
}
fn ign(p: vec2f, frame: u32) -> f32 {
  let q = p + 5.588238 * f32(frame & 63u);
  return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
}

// ---- hashing and noise --------------------------------------------------------------------------------------------------
fn hash11(p: f32) -> f32 { var q = fract(p * 0.1031); q *= q + 33.33; q *= q + q; return fract(q); }
fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn hash22(p: vec2f) -> vec2f {
  var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
fn hash13(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn hash32(p: vec2f) -> vec3f {
  var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash12(i), hash12(i + vec2f(1, 0)), u.x), mix(hash12(i + vec2f(0, 1)), hash12(i + vec2f(1, 1)), u.x), u.y);
}
fn vnoise1(x: f32) -> f32 {
  let i = floor(x); let f = fract(x);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), u);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x), mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y),
    mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x), mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y),
    u.z);
}
// Fractal noise whose octaves fade out once their wavelength drops under ~2 pixels (fp = metres per pixel).
fn fbm2(p: vec2f, fp: f32) -> f32 {
  var a = 0.5; var f = 1.0; var s = 0.0;
  for (var i = 0; i < 5; i++) {
    let fade = 1.0 - smoothstep(0.2, 0.55, fp * f);
    if (fade <= 0.0) { s += max(0.0, 0.96875 - (1.0-a*2.0)) * .5; break; }
    s += a * mix(0.5, vnoise(p * f), fade);
    a *= 0.5; f *= 2.03;
  }
  return s / 0.96875;
}
fn aastep(x: f32, fw: f32) -> f32 { return clamp(x / max(fw, 1e-5) + 0.5, 0.0, 1.0); }

// ---- eras ---------------------------------------------------------------------------------------------------------------
// During a switch a wave expands from the player. Inside it the target era shows, outside the source era.
fn eraBitAt(p: vec3f) -> u32 {
  if (F.transition < 0.5) { return F.eraTarget; }
  let d = distance(p.xz, F.playerPos.xz);
  let src = 3u - F.eraTarget;
  return select(src, F.eraTarget, d < F.waveRadius);
}
fn eraVisible(mask: u32, p: vec3f) -> bool { return (mask & eraBitAt(p)) != 0u; }
// 0 = 2026 look, 1 = 2226 look; smooth at the wave front.
fn eraMixAt(p: vec3f) -> f32 {
  let tgt = select(0.0, 1.0, F.eraTarget == ERA_FUTURE);
  if (F.transition < 0.5) { return tgt; }
  let d = distance(p.xz, F.playerPos.xz);
  let w = 1.5 + d * 0.012;
  let inside = 1.0 - smoothstep(F.waveRadius - w, F.waveRadius + w, d);
  return mix(1.0 - tgt, tgt, inside);
}
fn lookv(k: u32, m: f32) -> vec4f { return mix(F.looks[k], F.looks[8u + k], m); }

// ---- environment -----------------------------------------------------------------------------------------------------------
fn atmosphere(dir: vec3f, sun: vec3f, disk: bool) -> vec3f {
  // Optical air mass and the Rayleigh and Henyey-Greenstein phase functions.
  let mu = clamp(dot(dir,sun),-1.0,1.0);
  let y = max(.006,dir.y);
  let mass = 1.0 / (y + .15*pow(3.885+y*57.3,-1.253));
  let betaR = vec3f(.070,.135,.302);
  let betaM = vec3f(.080,.076,.072);
  let tau = betaR+betaM;
  let skyPath = (1.0-exp(-min(mass,26.0)*tau))/tau;
  let rayleigh = .75*(1.0+mu*mu);
  let g = .74;
  let mie = (1.0-g*g)/pow(max(.025,1.0+g*g-2.0*g*mu),1.5);
  let sunset = 1.0/max(.16,sun.y+.14);
  let solar = exp(-sunset*(betaR*.48+betaM*.36));
  var result = solar*(rayleigh*betaR+.094*mie*betaM)*skyPath*.77;
  result = mix(result,vec3f(.17,.154,.127),clamp(-dir.y*1.2,0.0,.83));
  if (disk) { result += smoothstep(.99984,.99994,mu)*solar*24.0; }
  return result;
}

fn cloudsLow(q: vec2f) -> f32 {
  let coverage=F.weather.w;
  let n=vnoise(q)*.72+vnoise(q*2.1+12.5)*.28;
  return smoothstep(.75-coverage*.32,.92-coverage*.27,n);
}
fn cloudField(position: vec2f) -> vec2f {
  return position * .0036 - F.wind.xy * (F.time * .013);
}

fn cloudSun(p: vec3f, sun: vec3f) -> f32 {
  if (F.daylight<.03 || F.weather.w<.13) { return 1.0; }
  let q = cloudField(p.xz + sun.xz * (620.0 - p.y) / max(sun.y, .10));
  return 1.0-cloudsLow(q)*(.21+.41*F.weather.w);
}

fn cloudLayers(dir: vec3f, sun: vec3f, sunlight: vec3f, sky: vec3f) -> vec3f {
  // The angular map keeps the thin cirrus continuous at the zenith.
  let angular = dir.xz / (1.0 + dir.y);
  let wind = F.wind.xy * inverseSqrt(max(.01, dot(F.wind.xy, F.wind.xy)));
  let side = vec2f(-wind.y, wind.x);
  let cirrusUV = vec2f(dot(angular, wind) * 7.0, dot(angular, side) * 17.0)
    - vec2f(F.time * .018, F.time * .004);
  let wisp = vnoise(cirrusUV) * .69 + vnoise(cirrusUV * 2.4 + 5.7) * .31;
  let veil = smoothstep(.57, .87, wisp) * smoothstep(.075, .25, dir.y);
  let cirrus = mix(sky, vec3f(.63, .69, .76) * mix(vec3f(1.0), sunlight, .23), veil * .34);

  // Four samples through a shallow layer give the cumulus thickness and
  // parallax. The ground shadow uses the same density field at the cloud base.
  let vertical = max(.10, dir.y + .04);
  let base = cloudField(F.camPos.xz + dir.xz * (620.0 - F.camPos.y) / vertical);
  let path = dir.xz * (.54 / vertical);
  let sunPath = sun.xz * (.29 / max(.19, sun.y));
  let forward = pow(max(0.0, dot(dir, sun)), 8.0);
  let horizon = smoothstep(.065, .21, dir.y);
  let fill = vec3f(.23, .31, .43);
  var color = vec3f(0.0);
  var transmittance = 1.0;
  for (var sampleIndex = 0u; sampleIndex < 4u; sampleIndex++) {
    let height = (f32(sampleIndex) + .5) * .25;
    let point = base + path * height;
    let mass = cloudsLow(point);
    if (mass <= .004) { continue; }
    let edge = vnoise(point * 4.3 + vec2f(height * 2.5, 9.7));
    let density = max(0.0, mass - (1.0 - edge) * .24) *
      (1.0 - (height - .48) * (height - .48) * 2.2);
    let alpha = 1.0 - exp(-density * min(2.0, .64 / vertical) * horizon);
    let overhead = cloudsLow(point + sunPath * (1.0 - height)) * (1.0 - height);
    let lit = exp(-overhead * 3.6);
    let rim = (1.0 - smoothstep(.15, .64, density)) * forward;
    let scatter = fill + sunlight * (lit * (.41 + .21 * forward) + rim * .32);
    color += scatter * (transmittance * alpha);
    transmittance *= 1.0 - alpha;
  }
  return color + cirrus * transmittance;
}

fn skyColor(dir: vec3f, m: f32, clouds: bool) -> vec3f {
  if(F.portrait>.5) { return vec3f(.18+.10*max(dir.y,0.0)); }
  let sd = lookv(0u, m);
  let sun = normalize(sd.xyz);
  var day = vec3f(0);
  if(F.daylight>.001) {
    day=atmosphere(dir,sun,clouds);
    if (clouds && dir.y > .025 && F.daylight > .05) {
      day = cloudLayers(dir, sun, lookv(1u, m).rgb, day);
    }
    if(F.daylight>=1.0){return day;}
  }
  let zen = lookv(2u, m);
  let hor = lookv(3u, m);
  let up = clamp(dir.y, -1.0, 1.0);
  let h = pow(1.0 - sat(up), 3.0);
  var c = mix(zen.rgb, hor.rgb, h) * zen.w;
  // the city's glow pools low, strongest towards the horizon
  c += hor.rgb * hor.w * exp(-max(up, 0.0) * 5.0) * 0.55;
  if (up < 0.0) { c = mix(c, hor.rgb * 0.35 * zen.w, sat(-up * 3.0)); }
  if (clouds && up > 0.02) {
    let q = dir.xz / (up + 0.25) * 0.9 + vec2f(F.time * 0.01, F.time * 0.004);
    let cl = fbm2(q, 0.02);
    let lit = smoothstep(0.35, 0.8, cl);
    c *= mix(0.55, 1.35, lit) * (1.0 + 0.6 * exp(-up * 3.0) * lit);
  }
  // diffuse moon behind the cloud deck
  let md = sat(dot(dir,sun));
  c += lookv(1u, m).rgb * (pow(md, 220.0) * 0.5 + pow(md, 14.0) * 0.03) * sd.w * 0.5;
  if (F.daylight<.001) { return c; }
  return mix(c,day,F.daylight);
}

// ---- clusters --------------------------------------------------------------------------------------------------------------
fn clusterSlice(viewZ: f32) -> u32 {
  let s = log(max(viewZ, CL_NEAR) / CL_NEAR) / log(CL_FAR / CL_NEAR) * f32(CL_Z);
  return min(u32(max(s, 0.0)), CL_Z - 1u);
}
fn clusterOf(uv: vec2f, viewZ: f32) -> u32 {
  let x = min(u32(max(uv.x, 0.0) * f32(CL_X)), CL_X - 1u);
  let y = min(u32(max(uv.y, 0.0) * f32(CL_Y)), CL_Y - 1u);
  return (clusterSlice(viewZ) * CL_Y + y) * CL_X + x;
}
fn lightFlicker(i: u32, fl: f32) -> f32 {
  if (fl <= 0.0) { return 1.0; }
  let h = hash11(f32(i) * 7.13);
  let slow = vnoise1(F.time * (3.0 + h * 5.0) + h * 100.0);
  let drop = step(0.94, hash11(floor(F.time * (7.0 + h * 6.0)) + h * 50.0));
  return clamp(1.0 - fl * (0.5 * slow + 0.9 * drop), 0.0, 1.0);
}

// ---- BRDF ---------------------------------------------------------------------------------------------------------------------
fn D_GGX(NoH: f32, a: f32) -> f32 {
  let a2 = a * a;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-7);
}
fn V_Smith(NoV: f32, NoL: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / (gv + gl + 1e-5);
}
fn F_Schlick(f0: vec3f, VoH: f32) -> vec3f { return f0 + (vec3f(1.0) - f0) * pow(1.0 - VoH, 5.0); }
fn envBRDF(f0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + vec3f(ab.y);
}
