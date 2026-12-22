@group(1) @binding(0) var depthTex: texture_depth_2d;
@group(1) @binding(1) var normalTex: texture_2d<f32>;
@group(1) @binding(2) var historyTex: texture_2d<f32>;
@group(1) @binding(3) var velocityTex: texture_2d<f32>;
@group(1) @binding(4) var aoOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(5) var ssrOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(6) var bounceOut: texture_storage_2d<rgba16float, write>;

@group(1) @binding(7) var<storage, read> grid: array<u32>;
@group(1) @binding(8) var<storage, read> probes: array<Probe>;
@group(1) @binding(9) var<storage, read> clusterCount: array<u32>;
@group(1) @binding(10) var<storage, read> clusterIdx: array<u32>;

fn contact(origin: vec3f, ray: vec3f, distance: f32) -> f32 {
  var vis = 1.0;
  for (var i=0u;i<6u;i++) {
    let t = (f32(i)+.65)/6.0;
    let p = origin+ray*distance*t*t;
    let c = F.viewProj*vec4f(p,1);
    if (c.w<=F.near) { break; }
    let uv = c.xy/c.w*vec2f(.5,-.5)+.5;
    if (any(uv<=vec2f(0)) || any(uv>=vec2f(1))) { break; }
    let z = linZ(textureLoad(depthTex,vec2i(uv*F.renderSize),0));
    let dz=c.w-z;
    vis=min(vis,1.0-smoothstep(.015,.05,dz)*(1.0-smoothstep(.08,.18,dz)));
  }
  return vis;
}

fn historyAt(uv: vec2f, pixel: vec2i) -> vec3f {
  if (F.historyValid < 0.5) { return vec3f(0); }
  let motion=textureLoad(velocityTex,pixel,0).xy;
  if(!finite2(motion)){return vec3f(0);}
  let coord = uv - motion - F.jitter * vec2f(0.5, -0.5);
  if (any(coord < vec2f(0)) || any(coord >= vec2f(1))) { return vec3f(0); }
  return validColor(textureSampleLevel(historyTex,smpLinear,coord,0).rgb,vec3f(0));
}

