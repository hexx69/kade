// Main HDR pass: uber PBR with clustered lights, cascaded shadows, AO, SSR and a procedural environment.
@group(2) @binding(0) var<storage, read> clusterCount: array<u32>;
@group(2) @binding(1) var<storage, read> clusterIdx: array<u32>;
@group(2) @binding(2) var shadowMap: texture_depth_2d_array;
@group(2) @binding(3) var aoTex: texture_2d<f32>;
@group(2) @binding(4) var ssrTex: texture_2d<f32>;

@group(2) @binding(5) var bounceTex: texture_2d<f32>;
@group(2) @binding(6) var fogVolume: texture_3d<f32>;

fn cascadeVis(ci: u32, wp: vec3f, n: vec3f, NoL: f32) -> vec2f {
  let info = F.cascadeInfo[ci];
  let texels = info.xw;
  let off = n * min(texels.x,texels.y) * (.4+.95*(1.0-NoL));
  let c = F.cascadeVP[ci] * vec4f(wp + off, 1.0);
  let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  let edge = max(abs(c.x),abs(c.y));
  if (edge>=.99 || c.z<0.0 || c.z>1.0) { return vec2f(1,0); }
  let coverage = 1.0-smoothstep(.9,.99,edge);
  let depthReference = c.z + .00008;
  if(F.probeMode==4u) { return vec2f(textureSampleCompareLevel(shadowMap,smpCmp,uv,ci,depthReference),coverage); }
  let sc = clamp(vec2i(uv*vec2f(textureDimensions(shadowMap))),vec2i(0),vec2i(textureDimensions(shadowMap))-1);
  let occluder = textureLoad(shadowMap,sc,ci,0);
  let separation = max(0.0,occluder-depthReference)*info.y*5.0;
  // The Sun's angular radius is about 0.27 degrees.
  let footprint=select(.60,.94,ci==0u);
  let penumbra=clamp(vec2f(footprint)+separation*.00465/max(texels,vec2f(.001)),vec2f(footprint),vec2f(2.35));
  let size = f32(textureDimensions(shadowMap).x);
  var vis = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let a = f32(k) * 2.39996 + .37;
    let r = sqrt((f32(k) + 0.5) / 4.0) * penumbra / size;
    vis += textureSampleCompareLevel(shadowMap, smpCmp, uv + vec2f(cos(a), sin(a)) * r, ci, depthReference);
  }
  return vec2f(vis*.25,coverage);
}
fn shadowAt(wp: vec3f, n: vec3f, viewZ: f32, NoL: f32) -> f32 {
  let cc = F.cascadeCount;
  var shadowed = 0.0;
  var remaining = 1.0;
  for (var ci = 0u; ci < cc; ci++) {
    let split = F.cascadeInfo[ci].z;
    if (viewZ>=split) { continue; }
    let tap = cascadeVis(ci,wp,n,NoL);
    let weight = tap.y*(1.0-smoothstep(split*.86,split,viewZ));
    shadowed += (1.0-tap.x)*weight*remaining;
    remaining *= 1.0-weight;
    if (remaining<.001) { break; }
  }
  return 1.0-shadowed;
}

fn sampleHalf(frag: vec2f, viewZ: f32, tex: texture_2d<f32>) -> vec4f {
  let h=frag/F.effectStep-.5;
  let base = vec2i(floor(h));
  let fr = fract(h);
  let hi = vec2i(F.halfSize) - 1;
  var sum = vec4f(0.0);
  var ws = 0.0;
  for (var j = 0; j < 2; j++) {
    for (var i = 0; i < 2; i++) {
      let p = clamp(base + vec2i(i, j), vec2i(0), hi);
      let tap=textureLoad(tex,p,0);
      let z=textureLoad(aoTex,p,0).g;
      if(!finite4(tap) || !finite1(z) || z<=0.0){continue;}
      let t=clamp(tap,vec4f(0),vec4f(6e4,6e4,6e4,1));
      let bw = select(1.0 - fr.x, fr.x, i == 1) * select(1.0 - fr.y, fr.y, j == 1);
      let w = bw / (1.0 + 60.0 * abs(z - viewZ) / max(viewZ, 0.3)) + 1e-4;
      sum += t * w; ws += w;
    }
  }
  return sum/max(ws,1e-4);
}

