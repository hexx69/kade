// Bloom: a 13-tap downsample chain (the first level soft-thresholds in exposed space) and an additive tent upsample.
@group(1) @binding(0) var srcTex: texture_2d<f32>;
@group(1) @binding(1) var<storage, read> expo: array<f32>;

fn tap(uv: vec2f) -> vec3f { return min(textureSampleLevel(srcTex, smpLinear, uv, 0.0).rgb, vec3f(400.0)); }

fn prefilter(c: vec3f) -> vec3f {
  let e = expo[0];
  let lum = max(c.r, max(c.g, c.b)) * e;
  let knee = 0.5;
  let thr = 0.9;
  var s = clamp(lum - thr + knee, 0.0, 2.0 * knee);
  s = s * s / (4.0 * knee + 1e-4);
  let w = max(s, lum - thr) / max(lum, 1e-4);
  return c * (w + 0.03);
}

fn down13(uv: vec2f, t: vec2f, first: bool) -> vec3f {
  var a = tap(uv + t * vec2f(-2.0, 2.0)); var b = tap(uv + t * vec2f(0.0, 2.0)); var c = tap(uv + t * vec2f(2.0, 2.0));
  var d = tap(uv + t * vec2f(-2.0, 0.0)); var e = tap(uv); var f = tap(uv + t * vec2f(2.0, 0.0));
  var g = tap(uv + t * vec2f(-2.0, -2.0)); var h = tap(uv + t * vec2f(0.0, -2.0)); var i = tap(uv + t * vec2f(2.0, -2.0));
  var j = tap(uv + t * vec2f(-1.0, 1.0)); var k = tap(uv + t * vec2f(1.0, 1.0));
  var l = tap(uv + t * vec2f(-1.0, -1.0)); var m = tap(uv + t * vec2f(1.0, -1.0));
  if (first) {
    a = prefilter(a); b = prefilter(b); c = prefilter(c); d = prefilter(d); e = prefilter(e); f = prefilter(f);
    g = prefilter(g); h = prefilter(h); i = prefilter(i); j = prefilter(j); k = prefilter(k); l = prefilter(l); m = prefilter(m);
  }
  return e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
}

@fragment
fn fs_down0(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(srcTex));
  let t = 1.0 / sz;
  let uv = pos.xy / ceil(sz * 0.5);
  return vec4f(down13(uv, t, true), 1.0);
}
@fragment
fn fs_down(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(srcTex));
  let t = 1.0 / sz;
  let uv = pos.xy / ceil(sz * 0.5);
  return vec4f(down13(uv, t, false), 1.0);
}
@fragment
fn fs_up(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(srcTex));
  let t = 1.0 / sz;
  let uv = pos.xy / (sz * 2.0);
  var c = tap(uv) * 4.0;
  c += tap(uv + t * vec2f(-1.0, 0.0)) * 2.0 + tap(uv + t * vec2f(1.0, 0.0)) * 2.0;
  c += tap(uv + t * vec2f(0.0, -1.0)) * 2.0 + tap(uv + t * vec2f(0.0, 1.0)) * 2.0;
  c += tap(uv + t * vec2f(-1.0, -1.0)) + tap(uv + t * vec2f(1.0, -1.0)) + tap(uv + t * vec2f(-1.0, 1.0)) + tap(uv + t * vec2f(1.0, 1.0));
  return vec4f(c / 16.0 * 0.8, 1.0);
}
