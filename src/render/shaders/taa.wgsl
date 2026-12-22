// Full-resolution history reprojects the jittered internal colour. The HDR
// input's alpha is reactive coverage and the history alpha is reversed depth.
@group(1) @binding(0) var curTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var velTex: texture_2d<f32>;
@group(1) @binding(3) var histTex: texture_2d<f32>;

fn compressRadiance(c:vec3f) -> vec3f {
  let valid=validColor(c,vec3f(0));
  return valid/(1.0+luma(valid));
}

fn expandRadiance(c:vec3f) -> vec3f {
  return validColor(c/max(1.0-luma(c),.015),vec3f(0));
}

struct Temporal {
  history: vec4f,
  display: vec3f,
}

fn resolveTemporal(pos:vec4f) -> Temporal {
  let uv=pos.xy/F.outSize;
  if(F.portrait>.5) {
    let p=vec2i(pos.xy);
    let radiance=validColor(textureLoad(curTex,p,0).rgb,vec3f(0));
    return Temporal(vec4f(radiance,textureLoad(depthTex,p,0)),radiance);
  }
  let rp=uv*F.renderSize+F.jitter*vec2f(.5,-.5)*F.renderSize;
  let limit=vec2i(F.renderSize)-1;
  if(F.probeMode==5u) {
    let texcoord=clamp(uv*F.renderSize,vec2f(.5),F.renderSize-.5)/vec2f(textureDimensions(curTex));
    let depth=textureLoad(depthTex,clamp(vec2i(rp),vec2i(0),limit),0);
    let radiance=validColor(textureSampleLevel(curTex,smpLinear,texcoord,0).rgb,vec3f(0));
    return Temporal(vec4f(radiance,depth),radiance);
  }

  let corner=vec2i(floor(rp-.5));
  let fraction=fract(rp-.5);
  let a=clamp(corner,vec2i(0),limit);
  let b=clamp(corner+vec2i(1,0),vec2i(0),limit);
  let c=clamp(corner+vec2i(0,1),vec2i(0),limit);
  let d=clamp(corner+vec2i(1,1),vec2i(0),limit);
  let ca=textureLoad(curTex,a,0);
  let cb=textureLoad(curTex,b,0);
  let cc=textureLoad(curTex,c,0);
  let cd=textureLoad(curTex,d,0);
  let va=compressRadiance(ca.rgb);
  let vb=compressRadiance(cb.rgb);
  let vc=compressRadiance(cc.rgb);
  let vd=compressRadiance(cd.rgb);
  let bilinear=mix(mix(va,vb,fraction.x),mix(vc,vd,fraction.x),fraction.y);
  let closest=select(select(va,vb,fraction.x>.5),select(vc,vd,fraction.x>.5),fraction.y>.5);
  let separation=length(min(fraction,1.0-fraction));
  let scale=F.renderSize.x/F.outSize.x;
  let low=min(min(va,vb),min(vc,vd));
  let high=max(max(va,vb),max(vc,vd));
  let mean=(va+vb+vc+vd)*.25;

  // Use the leading silhouette's motion rather than borrowing the velocity
  // of the surface revealed behind it.
  let da=textureLoad(depthTex,a,0);
  let db=textureLoad(depthTex,b,0);
  let dc=textureLoad(depthTex,c,0);
  let dd=textureLoad(depthTex,d,0);
  let top=max(da,db);
  let bottom=max(dc,dd);
  let nearest=max(top,bottom);
  let motionPixel=select(select(a,b,db>da),select(c,d,dd>dc),bottom>top);
  let reactive=sat(max(max(ca.a,cb.a),max(cc.a,cd.a)));
  // Prefer the real jittered sample when it lands near this output pixel.
  // Repeated bilinear resampling would blur detail even with long history.
  let nearby=1.0-smoothstep(.10,.63,separation);
  let pointWeight=clamp((1.0-scale)*1.8,0.0,.78)*nearby*(1.0-reactive*.6);
  let current=mix(bilinear,closest,pointWeight);
  let v=textureLoad(velTex,motionPixel,0).xy;
  let motion=select(vec2f(0),v,finite2(v));
  let historyUV=uv-motion;
  let speed=length(motion*F.outSize);
  var resolved=current;
  if(F.historyValid>.5 && finite2(v) && all(historyUV>vec2f(0)) && all(historyUV<vec2f(1))) {
    let past=textureSampleLevel(histTex,smpLinear,historyUV,0.0);
    if(finite4(past)) {
      let z=linZ(nearest);
      let depthDelta=abs(z-linZ(past.a));
      let threshold=.044+z*.036+min(speed,18.0)*.013;
      let agreement=select(1.0,1.0-smoothstep(threshold,threshold*2.8,depthDelta),nearest>0.0||past.a>0.0);
      let pad=mix(.009,.002,reactive)+(high-low)*.09;
      let change=compressRadiance(past.rgb)-current;
      let bound=select(current-low,high-current,change>vec3f(0))+pad;
      let ratio=max(abs(change.x)/bound.x,max(abs(change.y)/bound.y,abs(change.z)/bound.z));
      let clipped=current+change/max(1.0,ratio);
      let weight=clamp(.91-.21*pointWeight-speed*.058-reactive*(.16+min(speed*.10,.39)),0.0,.91);
      resolved=mix(current,clipped,weight*agreement);
    }
  }
  let gain=clamp((1.0-scale)*.40,0.0,.16)*(1.0-reactive)/(1.0+speed*.10);
  // Sharpen before display mapping while keeping the output in the samples'
  // colour range so a thin edge never gains a bright or dark outline.
  let sharp=clamp(resolved+(current-mean)*gain,low-.003,high+.003);
  return Temporal(vec4f(expandRadiance(resolved),nearest),expandRadiance(sharp));
}