fn diffuseScreen(frag:vec2f,viewZ:f32) -> vec4f {
  let h=frag/F.effectStep-.5;
  let base=vec2i(floor(h));
  let sub=fract(h);
  let hi=vec2i(F.halfSize)-1;
  var bounced=vec3f(0);
  var bounceWeights=0.0;
  var ao=0.0;
  var aoWeights=0.0;
  for (var i=0u;i<4u;i++) {
    let off=vec2i(i32(i&1u),i32(i>>1u));
    let p=clamp(base+off,vec2i(0),hi);
    let a=textureLoad(aoTex,p,0);
    if(!finite2(a.rg) || a.g<=0.0){continue;}
    let b=textureLoad(bounceTex,p,0).rgb;
    let w=mix(1.0-sub,sub,vec2f(off));
    let separation=abs(a.g-viewZ);
    let weight=w.x*w.y/(1.0+60.0*separation/max(viewZ,.3));
    if(finite3(b)) {
      bounced+=clamp(b,vec3f(0),vec3f(6e4))*weight;
      bounceWeights+=weight;
    }
    // The screen kernel is bounded and cannot produce valid AO this low.
    // An unwritten or invalid tap must not darken the surrounding pixels.
    if(a.r>.001) {
      let delta=separation/(.023+viewZ*.009);
      let aoWeight=w.x*w.y/(1.0+delta*delta*4.0);
      ao+=sat(a.r)*aoWeight;
      aoWeights+=aoWeight;
    }
  }
  return vec4f(bounced/max(bounceWeights,1e-4),(ao+.008)/(aoWeights+.008));
}

fn lightContrib(N: vec3f, V: vec3f, L: vec3f, NoV: f32, diffC: vec3f, f0: vec3f, rough: f32, surface: Surf, rad: vec3f, specWeight: f32) -> vec3f {
  let H = normalize(V+L+vec3f(.00001));
  let clear=surface.clear;
  let sss=surface.sss;
  let ndl = dot(N, L);
  let NoL = sat(ndl);
  let wrapped=vec3f(
    sat((ndl+.20)/1.20),sat((ndl+.155)/1.155),sat((ndl+.119)/1.119)
  );
  var wrap=mix(vec3f(NoL),wrapped,clamp(sss,0.0,1.0));
  if(surface.fiber>.61) {
    let along=dot(surface.fiberAxis,L);
    let across=sqrt(sat(1.0-along*along));
    wrap=vec3f(across*(.45+.16*ndl));
  }
  if (wrap.r <= 0.0 && sss <= .001 && surface.fiber < .1) { return vec3f(0.0); }
  let NoH = sat(dot(N, H));
  let VoH = sat(dot(V, H));
  let a = max(rough * rough, 0.006);
  let D = D_GGX(NoH, a);
  let Vis = V_Smith(NoV, max(NoL, 0.02), a);
  let Fr = F_Schlick(f0, VoH);
  var spec=D*Vis*Fr*NoL*mix(1.0,.045,smoothstep(.18,.75,surface.fiber));
  if (clear > 0.0) {
    let ac = 0.045 * 0.045 * 4.0;
    let Fc = 0.04 + 0.96 * pow(1.0 - VoH, 5.0);
    spec += vec3f(D_GGX(NoH, ac) * V_Smith(NoV, max(NoL, 0.02), ac) * Fc * NoL * clear);
  }
  let backscatter = select(vec3f(0),vec3f(1,.44,.31)*pow(sat(-ndl+.16),2.7)*sss*.042,sss>0.0);
  let diff=diffC/PI*(vec3f(1.0)-Fr)*(wrap+backscatter);
  var fiberSpec=vec3f(0);
  if(surface.fiber>.1) {
    let T=surface.fiberAxis;
    let tangency=dot(H,T);
    let lobeA=pow(sqrt(sat(1.0-pow(tangency-.12,2.0))),58.0);
    let lobeB=pow(sqrt(sat(1.0-pow(tangency+.19,2.0))),23.0);
    let forward=pow(sat(dot(-L,V)),3.1)*sat(-ndl)*(.08+.20*surface.edge);
    let rootTint=sqrt(max(diffC,vec3f(.001)));
    fiberSpec=(vec3f(.011)*lobeA+rootTint*lobeB*.040)*NoL*surface.fiber+
      rootTint*rootTint*forward*surface.fiber;
  }
  return (diff+spec*specWeight+fiberSpec)*rad;
}

