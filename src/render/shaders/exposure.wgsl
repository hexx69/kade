// Auto exposure: centre-weighted geometric mean of the previous frame's luminance, adapted over time in log space.
@group(1) @binding(0) var srcTex: texture_2d<f32>;
@group(1) @binding(1) var<storage, read_write> expo: array<f32>;

var<workgroup> shSum: array<f32, 256>;
var<workgroup> shW: array<f32, 256>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  var s = 0.0;
  var w = 0.0;
  for (var k = 0u; k < 9u; k++) {
    let idx = li * 9u + k;
    let gx = f32(idx % 64u);
    let gy = f32(idx / 64u);
    let uv = vec2f((gx + 0.5) / 64.0, (gy + 0.5) / 36.0);
    let c = textureSampleLevel(srcTex, smpLinear, uv, 0.0).rgb;
    let l = clamp(luma(c), 1e-4, 200.0);
    let d = (uv - 0.5) * vec2f(1.6, 1.0);
    let wt = exp(-dot(d, d) * 3.0);
    s += log2(l) * wt;
    w += wt;
  }
  shSum[li] = s; shW[li] = w;
  workgroupBarrier();
  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    if (li < stride) { shSum[li] += shSum[li + stride]; shW[li] += shW[li + stride]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    let avg = exp2(shSum[0] / max(shW[0], 1e-4));
    let em = lookv(7u, select(0.0, 1.0, F.eraBlend > 0.5)).w;
    // night scenes should stay night: aim for a low mid-tone, not middle grey
    let key = 0.085 * em;
    let tgt = clamp(key / max(avg, 1e-4), 0.25, 14.0);
    var cur = expo[0];
    if (F.historyValid < 0.5 || cur <= 0.0) { cur = tgt; }
    let up = tgt > cur;
    let k = 1.0 - exp(-F.dt * select(2.6, 0.9, up));
    let le = log2(cur) + (log2(tgt) - log2(cur)) * k;
    expo[0] = exp2(le);
    expo[1] = avg;
  }
}
