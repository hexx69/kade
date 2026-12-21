// Final pass: era-switch wave (distortion, glitch, ring), chromatic aberration, bloom, exposure, per-pixel era grade,
// filmic tonemap, vignette, grain, dither.
@group(1) @binding(0) var sceneTex: texture_2d<f32>;
@group(1) @binding(1) var bloomTex: texture_2d<f32>;
@group(1) @binding(2) var<storage, read> expo: array<f32>;
@group(1) @binding(3) var depthTex: texture_depth_2d;

fn aces(x: vec3f) -> vec3f {
  // Hill's fit of the ACES RRT+ODT, with the input/output matrices
  let m1 = mat3x3f(vec3f(0.59719, 0.07600, 0.02840), vec3f(0.35458, 0.90834, 0.13383), vec3f(0.04823, 0.01566, 0.83777));
  let m2 = mat3x3f(vec3f(1.60475, -0.10208, -0.00327), vec3f(-0.53108, 1.10813, -0.07276), vec3f(-0.07367, -0.00605, 1.07602));
  let v = m1 * x;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(m2 * (a / b), vec3f(0.0), vec3f(1.0));
}
fn oetf(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

@fragment
fn fs_composite(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / F.outSize;
  let rpix = vec2i(clamp(uv * F.renderSize, vec2f(0.0), F.renderSize - 1.0));
  let dep = textureLoad(depthTex, rpix, 0);
  var wp = worldFromDepth(uv, dep);
  var rayDir = normalize(wp - F.camPos);
  if (dep <= 0.0) { wp = F.camPos + vec3f(rayDir.x, 0.0, rayDir.z) * 900.0; }
  let em = eraMixAt(wp);
  let ar = F.outSize.x / F.outSize.y;

  // era switch wave
  var duv = vec2f(0.0);
  var ringGlow = vec3f(0.0);
  var split = 0.0;
  var scan = 1.0;
  if (F.transition > 0.5) {
    let dist = distance(wp.xz, F.playerPos.xz);
    let rr = dist - F.waveRadius;
    let sig = 3.0 + 0.045 * F.waveRadius;
    let band = exp(-rr * rr / (2.0 * sig * sig));
    let wide = exp(-rr * rr / (2.0 * sig * sig * 16.0));
    let row = floor(uv.y * 70.0);
    let tq = floor(F.time * 18.0);
    let gh = hash11(row * 1.37 + tq * 7.1);
    let gate = step(0.72, gh);
    // behind the front: slabs shearing sideways; at the front: a shock distortion pushing outwards
    let behind = smoothstep(0.0, -sig * 5.0, rr) * (1.0 - smoothstep(-sig * 14.0, -sig * 5.0, rr));
    duv.x += gate * (gh - 0.72) * 0.22 * (band + behind * 0.6);
    let n2 = vec2f(vnoise(uv * 40.0 + tq), vnoise(uv * 40.0 + 17.0 + tq)) - 0.5;
    duv += n2 * 0.03 * band + vec2f(0.0, 1.0) * (rr / (sig * 8.0)) * band * 0.004;
    split = (band * 0.012 + wide * 0.003 + gate * behind * 0.02);
    let tgt = select(vec3f(1.0, 0.55, 0.15), vec3f(0.2, 0.9, 1.0), F.eraTarget == ERA_FUTURE);
    let alt = select(vec3f(0.2, 0.7, 1.0), vec3f(1.0, 0.15, 0.8), F.eraTarget == ERA_FUTURE);
    let ringC = mix(tgt, alt, step(0.5, fract(F.time * 5.0 + dist * 0.05)));
    ringGlow = ringC * (band * 9.0 + wide * 0.5 + gate * behind * 2.2) * 1.0;
    scan = 1.0 - 0.28 * behind * step(0.5, fract(pos.y * 0.5));
  }

  // chromatic aberration (a little always, a lot at the wave)
  let cvec = (uv - 0.5) * vec2f(ar, 1.0);
  let ca = 0.0007 + 0.0016 * dot(cvec, cvec) + split;
  let uvd = uv + duv;
  let dir = normalize(cvec + vec2f(1e-4, 0.0));
  var col = vec3f(
    textureSampleLevel(sceneTex, smpLinear, uvd + dir * ca * vec2f(1.0 / ar, 1.0), 0.0).r,
    textureSampleLevel(sceneTex, smpLinear, uvd, 0.0).g,
    textureSampleLevel(sceneTex, smpLinear, uvd - dir * ca * vec2f(1.0 / ar, 1.0), 0.0).b);
  let bl = textureSampleLevel(bloomTex, smpLinear, uvd, 0.0).rgb;
  let look7 = lookv(7u, em);
  col += bl * look7.x * 0.55;
  col += ringGlow / max(expo[0], 1e-3) * 0.35;
  col *= scan;
  col *= expo[0];

  // per-pixel era grade
  let g = lookv(6u, em);
  let l0 = luma(col);
  col = mix(col, col * g.rgb, 1.0 - smoothstep(0.0, 0.5, l0));
  col = vec3f(l0) + (col - vec3f(l0)) * g.w;
  col = aces(col * 1.0);
  // mild contrast curve
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);

  // vignette, grain, dither
  let vr = dot(cvec, cvec);
  col *= 1.0 - 0.55 * smoothstep(0.18, 0.95, vr);
  let gr = hash12(pos.xy + vec2f(f32(F.frame & 255u) * 17.0, 3.0)) - 0.5;
  col += gr * 0.022 * (1.0 - 0.6 * luma(col));
  var o = oetf(col);
  o += (hash12(pos.xy * 1.37 + 11.0 + f32(F.frame & 63u)) - 0.5) / 255.0;
  return vec4f(o, 1.0);
}