@fragment
fn fs_main(in: VOut,@builtin(front_facing) front: bool) -> @location(0) vec4f {
  let dpx = dpdx(in.wpos);
  let dpy = dpdy(in.wpos);
  let fp = max(length(dpx), length(dpy));
  let inst = instances[in.inst];
  let em = eraMixAt(in.wpos);
  var si=makeSIn(in,fp,inst,em);
  if(!front) { si.n=-si.n; si.ns=-si.ns; }
  let uvFootprint=max(length(dpdx(in.assetUV)),length(dpdy(in.assetUV)));
  if(!lodVisible(in)){discard;}
  let id=materialId(inst,in);
  let materialKind=packMaterials[min(id,MATERIAL_SLOTS-1u)].flags>>8u;
  if(F.transmission>.5 && paneMaterial(id)){discard;}
  if(F.probeMode==1u) {
    if(cutout(id,in.assetUV,uvFootprint,true)<.5) { discard; }
    return vec4f(.20,.15,.12,1.0);
  }
  var base: Surf;
  if (textureReady(id) && id!=MATERIAL_FACADE_OLD && id!=MATERIAL_FACADE_FUTURE) { base=packBase(si,id); }
  else { base=evalSurface(si); }
  let S=applyPack(base,si,in,uvFootprint);
  if(S.fiber>.8) {
    if(!hairCoverage(S.alpha,in.pos.xy,uvFootprint,in.skinZone.w)) { discard; }
  } else if(S.alpha<select(.50,.008,in.decal!=0u)){discard;}

  let N=unitOr(S.n,unitOr(si.n,vec3f(0,1,0)));
  let V = normalize(F.camPos - in.wpos);
  let NoV = max(dot(N, V), 1e-3);
  let rough = clamp(S.rough, 0.03, 1.0);
  let f0 = mix(vec3f(S.f0), S.albedo, S.metal);
  let diffC = S.albedo * (1.0 - S.metal);
  let frag = in.pos.xy;
  let uv = frag / F.renderSize;
  let viewZ = linZ(in.pos.z);
  let halfPixel=clamp(vec2i(frag/F.effectStep),vec2i(0),vec2i(F.halfSize)-1);
  let contact=textureLoad(aoTex,halfPixel,0);
  let contactValid=F.screenEnabled>.5 && finite4(contact) && contact.y>0.0 &&
    abs(contact.y-viewZ)<.08+.025*viewZ;
  // key light (moon / dominant light) with cascaded shadows
  let sd = lookv(0u, em);
  let Lk = normalize(sd.xyz);
  let keyRad = lookv(1u, em).rgb * sd.w;
  var col = vec3f(0.0);
  var faceMeter=0.0;
  let NoLk = sat(dot(si.n, Lk));
  // Dry aggregate breaks up the coherent surface highlight. Water fills
  // the cavities and restores the continuous specular surface.
  let drySpec = select(select(1.0,.18,id==MATERIAL_PAVEMENT || id==MATERIAL_CONCRETE),.13,id==MATERIAL_ASPHALT);
  var specWeight = mix(drySpec,1.0,max(smoothstep(.25,.88,S.wet),S.puddle));
  if(id==MATERIAL_ASPHALT) {
    // The film and uncovered binder share one lobe. A patchy damp film does
    // not reflect as much direct light as a continuous surface of water.
    let film=asphaltFilm(S.wet);
    specWeight=mix(mix(drySpec,mix(.62,.045,F.daylight),film),mix(.92,.30,F.daylight),standingWater(S.puddle));
  }
  if (NoLk > 0.0 || S.sss > 0.0 || S.fiber > .1) {
    let shadow=shadowAt(in.wpos,si.n,viewZ,NoLk);
    // Light transmitted between strands gives the thin cards a softer
    // terminator than the opaque geometry represented in the shadow map.
    let strandTransmission=select(0.0,(.24+.32*S.edge)*(1.0-in.skinZone.w),S.fiber>.8);
    let sh=mix(shadow,1.0,strandTransmission)*select(1.0,mix(.33,1.0,contact.b),contactValid);
    if(sh>.0001) {
      let cloud=select(cloudSun(in.wpos,Lk),1.0,F.portrait>.5);
      var directSurface=S;
      directSurface.sss*=1.0-S.skin*F.daylight*.63;
      col+=lightContrib(N,V,Lk,NoV,diffC,f0,rough,directSurface,keyRad*sh*cloud,specWeight);
      if(materialKind==3u && S.fiber<.28 && in.inst>=DYN_BASE &&
        F.portrait<.5 && F.daylight>.88 && viewZ<2.75) {
        faceMeter=smoothstep(.22,.58,dot(N,Lk))*smoothstep(.27,.74,sh)*
          (1.0-smoothstep(2.05,2.75,viewZ));
      }
    }
  }

  // clustered lights
  let lampStrength=select((1.0-F.daylight)*(1.0-F.daylight),1.0,F.portrait>.5);
  var roomLight=0.0;
  if(F.daylight>.5 && F.portrait<.5 && F.transmission>.5 && F.lightCount>0u) {
    let underRoof=1.0-precipitationExposure(in.wpos,vec3f(0,1,0));
    roomLight=smoothstep(.45,.9,underRoof)*F.daylight*.44;
  }
  if((lampStrength>0.0 || roomLight>0.0) && F.lightCount>0u && F.probeMode!=3u) {
    let ci=clusterOf(uv,viewZ);
    let cnt=clusterCount[ci];
    var localId=0u;
    if(contactValid && cnt>0u) {
      let contactId=textureLoad(bounceTex,halfPixel,0).a;
      if(finite1(contactId)){localId=u32(clamp(contactId,0.0,f32(F.lightCount)));}
    }
    for (var k = 0u; k < cnt; k++) {
      let li = clusterIdx[ci * CL_MAXL + k];
      let l = lights[li];
      let toL = l.pos - in.wpos;
      let d2 = dot(toL, toL);
      let d = sqrt(d2);
      if (d >= l.range) { continue; }
      let Lv = toL / max(d, 1e-4);
      let x = d / l.range;
      let win = sat(1.0 - x * x * x * x);
      var att = win * win / (d2 + 0.3);
      if (l.cosOuter > -0.99) {
        let cd = dot(-Lv, normalize(l.dir));
        let sp = smoothstep(l.cosOuter, mix(l.cosOuter, 1.0, 0.35), cd);
        att *= sp * sp;
      }
      var power=lampStrength;
      if(roomLight>0.0) {
        let shelteredLamp=1.0-precipitationExposure(l.pos,vec3f(0,1,0));
        power+=roomLight*smoothstep(.45,.9,shelteredLamp);
      }
      let rad=l.color*(l.intensity*lightFlicker(li,l.flicker)*att*power);
      let shadow = select(1.0,mix(.15,1.0,contact.a),li+1u==localId);
      col += lightContrib(N,V,Lv,NoV,diffC,f0,max(rough,.08),S,rad*shadow,specWeight);
    }
  }

  // ambient + screen-space AO
  let direct = col;
  var screenDiffuse=vec4f(0,0,0,1);
  if(F.screenEnabled>.5) {screenDiffuse=diffuseScreen(frag,viewZ);}
  let ao=screenDiffuse.a;
  let ambTop = lookv(5u, em).rgb;
  let ambBot = lookv(4u, em).rgb * 0.35 + ambTop * 0.15;
  let hemisphere=mix(ambBot,ambTop,N.y*.5+.5)*mix(1.0,.66,F.daylight);
  let amb=select(hemisphere,vec3f(.18),F.portrait>.5);
  let aoT=ao*S.ao;
  let personFill=mix(aoT,max(aoT,.78),S.fill);
  let ambientTint=mix(amb,vec3f(luma(amb)),smoothstep(.25,.79,S.fiber)*.78);
  let stableAmbient=ambientTint*mix(1.0,1.36,S.fill);
  col+=diffC*stableAmbient*personFill;
  if(S.fiber>.61) {
    let grazing=pow(1.0-NoV,2.0)*.19+.16;
    let strandFill=mix(stableAmbient,vec3f(luma(stableAmbient)),.65);
    col+=strandFill*sqrt(max(diffC,vec3f(.0002)))*grazing*personFill*.28;
  }

  // reflections: screen-space where it hit, procedural sky elsewhere
  let R = reflect(-V, N);
  var rr = R;
  let skySpec=skyColor(vec3f(rr.x,max(rr.y,-.05),rr.z),em,false);
  let roadSky=select(0.0,sat(S.wet)*smoothstep(.35,.85,si.n.y),id==MATERIAL_ASPHALT)*(1.0-F.daylight);
  let wetEnv=mix(skySpec,max(skySpec,ambTop*.59),roadSky);
  let envS=mix(wetEnv,vec3f(luma(wetEnv)),S.fiber*.62);
  var ssr = vec4f(0.0);
  if (F.screenEnabled>.5 && F.ssrSteps > 0u && F.frame > 1u && rough < 0.75) {
    // ripples on puddles distort the lookup a little
    ssr = sampleHalf(frag + (N.xz - si.n.xz) * 600.0 * S.puddle, viewZ, ssrTex);
  }
  if(materialKind==6u) { ssr*=mix(1.0,.53,smoothstep(.31,.55,rough)); }
  let roadWater=select(1.0,standingWater(S.puddle),id==MATERIAL_ASPHALT);
  if(id==MATERIAL_ASPHALT) {
    ssr*=mix(1.0,mix(.31,1.0,roadWater),F.daylight*asphaltFilm(S.wet));
  }
  let specOcc = sat(pow(NoV + aoT, exp2(-16.0 * rough - 1.0)) - 1.0 + aoT);
  let roadReflection=mix(1.0,mix(.47,1.0,roadWater),F.daylight*select(0.0,asphaltFilm(S.wet),id==MATERIAL_ASPHALT));
  let environmentWeight=mix(1.0,mix(.038,.13,aoT*aoT),smoothstep(.31,.79,S.fiber))*roadReflection;
  let skyAtHorizon=mix(.35,.76,roadSky);
  let spec=(ssr.rgb+envS*(1.0-ssr.a)*mix(skyAtHorizon,1.0,sat(R.y*4.0)))*envBRDF(f0,rough,NoV)*specOcc*environmentWeight;
  col += spec;
  if (S.clear > 0.0) {
    let coat=mix(envBRDF(vec3f(.04),.06,NoV),vec3f(.04+.96*pow(1.0-NoV,5.0)),f32(materialKind==6u));
    col += (ssr.rgb + envS * (1.0 - ssr.a)) * coat * S.clear * 0.6 * specOcc * (1.0 - S.metal);
  }
  col += S.emis;
  let indirect = screenDiffuse.rgb;
  let bounce = indirect * diffC * F.bounceAmount;
  col += bounce;
  switch F.debugView {
    case 1u: { return vec4f(S.albedo, 1.0); }
    case 2u: { return vec4f(N * .5 + .5, 1.0); }
    case 3u: { return vec4f(vec3f(rough), 1.0); }
    case 4u: { return vec4f(direct, 1.0); }
    case 5u: { return vec4f(bounce, 1.0); }
    case 6u: { return vec4f(vec3f(ao), 1.0); }
    case 7u: { return vec4f(spec, 1.0); }
    default: {}
  }
  let fog = lookv(4u,em);
  let density = mix(fog.w,.0024,F.daylight) * F.fogAmount * exp(-max(0.0,in.wpos.y)*lookv(7u,em).z);
  let hazeDepth=mix(viewZ,max(0.0,viewZ-150.0),F.daylight);
  if (F.froxelFog>.5) {
    let slice=sat(log(max(viewZ,F.near)/F.near)/log(F.fogDim.w/F.near));
    let volume=textureSampleLevel(fogVolume,smpLinear,vec3f(uv,max(0.0,slice-.5/F.fogDim.z)),0.0);
    col=col*volume.a+volume.rgb;
  } else {
    var haze=fog.rgb*.4;
    if(F.daylight>.004 && hazeDepth>0.0) { haze=mix(haze,atmosphere(normalize(si.wp-F.camPos),Lk,false),F.daylight); }
    col=mix(col,haze,1.0-exp(-density*hazeDepth));
  }
  var reactive=select(0.0,.47,materialKind==1u || id==MATERIAL_FOLIAGE);
  if(S.fiber>.8){reactive=max(reactive,.43+.32*S.edge);}
  reactive=max(reactive,max(S.puddle*.32,f32(in.lodFade!=0u||in.coverage!=1.0)*.68));
  // Negative alpha marks a close, sunlit face for exposure. Positive
  // values still mean reactive coverage to the temporal pass.
  let toneTag=select(reactive,-faceMeter,faceMeter>0.0);
  return vec4f(validColor(col,S.albedo*.12),select(toneTag,sat(S.alpha),in.decal!=0u));
}

// ---- sky ------------------------------------------------------------------------------------------------------------------
struct SkyOut { @builtin(position) pos: vec4f }
@vertex
fn vs_sky(@builtin(vertex_index) vi: u32) -> SkyOut {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  var o: SkyOut;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  return o;
}
@fragment
fn fs_sky(in: SkyOut) -> @location(0) vec4f {
  let uv = in.pos.xy / F.renderSize;
  let P = worldFromDepth(uv, 0.02);
  let dir = normalize(P - F.camPos);
  let m = eraMixAt(F.camPos + vec3f(dir.x, 0.0, dir.z) * 300.0);
  return vec4f(skyColor(dir,m,true),0.0);
}
