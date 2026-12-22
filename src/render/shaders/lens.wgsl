// Circle of confusion is signed in output pixels. Negative radii are in
// front of the focus plane, positive radii are behind it.
fn signedCircle(depth: f32) -> f32 {
  let z = linZ(depth);
  return clamp((1.0 - F.lensFocus / max(.08, z)) * F.lensStrength * 26.0, -28.0, 28.0);
}

@group(1) @binding(0) var lensSource: texture_2d<f32>;
@group(1) @binding(1) var lensDepth: texture_depth_2d;
@group(1) @binding(2) var lensBloom: texture_2d<f32>;
@group(1) @binding(3) var lensPrefOut: texture_storage_2d<rgba16float, write>;

fn lensPixel(uv: vec2f) -> vec2f {
  return clamp((uv + F.jitter * vec2f(.5, -.5)) * F.renderSize, vec2f(.5), F.renderSize - .5);
}

@compute @workgroup_size(8,8)
fn lensPrefilter(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(lensPrefOut);
  if (any(gid.xy >= size)) { return; }
  let uv = (vec2f(gid.xy) + .5) / vec2f(size);
  let coc = signedCircle(textureLoad(lensDepth, vec2i(lensPixel(uv)), 0));
  let dims = vec2f(textureDimensions(lensSource));

  // A bright input point covers an area before the sparse disc gather.
  // Spread only within the same focus layer, with support proportional
  // to its disc radius, so an isolated lamp cannot stamp forty dots.
  let spread = .55 + abs(coc) * .105;
  let near = coc < 0.0;
  var colour = vec3f(0);
  var mass = 0.0;
  for (var i = 0u; i < 9u; i++) {
    let offset = vec2f(f32(i % 3u), f32(i / 3u)) - 1.0;
    let sampleUV = clamp(uv + offset * spread / F.outSize, vec2f(0), vec2f(1));
    let point = lensPixel(sampleUV);
    let sampleCoc = signedCircle(textureLoad(lensDepth, vec2i(point), 0));
    let lateral = 1.0 - smoothstep(2.0, 6.0 + abs(coc) * .20, abs(sampleCoc - coc));
    let w = select(.20, .55, (i & 1u) == 1u) * lateral;
    let weight = select(select(0.0, w, (sampleCoc < 0.0) == near), 1.0, i == 4u);
    var radiance = validColor(textureSampleLevel(lensSource, smpLinear, point / dims, 0.0).rgb, vec3f(0));
    if (F.bloomEnabled > .5) {
      let bloom = textureSampleLevel(lensBloom, smpLinear, sampleUV, 0.0).rgb;
      radiance += bloom * lookv(7u, F.eraBlend).x * .105 * (1.0 - F.daylight * .85);
    }
    colour += radiance * weight;
    mass += weight;
  }
  textureStore(lensPrefOut, gid.xy, vec4f(colour / max(mass, .001), coc));
}

@group(1) @binding(4) var lensPref: texture_2d<f32>;
@group(1) @binding(5) var lensNearOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(6) var lensFarOut: texture_storage_2d<rgba16float, write>;

fn discReach(coc: f32, distance: f32) -> f32 {
  return smoothstep(distance - 1.9, distance + 1.1, coc);
}

@compute @workgroup_size(8,8)
fn lensGather(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(lensPref);
  if (any(gid.xy >= size)) { return; }
  let point = vec2i(gid.xy);
  let limit = vec2i(size) - 1;
  let centre = textureLoad(lensPref, point, 0);
  let scale = F.outSize / vec2f(size);
  var nearRadius = max(0.0, -centre.a);

  // Foreground discs can extend onto an in-focus or far receiver. Estimate
  // their reach independently from the receiver's own circle of confusion.
  for (var i = 0u; i < 8u; i++) {
    let angle = f32(i) * TAU / 8.0;
    let offset = vec2i(round(vec2f(cos(angle), sin(angle)) * 8.0 / scale));
    nearRadius = max(nearRadius, -textureLoad(lensPref, clamp(point + offset, vec2i(0), limit), 0).a);
  }
  let farRadius = max(centre.a, 1.0);
  let radius = max(nearRadius, farRadius);
  if (radius < 1.7) {
    textureStore(lensNearOut, point, vec4f(0));
    // Zero coverage must carry zero colour when composited over sharp TAA.
    textureStore(lensFarOut, point, vec4f(0));
    return;
  }

  let spin = TAU * hash12(vec2f(point & vec2i(7)));
  var nearColour = vec3f(0);
  var farColour = vec3f(0);
  var nearWeight = 0.0;
  var farWeight = 0.0;
  for (var i = 0u; i < 40u; i++) {
    let angle = f32(i) * 2.39996323 + spin;
    let radial = sqrt((f32(i) + .5) / 40.0);
    let distance = radial * radius;
    let offset = vec2i(round(vec2f(cos(angle), sin(angle)) * distance / scale));
    let t = textureLoad(lensPref, clamp(point + offset, vec2i(0), limit), 0);
    if (t.a < 0.0) {
      let w = discReach(-t.a, distance);
      nearColour += t.rgb * w;
      nearWeight += w;
    } else {
      let w = discReach(t.a, distance) * (1.0 - smoothstep(farRadius, farRadius + 2.0, distance));
      farColour += t.rgb * w;
      farWeight += w;
    }
  }

  let frontCover = smoothstep(.02, .66, nearWeight / 40.0);
  let backCover = smoothstep(.85, 2.7, centre.a) * smoothstep(.5, 6.0, farWeight);
  textureStore(lensNearOut, point, vec4f(nearColour / max(nearWeight, .001) * frontCover, frontCover));
  textureStore(lensFarOut, point, vec4f(farColour / max(farWeight, .001) * backCover, backCover));
}

@group(1) @binding(7) var lensNear: texture_2d<f32>;
@group(1) @binding(8) var lensFar: texture_2d<f32>;
@group(1) @binding(9) var lensFilled: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8,8)
fn lensFill(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(lensNear);
  if (any(gid.xy >= size)) { return; }
  let point = vec2i(gid.xy);
  let limit = vec2i(size) - 1;
  var front = textureLoad(lensNear, point, 0) * 4.0;
  var back = textureLoad(lensFar, point, 0) * 4.0;
  // A small tent fills gaps between disc samples without dragging
  // foreground colour into the background field.
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) { continue; }
      let q = clamp(point + vec2i(i, j), vec2i(0), limit);
      let w = select(2.0, 1.0, i != 0 && j != 0);
      front += textureLoad(lensNear, q, 0) * w;
      back += textureLoad(lensFar, q, 0) * w;
    }
  }
  front *= 1.0 / 16.0;
  back *= 1.0 / 16.0;
  textureStore(lensFilled, point, front + back * (1.0 - front.a));
}
