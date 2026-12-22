// Temporal anti-aliasing with upscaling: reconstructs output pixels from the jittered, lower resolution frame and the
// reprojected history, with variance clipping so moving things leave no trails.
@group(1) @binding(0) var curTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var velTex: texture_2d<f32>;
@group(1) @binding(3) var histTex: texture_2d<f32>;

fn comp(c:vec3f) -> vec3f {
  let valid=validColor(c,vec3f(0));
  return valid/(1.0+luma(valid));
}
fn uncomp(c: vec3f) -> vec3f { return c / max(1.0 - luma(c), 0.02); }
fn toYC(c: vec3f) -> vec3f {
  return vec3f(c.r * 0.25 + c.g * 0.5 + c.b * 0.25, c.r * 0.5 - c.b * 0.5, -c.r * 0.25 + c.g * 0.5 - c.b * 0.25);
}
fn fromYC(c: vec3f) -> vec3f {
  return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
}

fn resolveUpscaled(pos:vec4f) -> vec4f {
  let uv=pos.xy/F.outSize;
  let px=uv*F.renderSize+F.jitter*vec2f(.5,-.5)*F.renderSize;
  let edge=vec2i(F.renderSize)-1;
  let base=clamp(vec2i(px),vec2i(0),edge);
  let neighboring=vec2i(select(-1,1,fract(px.x)>.5),select(-1,1,fract(px.y)>.5));
  let x=clamp(base+vec2i(neighboring.x,0),vec2i(0),edge);
  let y=clamp(base+vec2i(0,neighboring.y),vec2i(0),edge);
  let room=clamp(px,vec2f(.5),F.renderSize-.5)/vec2f(textureDimensions(curTex));
  let current=comp(max(textureSampleLevel(curTex,smpLinear,room,0).rgb,vec3f(0)));
  if(F.historyValid<.5){ return vec4f(uncomp(current),1); }
  let a=comp(max(textureLoad(curTex,base,0).rgb,vec3f(0)));
  let b=comp(max(textureLoad(curTex,x,0).rgb,vec3f(0)));
  let c=comp(max(textureLoad(curTex,y,0).rgb,vec3f(0)));
  let db=textureLoad(depthTex,base,0);
  let dx=textureLoad(depthTex,x,0);
  let dy=textureLoad(depthTex,y,0);
  let nearest=select(select(base,x,dx>db),y,dy>max(db,dx));
  let rawMotion=textureLoad(velTex,nearest,0).xy;
  let motion=select(vec2f(0),rawMotion,finite2(rawMotion));
  let h=uv-motion;
  if(any(h<vec2f(0)) || any(h>vec2f(1))) { return vec4f(uncomp(current),1); }
  let low=min(current,min(min(a,b),c));
  let high=max(current,max(max(a,b),c));
  let pad=(high-low)*.16+.002;
  let historyTap=textureSampleLevel(histTex,smpLinear,h,0).rgb;
  if(!finite3(historyTap)){return vec4f(uncomp(current),1);}
  let estimate=comp(historyTap);
  let history=clamp(estimate,low-pad,high+pad);
  let fresh=.13+min(length(motion*F.outSize)*.055,.75);
  return vec4f(uncomp(mix(history,current,fresh)),1.0);
}

fn resolveTemporal(pos: vec4f) -> vec4f {
  if(F.portrait>.5) { return textureLoad(curTex,vec2i(pos.xy),0); }
  if(F.probeMode==5u) {
    let uv=pos.xy/F.outSize*F.renderSize/vec2f(textureDimensions(curTex));
    return textureSampleLevel(curTex,smpLinear,uv,0.0);
  }
  if(F.renderSize.x<F.outSize.x*.67){ return resolveUpscaled(pos); }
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
  var samples = 0.0;
  var nearest = 0.0;
  var nearestPix = c0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      if (abs(i)+abs(j) > 1) { continue; }
      let pi = clamp(c0 + vec2i(i, j), vec2i(0), hi);
      let raw = textureLoad(curTex, pi, 0).rgb;
      let col = comp(min(raw, vec3f(2000.0)));
      let sp = vec2f(c0 + vec2i(i, j)) + 0.5 - jPx;
      let d = sp - rp;
      let w = max(0.002,1.03-dot(d,d));
      sum += col * w; wsum += w;
      let yc = toYC(col);
      m1 += yc; m2 += yc * yc;
      samples += 1.0;
      let dep = textureLoad(depthTex, pi, 0);
      if (dep > nearest) { nearest = dep; nearestPix = pi; }
    }
  }
  var cur = sum / max(wsum, 1e-4);
  let rawVelocity=textureLoad(velTex,nearestPix,0).rg;
  let vel=select(vec2f(0),rawVelocity,finite2(rawVelocity));
  let hUV = uv - vel;
  var outc = cur;
  if (F.historyValid > 0.5 && all(hUV > vec2f(0.0)) && all(hUV < vec2f(1.0))) {
    var h = comp(max(textureSampleLevel(histTex,smpLinear,hUV,0.0).rgb,vec3f(0)));
    // variance clipping in a luma/chroma space
    let mu = m1 / samples;
    let sigma = sqrt(max(m2 / samples - mu * mu, vec3f(0.0)));
    let gamma = 1.25;
    let hy = toYC(h);
    let dir = hy - mu;
    let ext = max(gamma * sigma, vec3f(1e-4));
    let q = abs(dir) / ext;
    let t = max(q.x, max(q.y, q.z));
    if (t > 1.0) { h = fromYC(mu + dir / t); }
    let speed = length(vel * F.outSize);
    var a = 0.11 + clamp(speed * 0.05, 0.0, 0.6);
    // when upscaling there are fewer fresh samples per output pixel, so lean on history a little more
    a = mix(a, a * 0.7, 1.0 - clamp(F.renderSize.x / F.outSize.x, 0.0, 1.0));
    outc = mix(h, cur, a);
  }
  return vec4f(validColor(uncomp(outc),validColor(uncomp(cur),vec3f(0))), 1.0);
}
