// Auto exposure: centre-weighted geometric mean of the previous frame's luminance, adapted over time in log space.
@group(1) @binding(0) var srcTex: texture_2d<f32>;
@group(1) @binding(1) var<storage, read_write> expo: array<f32>;

var<workgroup> shSum: array<f32, 256>;
var<workgroup> shW: array<f32, 256>;
var<workgroup> faceSummary: array<vec2f,256>;
var<workgroup> histogram: array<atomic<u32>, 64>;

@compute @workgroup_size(256)
fn expose(@builtin(local_invocation_index) li: u32) {
  if (li < 64u) { atomicStore(&histogram[li],0u); }
  workgroupBarrier();
  var s = 0.0;
  var w = 0.0;
  var face=vec2f(0);
  for (var k = 0u; k < 9u; k++) {
    let idx = li * 9u + k;
    let gx = f32(idx % 64u);
    let gy = f32(idx / 64u);
    let uv = vec2f((gx + 0.5) / 64.0, (gy + 0.5) / 36.0);
    let tap=textureSampleLevel(srcTex,smpLinear,uv*F.renderSize/F.outSize,0.0);
    if(!finite4(tap)){continue;}
    let l=clamp(luma(tap.rgb),1e-4,200.0);
    let logL=log2(l);
    let d = (uv - 0.5) * vec2f(1.6, 1.0);
    let wt = exp(-dot(d, d) * 3.0);
    let bin=u32(clamp((logL+14.0)*3.0,0.0,63.0));
    atomicAdd(&histogram[bin],1u);
    let faceWeight=sat(-tap.a)*wt;
    face+=vec2f(logL,1.0)*faceWeight;
    s+=logL*wt;
    w+=wt;
  }
  shSum[li] = s; shW[li] = w; faceSummary[li]=face;
  workgroupBarrier();
  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    if (li < stride) {
      shSum[li]+=shSum[li+stride]; shW[li]+=shW[li+stride];
      faceSummary[li]+=faceSummary[li+stride];
    }
    workgroupBarrier();
  }
  if (li == 0u) {
    if (F.portrait>.5) { expo[0]=1.0; return; }
    let avg = exp2(shSum[0] / max(shW[0], 1e-4));
    let em = lookv(7u, select(0.0, 1.0, F.eraBlend > 0.5)).w;
    // night scenes should stay night: aim for a low mid-tone, not middle grey
    let key = mix(.055,.185,F.daylight) * em;
    var cumulative = 0u;
    var median = avg;
    for (var bin=0u;bin<64u;bin++) {
      cumulative += atomicLoad(&histogram[bin]);
      if (cumulative >= 1152u) { median = exp2((f32(bin)+.5)/3.0-14.0); break; }
    }
    let sceneExposure=clamp(key/max(mix(avg,median,.77),1e-4),.18,9.0);
    let faceSamples=faceSummary[0].y;
    let faceLuminance=exp2(faceSummary[0].x/max(faceSamples,.01));
    let faceExposure=clamp(.54/max(faceLuminance,.001),.18,sceneExposure);
    // Meter a close-up only when enough of the grid sees actual sunlight
    // on the face. A passing or shaded face cannot raise the exposure.
    let tgt=mix(sceneExposure,faceExposure,smoothstep(13.0,43.0,faceSamples));
    var cur = expo[0];
    if (F.historyValid < 0.5 || cur <= 0.0) { cur = tgt; }
    let up = tgt > cur;
    let k = 1.0 - exp(-F.dt * select(2.6, 0.9, up));
    let le = log2(cur) + (log2(tgt) - log2(cur)) * k;
    expo[0] = exp2(le);
    expo[1] = avg;
  }
}
