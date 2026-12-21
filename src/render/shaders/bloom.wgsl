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

fn down5(uv: vec2f, t: vec2f) -> vec3f {
  let s = tap(uv+t*vec2f(-1,-1))+tap(uv+t*vec2f(1,-1))+
    tap(uv+t*vec2f(1,1))+tap(uv+t*vec2f(-1,1));
  return (s+tap(uv)*4.0)*.125;
}

@fragment
fn fs_down0(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size=vec2f(textureDimensions(srcTex));
  let uv=pos.xy/ceil(size*.25);
  return vec4f(prefilter(down5(uv,vec2f(1.5)/size)),1.0);
}

@fragment
fn fs_down(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size=vec2f(textureDimensions(srcTex));
  let uv=pos.xy/ceil(size*.5);
  return vec4f(down5(uv,vec2f(.78)/size),1.0);
}
@fragment
fn fs_up(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(srcTex));
  let t = 1.0 / sz;
  let uv = pos.xy / (sz * 2.0);
  let c=down5(uv,t*.88);
  return vec4f(c*.76,1.0);
}
