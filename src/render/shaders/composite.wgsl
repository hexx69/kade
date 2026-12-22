// Final pass: era-switch wave (distortion, glitch, ring), chromatic aberration, bloom, exposure, per-pixel era grade,
// filmic tonemap, vignette, grain, dither.
@group(1) @binding(4) var bloomTex: texture_2d<f32>;
@group(1) @binding(5) var<storage, read> expo: array<f32>;

struct Presented { @location(0) history: vec4f, @location(1) canvas: vec4f }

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

fn circleOfConfusion(depth:f32) -> f32 {
  let z=linZ(depth);
  let relative=abs(z-F.lensFocus)/max(z,.08);
  return min(28.0,relative*F.lensStrength*26.0);
}

fn lensBlur(sharp:vec3f, pos:vec2f) -> vec3f {
  let rp=pos/F.outSize*F.renderSize;
  let hi=vec2i(F.renderSize)-1;
  let center=textureLoad(depthTex,clamp(vec2i(rp),vec2i(0),hi),0);
  let coc=circleOfConfusion(center);
  if(coc<.85){return sharp;}
  let depth=linZ(center);
  let dims=vec2f(textureDimensions(curTex));
  var sum=sharp*.82;var weights=.82;
  for(var i=0u;i<10u;i++) {
    let angle=f32(i)*2.399963;
    let radius=sqrt((f32(i)+.48)/10.0)*coc;
    let shift=vec2f(cos(angle),sin(angle))*radius*F.renderSize/F.outSize;
    let q=clamp(rp+shift,vec2f(.5),F.renderSize-.5);
    let sampleDepth=textureLoad(depthTex,vec2i(q),0);
    let tapCoc=circleOfConfusion(sampleDepth);
    let reject=select(.11,1.0,linZ(sampleDepth)>=depth*.91 || tapCoc>radius*.55);
    let weight=reject*smoothstep(0.0,2.0,tapCoc+1.0);
    sum+=textureSampleLevel(curTex,smpLinear,q/dims,0.0).rgb*weight;weights+=weight;
  }
  return mix(sharp,sum/weights,smoothstep(.85,3.3,coc));
}

@fragment
fn fs_composite(@builtin(position) pos: vec4f) -> Presented {
  let taa=resolveTemporal(pos);
  let uv = pos.xy / F.outSize;
  var em=F.eraBlend;
  let ar = F.outSize.x / F.outSize.y;

  // era switch wave
  var duv = vec2f(0.0);
  var ringGlow = vec3f(0.0);
  var split = 0.0;
  var scan = 1.0;
  if (F.transition > .5) {
    let rpix=vec2i(clamp(uv*F.renderSize,vec2f(0),F.renderSize-1.0));
    let dep=textureLoad(depthTex,rpix,0);
    var wp=worldFromDepth(uv,max(dep,1e-5));
    if (dep<=0.0) { wp=F.camPos+normalize(wp-F.camPos)*900.0; }
    em=eraMixAt(wp);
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

  let cvec=(uv-.5)*vec2f(ar,1);
  let uvd=uv+duv;
  var col=taa.display;
  if(F.lensStrength>.001){ col=lensBlur(col,pos.xy); }
  if (split>0.00001) {
    let dir=normalize(cvec+vec2f(1e-4,0));
    let offset=dir*split*vec2f(1.0/ar,1.0);
    col.r=textureSampleLevel(histTex,smpLinear,uvd+offset,0.0).r;
    col.b=textureSampleLevel(histTex,smpLinear,uvd-offset,0.0).b;
  }
  if (F.bloomEnabled>.5) {
    let bl=textureSampleLevel(bloomTex,smpLinear,uvd,0.0).rgb;
    col+=bl*lookv(7u,em).x*.105*(1.0-F.daylight*.85);
  }
  col += ringGlow / max(expo[0], 1e-3) * 0.35;
  col *= scan;
  col *= expo[0] * F.exposureBias;

  // per-pixel era grade
  let g = lookv(6u, em);
  let l0 = luma(col);
  col = mix(col,col*g.rgb,(1.0-smoothstep(0.0,.5,l0))*.18*(1.0-F.daylight));
  col = vec3f(l0) + (col - vec3f(l0)) * g.w;
  col = aces(col * 1.0);
  // mild contrast curve
  col = mix(col,col*col*(3.0-2.0*col),.10*(1.0-F.daylight));

  // vignette, grain, dither
  if (F.postEffects>.5 && F.daylight<.5) {
    let gr=hash12(pos.xy+vec2f(f32(F.frame&255u)*17.0,3.0))-.5;
    col+=gr*.004*(1.0-.6*luma(col));
  }
  var o = oetf(col);
  o += (hash12(pos.xy * 1.37 + 11.0 + f32(F.frame & 63u)) - 0.5) / 255.0;
  return Presented(taa.history,vec4f(o,1.0));
}
