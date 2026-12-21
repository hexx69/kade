@group(1) @binding(0) var<storage, read> counts: array<u32>;
@group(1) @binding(1) var<storage, read> indices: array<u32>;
@group(1) @binding(2) var result: texture_storage_3d<rgba16float,write>;

@compute @workgroup_size(8,8)
fn integrate(@builtin(global_invocation_id) gid: vec3u) {
  let size = vec3u(F.fogDim.xyz);
  if (any(gid.xy>=size.xy)) { return; }
  let uv=(vec2f(gid.xy)+.5)/F.fogDim.xy;
  let ray=worldFromDepth(uv,F.near)-F.camPos;
  let ratio=F.fogDim.w/F.near;
  var accumulated=vec3f(0);
  var transmission=1.0;
  var low=F.near;
  for (var z=0u;z<size.z;z++) {
    let high=F.near*pow(ratio,f32(z+1u)/F.fogDim.z);
    let d=(low+high)*.5;
    let p=F.camPos+ray*d;
    let m=eraMixAt(p);
    let fog=lookv(4u,m);
    let density=fog.w*F.fogAmount*exp(-max(p.y,0.0)*.105)*(.5+.5*F.rainAmount);
    let t=exp(-density*(high-low));
    let cluster=clusterOf(uv,d);
    var illumination=fog.rgb*.24+lookv(5u,m).rgb*.12;
    for(var i=0u;i<min(counts[cluster],4u);i++) {
      let id=indices[cluster*CL_MAXL+i];
      let l=lights[id];
      let r=l.pos-p;
      let d2=dot(r,r);
      let distance=sqrt(d2);
      if (distance>=l.range) { continue; }
      let dir=r/max(distance,.01);
      let c=dot(dir,normalize(ray));
      let phase=.44/pow(max(.35,1.20-.85*c),1.5);
      let fade=sat(1.0-d2*d2/pow(l.range,4.0));
      var radiance=l.intensity*fade*fade/(d2+.80)*phase*.095;
      if(l.cosOuter>-.99){radiance*=smoothstep(l.cosOuter,mix(l.cosOuter,1.0,.43),dot(-dir,normalize(l.dir)));}
      illumination+=l.color*radiance*lightFlicker(id,l.flicker);
    }
    accumulated+=transmission*(1.0-t)*illumination;
    transmission*=t;
    textureStore(result,vec3u(gid.xy,z),vec4f(accumulated,transmission));
    low=high;
  }
}
