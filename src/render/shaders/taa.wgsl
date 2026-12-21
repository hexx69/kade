// Temporal anti-aliasing with upscaling: reconstructs output pixels from the jittered, lower resolution frame and the
// reprojected history, with variance clipping so moving things leave no trails.
@group(1) @binding(0) var curTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var velTex: texture_2d<f32>;
@group(1) @binding(3) var histTex: texture_2d<f32>;

fn comp(c: vec3f) -> vec3f { return c / (1.0 + luma(c)); }
fn uncomp(c: vec3f) -> vec3f { return c / max(1.0 - luma(c), 0.02); }
fn toYC(c: vec3f) -> vec3f {
  return vec3f(c.r * 0.25 + c.g * 0.5 + c.b * 0.25, c.r * 0.5 - c.b * 0.5, -c.r * 0.25 + c.g * 0.5 - c.b * 0.25);
}
fn fromYC(c: vec3f) -> vec3f {
  return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
}

fn histCatmull(uv: vec2f) -> vec3f {
  let size = F.outSize;
  let pos = uv * size;
  let c = floor(pos - 0.5) + 0.5;
  let f = pos - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t12 = w2 / w12;
  let p0 = (c - 1.0) / size;
  let p3 = (c + 2.0) / size;
  let p12 = (c + t12) / size;
  var r = textureSampleLevel(histTex, smpLinear, vec2f(p12.x, p0.y), 0.0).rgb * (w12.x * w0.y);
  r += textureSampleLevel(histTex, smpLinear, vec2f(p0.x, p12.y), 0.0).rgb * (w0.x * w12.y);
  r += textureSampleLevel(histTex, smpLinear, vec2f(p12.x, p12.y), 0.0).rgb * (w12.x * w12.y);
  r += textureSampleLevel(histTex, smpLinear, vec2f(p3.x, p12.y), 0.0).rgb * (w3.x * w12.y);
  r += textureSampleLevel(histTex, smpLinear, vec2f(p12.x, p3.y), 0.0).rgb * (w12.x * w3.y);
  return max(r, vec3f(0.0));
}

@fragment
fn fs_taa(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / F.outSize;
  let rs = F.renderSize;
  let jPx = vec2f(F.jitter.x * 0.5, -F.jitter.y * 0.5) * rs;
  let rp = uv * rs;
  let c0 = vec2i(floor(rp + jPx));
  let hi = vec2i(rs) - 1;
  var sum = vec3f(0.0);
  var wsum = 0.0;
  var m1 = vec3f(0.0);
  var m2 = vec3f(0.0);
  var cen = vec3f(0.0);
  var nearest = 0.0;
  var nearestPix = c0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let pi = clamp(c0 + vec2i(i, j), vec2i(0), hi);
      let raw = textureLoad(curTex, pi, 0).rgb;
      let col = comp(min(raw, vec3f(2000.0)));
      let sp = vec2f(c0 + vec2i(i, j)) + 0.5 - jPx;
      let d = sp - rp;
      let w = exp(-2.3 * dot(d, d));
      sum += col * w; wsum += w;
      let yc = toYC(col);
      m1 += yc; m2 += yc * yc;
      if (i == 0 && j == 0) { cen = col; }
      let dep = textureLoad(depthTex, pi, 0);
      if (dep > nearest) { nearest = dep; nearestPix = pi; }
    }
  }
  var cur = sum / max(wsum, 1e-4);
  let vel = textureLoad(velTex, nearestPix, 0).rg;
  let hUV = uv - vel;
  var outc = cur;
  if (F.historyValid > 0.5 && all(hUV > vec2f(0.0)) && all(hUV < vec2f(1.0))) {
    var h = comp(histCatmull(hUV));
    // variance clipping in a luma/chroma space
    let mu = m1 / 9.0;
    let sigma = sqrt(max(m2 / 9.0 - mu * mu, vec3f(0.0)));
    let gamma = 1.25;
    let hy = toYC(h);
    let dir = hy - mu;
    let ext = max(gamma * sigma, vec3f(1e-4));
    let q = abs(dir) / ext;
    let t = max(q.x, max(q.y, q.z));
    if (t > 1.0) { h = fromYC(mu + dir / t); }
    let speed = length(vel * F.outSize);
    var a = 0.07 + clamp(speed * 0.05, 0.0, 0.6);
    // when upscaling there are fewer fresh samples per output pixel, so lean on history a little more
    a = mix(a, a * 0.7, 1.0 - clamp(F.renderSize.x / F.outSize.x, 0.0, 1.0));
    outc = mix(h, cur, a);
  }
  return vec4f(uncomp(outc), 1.0);
}