@compute @workgroup_size(8,8)
fn screen(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(F.halfSize))) { return; }
  let outPixel = vec2i(id.xy);
  let limit = vec2i(F.renderSize) - 1;
  let pixel=min(outPixel*i32(F.effectStep)+1,limit);
  let rawDepth=textureLoad(depthTex,pixel,0);
  let dep=select(0.0,rawDepth,finite1(rawDepth));
  let uv = (vec2f(pixel) + 0.5) / F.renderSize;
  let z = min(linZ(dep), 1024.0);
  var indirect = vec3f(0);
  var ao = 0.0;
  var sunContact = 1.0;
  var localContact = 1.0;
  var localId = 0.0;
  var reflected = vec4f(0);
  if (dep > 0.0) {
    let wp = worldFromDepth(uv, dep);
    let nr = textureLoad(normalTex, pixel, 0);
    let n=unitOr(nr.xyz,vec3f(0,1,0));
    let rough=select(1.0,clamp(nr.w,.025,1.0),finite1(nr.w));
    let direct = lookv(0u,eraMixAt(wp));
    let sun = normalize(direct.xyz);
    let originContact = wp+n*.032;
    if (direct.w>.25 && dot(n,sun)>.05 && z<48.0) { sunContact=contact(originContact,sun,.73); }
    if (F.daylight<.88 && z<35.0) {
      let cluster=clusterOf(uv,z);
      var importance=.035;
      for(var k=0u;k<min(clusterCount[cluster],12u);k++) {
        let id=clusterIdx[cluster*CL_MAXL+k];
        let lamp=lights[id];
        let delta=lamp.pos-wp;
        let d=length(delta);
        let strength=lamp.intensity*max(0.0,dot(n,delta/max(d,.001)))/(d*d+.3);
        if (d<lamp.range && strength>importance) { localId=f32(id)+1.0; importance=strength; }
      }
      if (localId>0.0) {
        let delta=lights[u32(localId)-1u].pos-originContact;
        localContact=contact(originContact,normalize(delta),min(length(delta)*.95,.92));
      }
    }
    let angle = ign(vec2f(outPixel), 0u) * TAU;
    // The longer kernel contributes colour bleed. Occlusion is confined
    // to nearby geometry so wall intersections do not grow a broad dark fringe.
    let rad = min(28.0,F.renderSize.y*1.3/z);
    for (var i = 0u; i < F.aoSteps * 2u; i++) {
      let a = angle + f32(i) * 2.39996;
      let radius = sqrt((f32(i) + .5) / f32(F.aoSteps * 2u));
      let q = clamp(pixel + vec2i(vec2f(cos(a), sin(a)) * rad * radius), vec2i(0), limit);
      let d = textureLoad(depthTex, q, 0);
      if (!finite1(d) || d <= 0.0 || all(q == pixel)) { continue; }
      let coord = (vec2f(q) + .5) / F.renderSize;
      let diff = worldFromDepth(coord, d) - wp;
      let d2=dot(diff,diff);
      if(!finite1(d2)){continue;}
      let l = diff * inverseSqrt(max(d2, .001));
      let facing = sat(dot(n, l) - .06);
      let close = exp(-d2 * 1.1);
      let separation=dot(n,diff);
      let nearOccluder=1.0-smoothstep(.055,.30,d2);
      let deliberateContact=smoothstep(.012,.070,separation);
      ao+=facing*nearOccluder*deliberateContact;
      let other=textureLoad(normalTex,q,0).xyz;
      let emit=select(0.0,sat(dot(other,-l)),finite3(other));
      indirect += min(historyAt(coord, q), vec3f(5)) * facing * emit * close;
    }
    indirect *= 2.0 / max(f32(F.aoSteps * 2u), 1.0);
    if(F.probeMode!=2u) { indirect+=validColor(probeLight(wp,n),vec3f(0))*.86; }
    if (rough < .72 && F.historyValid > .5) {
      let r = reflect(normalize(wp - F.camPos), n);
      let origin = wp + n * .04;
      var lastT = .04;
      for (var i = 0u; i < F.ssrSteps; i++) {
        let stepIndex = f32(i) + 1.0;
        let t=.045*stepIndex + select(.025,.046,F.effectStep>2.5)*stepIndex*stepIndex;
        let cp = F.viewProj * vec4f(origin + t * r, 1);
        if (cp.w < F.near) { break; }
        let coord = cp.xy / cp.w * vec2f(.5,-.5) + .5;
        if (any(coord <= vec2f(0)) || any(coord >= vec2f(1))) { break; }
        let q = min(vec2i(coord * F.renderSize), limit);
        let d = textureLoad(depthTex, q, 0);
        if (d > 0.0 && cp.w > linZ(d)) {
          var lo = lastT;
          var hi = t;
          var hit = coord;
          for (var j = 0; j < 4; j++) {
            let mid = (lo + hi) * .5;
            let h = F.viewProj * vec4f(origin + mid * r, 1);
            let v = h.xy / h.w * vec2f(.5,-.5) + .5;
            let qp = clamp(vec2i(v * F.renderSize), vec2i(0), limit);
            if (h.w > linZ(textureLoad(depthTex, qp, 0))) { hi = mid; hit = v; }
            else { lo = mid; }
          }
          let hp = clamp(vec2i(hit * F.renderSize), vec2i(0), limit);
          let hpDepth = linZ(textureLoad(depthTex, hp, 0));
          let hClip = F.viewProj * vec4f(origin + hi * r, 1);
          let other = textureLoad(normalTex, hp, 0).xyz;
          if (abs(hClip.w - hpDepth) < .22 + hpDepth * .017 && dot(other, r) < -.07) {
            let edge = min(min(hit.x, hit.y), 1.0 - max(hit.x, hit.y));
            let confidence = smoothstep(0.0, .10, edge) * (1.0 - smoothstep(.12, .72, rough));
            var radiance = historyAt(hit, hp) * .5;
            let blur = max(1, i32(rough * 15.0));
            for (var j = -1; j <= 1; j += 2) {
              let tap = clamp(hp + vec2i(j * blur, 0), vec2i(0), limit);
              radiance += historyAt((vec2f(tap) + .5) / F.renderSize, tap) * .25;
            }
            reflected = vec4f(radiance * confidence, confidence);
            break;
          }
        }
        lastT = t;
      }
      if (rough < .44 && reflected.a < .77) {
        reflected += voxelReflection(wp,n,r) * (1.0-reflected.a) * (1.0-smoothstep(.14,.44,rough));
      }
    }
  }
  let count = max(f32(F.aoSteps * 2u), 1.0);
  let visibility=select(1.0,exp(-ao*2.7/count),finite1(ao));
  textureStore(aoOut,outPixel,vec4f(visibility,z,select(1.0,sunContact,finite1(sunContact)),
    select(1.0,localContact,finite1(localContact))));
  textureStore(ssrOut,outPixel,select(vec4f(0),reflected,finite4(reflected)));
  textureStore(bounceOut,outPixel,vec4f(validColor(indirect,vec3f(0)),localId));
}
