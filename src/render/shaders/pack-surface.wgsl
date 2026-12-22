fn materialId(i: Instance, v: VOut) -> u32 {
  return select(i.material,v.assetMaterial-1u,v.assetMaterial>0u);
}

fn textureReady(id: u32) -> bool {
  return id < MATERIAL_SLOTS && (packMaterials[id].flags&1u)!=0u;
}

fn horizontalPaint(n: vec3f) -> f32 {
  return smoothstep(.58,.94,n.y);
}

fn packBase(i: SIn, id: u32) -> Surf {
  var s=Surf();
  let fallback=min(i.inst.material,MATERIAL_COUNT-1u);
  let m=materials[fallback];
  s.n=i.n; s.ao=1.0; s.f0=.04; s.alpha=1.0;
  s.albedo=m.b.rgb; s.rough=m.a.x; s.metal=m.a.y;
  let surface=select(fallback,id,id<MATERIAL_COUNT);
  let wet=wetness(surface,i.wp,i.ns,i.fp,i.inst);
  s.puddle=wet.x; s.wet=wet.y;
  if(s.puddle>.012 && i.ns.y>.7) {
    let r=ripples(i.wp.xz,i.wp.y,i.fp);
    s.n=normalize(i.n-vec3f(r.x,0,r.y)*s.puddle);
  }
  return s;
}

fn samplePackRoughness(id: u32, v: VOut, i: SIn, footprint: f32, wet: vec2f) -> f32 {
  let m=packMaterials[id];
  let kind=m.flags>>8u;
  let p=planar(i.ns,i.wp);
  let uv=select(v.assetUV,p.uv/m.metres,m.world>.5);
  let lod=max(0.0,log2(max(1.0,m.side*select(footprint,i.fp/m.metres,m.world>.5)))+outputMipBias(kind,wet.y));
  var rough=0.0;
  if(m.side<1500.0) { rough=textureSampleLevel(smallB,smpRepeat,uv,i32(m.layer),lod).b; }
  else { rough=textureSampleLevel(largeB,smpRepeat,uv,i32(m.layer),lod).b; }
  if(kind==5u) { rough=max(.62,rough); }
  if(kind==2u) { rough=max(.065,rough*.55); }
  if(id==MATERIAL_CONCRETE || id==MATERIAL_BRICK || id==MATERIAL_PAVEMENT) { rough=max(.70,rough); }
  if(id==MATERIAL_ASPHALT) { rough=max(.83,rough); }
  var result=mix(clamp(rough*m.roughness,.045,1.0)*mix(1.0,.60,wet.y),.032,wet.x);
  if(id==MATERIAL_ASPHALT) { result=asphaltRoughness(clamp(rough*m.roughness,.045,1.0),wet); }
  if(kind==6u) { result=max(result,mix(.22,.52,horizontalPaint(i.n))); }
  return result;
}

