@group(2) @binding(0) var<storage,read> glazingCounts: array<u32>;
@group(2) @binding(1) var<storage,read> glazingLights: array<u32>;
@group(2) @binding(7) var<storage,read> grid: array<u32>;

// The opaque pass has already drawn the room. Blend only the reflected radiance
// and energy removed by a thin pane so the real furniture shows through it.
@fragment
fn fs_glass(in:VOut,@builtin(front_facing) front:bool) -> @location(0) vec4f {
  let fp=max(length(dpdx(in.wpos)),length(dpdy(in.wpos)));
  let footprint=max(length(dpdx(in.assetUV)),length(dpdy(in.assetUV)));
  if(!lodVisible(in)){discard;}
  let inst=instances[in.inst];
  let id=materialId(inst,in);
  if(!paneMaterial(id) || (!front && draw.closedGlass!=0u)) { discard; }
  let em=eraMixAt(in.wpos);
  let ng=normalize(select(-in.nrm,in.nrm,front));
  var si=makeSIn(in,fp,inst,em);
  si.n=ng;si.ns=snapNormal(inst,ng);
  var rough=.085;
  if(textureReady(id)){
    rough=clamp(samplePackRoughness(id,in,si,footprint,vec2f(0)),.065,.28);
  }
  let n=ng;
  let view=normalize(F.camPos-in.wpos);
  let angle=max(dot(n,view),.012);
  let architectural=id==MATERIAL_GLASS || draw.closedGlass!=0u;
  let daylightReduction=select(0.0,F.daylight,architectural);
  let f0=mix(.041,.028,daylightReduction);
  let grazing=pow(1.0-angle,mix(5.0,6.5,daylightReduction));
  let fresnel=mix(f0,1.0,grazing);
  let reflection=reflect(-view,n);
  let sky=skyColor(reflection,em,false);
  let nearby=voxelReflection(in.wpos,n,reflection);
  var radiance=mix(sky,nearby.rgb/max(nearby.a,.001),nearby.a);
  let cluster=clusterOf(in.pos.xy/F.renderSize,linZ(in.pos.z));
  for(var k=0u;k<min(glazingCounts[cluster],8u);k++) {
    let lamp=lights[glazingLights[cluster*CL_MAXL+k]];
    let delta=lamp.pos-in.wpos;
    let d2=dot(delta,delta);
    let d=sqrt(d2);
    if(d>=lamp.range){continue;}
    let dir=delta/max(d,.01);
    let halfV=normalize(dir+view+vec3f(.00001));
    let spread=D_GGX(sat(dot(n,halfV)),rough*rough)*V_Smith(angle,max(.02,dot(n,dir)),rough*rough);
    let fade=sat(1.0-d2*d2/pow(lamp.range,4.0));
    radiance+=lamp.color*(lamp.intensity*fade*fade/(d2+.45))*min(spread,2.0)*sat(dot(n,dir))*.45;
  }
  let tint=unpack4x8unorm(inst.tint).rgb;
  let loss=mix(.031,.019,daylightReduction)+.021*(1.0-luma(tint));
  let opacity=clamp(fresnel+loss*(1.0-fresnel),0.0,1.0);
  return vec4f(radiance*fresnel*mix(vec3f(1),tint,.18),opacity);
}