fn applyPack(s0: Surf, i: SIn, v: VOut, uvFootprint: f32) -> Surf {
  let id=materialId(i.inst,v);
  if (id >= MATERIAL_SLOTS) { return s0; }
  let m = packMaterials[id];
  if (m.side < 1.0) { return s0; }
  let kind = m.flags >> 8u;
  var s = s0;
  if(kind==3u){s.sss=.76;s.clear=0.0;s.skin=1.0;s.fill=.82;}
  if (kind == 6u) { s.clear = .85; }
  if ((m.flags & 1u)==0u) { return s; }
  let pf = planar(i.ns,i.wp);
  let uv = select(v.assetUV,pf.uv/m.metres,m.world>.5);
  let mip = max(0.0, log2(max(1.0,m.side*select(uvFootprint,i.fp/m.metres,m.world>.5))));
  let bound=select(min(5.0,mip),mip,m.world>.5 || kind==1u || kind==4u);
  let lod=max(0.0,bound+outputMipBias(kind,max(s.wet,s.puddle)));
  var a: vec4f;
  var b: vec4f;
  if (m.side < 1500.0) {
    a = textureSampleLevel(smallA,smpRepeat,uv,i32(m.layer),lod);
    b = textureSampleLevel(smallB,smpRepeat,uv,i32(m.layer),lod);
  } else {
    a = textureSampleLevel(largeA,smpRepeat,uv,i32(m.layer),lod);
    b = textureSampleLevel(largeB,smpRepeat,uv,i32(m.layer),lod);
  }
  let tint = unpack4x8unorm(i.inst.tint).rgb;
  let tintMask=select(v.assetAux.z,1.0,m.world>.5)*max(m.tintable,v.kit.w);
  var rainCloth=0.0;
  if(F.weather.x>.003 && (kind==3u || kind==5u)) {
    rainCloth=precipitationExposure(i.wp,i.ns)*F.weather.x*.21;
  }
  let clothWet=select(sat(v.kit.y+rainCloth),0.0,kind==4u);
  var wet=select(mix(1.0,.63,max(s.wet,clothWet))*mix(1.0,.48,s.puddle),1.0,kind==4u);
  if(id==MATERIAL_ASPHALT) {
    wet=mix(1.0,.72,asphaltFilm(s.wet))*mix(1.0,.58,standingWater(s.puddle));
    s.f0=mix(.04,.02,asphaltFilm(s.wet));
  }
  // Dielectric scans keep their measured base color. Mild anti-aliasing of
  // texture contrast with distance leaves the scan's macro tone intact.
  let porous = id==MATERIAL_CONCRETE || id==MATERIAL_BRICK || id==MATERIAL_ASPHALT || id==MATERIAL_PAVEMENT;
  let detailFade = smoothstep(.008,.063,i.fp)*select(0.0,.21,porous);
  let albedo = mix(a.rgb,s.albedo/max(wet,.14),detailFade);
  let scanned = albedo*mix(vec3f(1),tint,tintMask)*wet;
  let facade = id==MATERIAL_FACADE_OLD || id==MATERIAL_FACADE_FUTURE;
  s.albedo=mix(scanned,s.albedo,select(0.0,max(s.clear,.2),facade));
  if(m.world>.5) {
    let wear=vnoise(i.wp.xz*.58+vec2f(4.7,9.2));
    let stain=smoothstep(.61,.86,wear)*.20;
    let runoff=smoothstep(.60,.84,vnoise(vec2f(dot(i.wp,pf.T)*5.0,i.wp.y*.26)))*.14*(1.0-abs(i.ns.y));
    s.albedo*=vec3f(1.0-stain-runoff,1.0-stain*1.08-runoff,1.0-stain*1.18-runoff);
  }
  s.ao = mix(max(a.a,.5),v.assetAux.x,select(1.0,0.0,v.assetMaterial==0u));
  var rough=clamp(b.b*m.roughness,.04,1.0);
  if (porous) { rough=max(rough,select(.70,.83,id==MATERIAL_ASPHALT)); }
  let normalVariance=clamp(dot(b.rg-.5,b.rg-.5)*.62,0.0,.12);
  rough=sqrt(min(rough*rough+normalVariance,1.0));
  s.rough=mix(rough*mix(1.0,select(.49,.67,porous),s.wet),.025,s.puddle);
  if(id==MATERIAL_ASPHALT) { s.rough=asphaltRoughness(rough,vec2f(s.puddle,s.wet)); }
  if(kind==3u || kind==5u){
    // A garment's dirt preference is shared by the look. Only painted wear
    // weights may apply it to skin, where the cloth noise reads as square blemishes.
    var wearMask=v.assetAux.y;
    if(kind==5u){wearMask=max(wearMask,smoothstep(.53,.84,vnoise(uv*92.0)));}
    let dirtMask=v.kit.x*wearMask;
    s.albedo=mix(s.albedo,s.albedo*vec3f(.61,.52,.40),dirtMask);
    if(v.kit.z>0.0) {
      var bloodCoverage=v.assetAux.y;
      if(kind==5u){bloodCoverage=smoothstep(.38,.67,vnoise(uv*39.0+13.7));}
      s.albedo=mix(s.albedo,vec3f(.18,.022,.013),v.kit.z*bloodCoverage);
    }
    s.rough=mix(s.rough,max(.21,s.rough*.64),clothWet);
  }
  s.metal=select(b.a,0.0,porous || kind==3u || kind==4u || kind==5u);
  if(kind==6u) {
    let top=horizontalPaint(i.n);
    let dust=top*(.42+.58*vnoise(uv*47.0))*(1.0-.82*sat(s.wet));
    s.albedo=mix(s.albedo,s.albedo*.88+vec3f(.032,.026,.021),dust*.32);
    s.rough=max(s.rough,mix(.22,.52,top)+dust*.045);
    s.clear=mix(.85,.49,dust);
    s.metal*=mix(1.0,.55,top);
  }
  s.emis += a.rgb * m.emission;
  if (kind == 1u || kind == 4u || v.decal!=0u) { s.alpha = a.a; }
  if (kind == 2u) {
    let rd=vec3f(dot(-i.V,pf.T),-i.V.y,max(.035,dot(i.V,i.ns)));
    let room=roomView((fract(uv)-.5)*vec2f(2.7,2.2),rd,i.bid*89.0);
    s.rough=max(.065,s.rough*.55);
    s.f0=.064; s.clear=.3;
    s.albedo=mix(s.albedo,room,.19);
    s.emis+=room*mix(.11,.033,F.daylight);
  }
  if(kind==4u) {
    let axis=normalize(cross(i.n,v.assetTangent.xyz)+vec3f(.00001));
    s.fiberAxis=axis;
    s.fiber=.9;
    s.edge=(1.0-smoothstep(.44,.92,a.a))*(1.0-v.skinZone.w);
    s.fill=.65;
    s.sss=0.0;
    s.clear=0.0;
    s.f0=.018;
    s.rough=max(.54,s.rough);
    let roots=mix(.65,1.0,smoothstep(0.0,.8,v.assetAux.w));
    let strandTexture=1.0+(vnoise(uv*vec2f(1140.0,55.0))-.5)*.22*
      (1.0-smoothstep(.001,.008,uvFootprint));
    s.albedo*=mix(1.0,roots,v.assetAux.w)*strandTexture;
  }
  if (kind == 5u) {
    s.albedo+=s.albedo*pow(1.0-sat(dot(i.V,s.n)),3.0)*.08;
    s.fill=.69;
    s.rough=max(.65,s.rough);
    s.f0=.031;
    s.skin=v.skinZone.y;
    s.sss=max(s.sss,s.skin*.58);
    s.rough=mix(s.rough,.62,s.skin);
  }
  let t = select(v.assetTangent.xyz,pf.T,m.world>.5);
  let bt = select(cross(i.n,t)*v.assetTangent.w,pf.B,m.world>.5);
  let roadFlatten=select(1.0,mix(1.0,.53,s.wet),id==MATERIAL_ASPHALT);
  let mapWeight=select(select(.72,.32,porous),.43,kind==4u||kind==3u)*mix(1.0,.16,s.puddle)*roadFlatten;
  let mapped=(b.rg*2.0-1.0)*mapWeight;
  if (porous) { s.n=normalize(mix(i.n,s.n,.12+s.puddle*.65)); }
  if (kind==3u) {
    let heat=sat((a.r-a.g)*1.4);
    s.albedo=mix(s.albedo,vec3f(luma(s.albedo)),.065)*vec3f(1.0,.995,1.027);
    s.f0=mix(.028,.039,1.0-heat*.73);
    s.rough=max(.46,s.rough);
    // The head texture already paints hair beneath the cards. Give those
    // regions the same response as hair so exposed scalp isn't a shiny ribbon.
    let pigment=1.0-smoothstep(.039,.114,luma(a.rgb));
    let scalp=sat(v.skinZone.x)*pigment*(1.0-v.skinZone.w);
    let centre=i.inst.pos+qrot(i.inst.rot,vec3f(0,.044,.009));
    let outward=unitOr(i.wp-centre,s.n);
    let up=qrot(i.inst.rot,vec3f(0,1,0));
    s.fiberAxis=unitOr(up-outward*dot(up,outward),v.assetTangent.xyz);
    s.fiber=scalp*.79;
    s.f0=mix(s.f0,.017,scalp);
    s.sss*=mix(.51+heat*.28+v.skinZone.z*.19,.025,scalp);
    s.rough=mix(s.rough,.81,scalp);
    s.fill=mix(s.fill,.65,scalp);
    let lightChannel=min(a.r,min(a.g,a.b));
    let spread=max(a.r,max(a.g,a.b))-lightChannel;
    let sclera=v.skinZone.w*smoothstep(.16,.50,lightChannel)*(1.0-smoothstep(.09,.24,spread));
    s.albedo*=mix(1.0,.70,sclera);
    s.ao*=mix(1.0,.64,sclera);
    s.fill*=mix(1.0,.42,sclera);
    s.sss*=mix(1.0,.21,sclera);
    s.rough=mix(s.rough,.27,sclera);
  }
  // Atlas detail already contains the fabric weave and skin normals. Its mip
  // footprint sets the cutoff, so a second procedural pattern would alias.
  s.n=normalize(s.n+t*mapped.x+bt*mapped.y);
  if (kind==4u && v.skinZone.x>1.0) {
    // Hair slots are anchored at the head. Blend away the large normal
    // discontinuities across the flat cards, leaving lashes on their own normals.
    let scalpCentre=i.inst.pos+qrot(i.inst.rot,vec3f(0,.044,.009));
    let outward=unitOr(i.wp-scalpCentre,s.n);
    let up=qrot(i.inst.rot,vec3f(0,1,0));
    let comb=unitOr(up-outward*dot(up,outward),s.fiberAxis);
    let aligned=select(-s.fiberAxis,s.fiberAxis,dot(s.fiberAxis,comb)>=0.0);
    s.fiberAxis=unitOr(mix(aligned,comb,.55*(1.0-v.skinZone.w)),aligned);
    s.n=unitOr(mix(s.n,outward,.78*(1.0-v.skinZone.w)),s.n);
  }
  return s;
}
