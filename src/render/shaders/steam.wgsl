struct Mist {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) scatter: vec3f,
  @location(2) @interpolate(flat) life: vec2f,
}

@vertex
fn vs_steam(@builtin(vertex_index) vertex:u32,@builtin(instance_index) puff:u32) -> Mist {
  let corners=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1));
  let uv=corners[vertex];
  let seed=hash11(f32(puff)*19.313);
  let age=fract(F.time/(2.6+seed*.9)+f32(puff)*.1733);
  let phase=seed*6.283+age*5.1;
  let drift=F.wind.xy*(age*.13+age*age*.52);
  let curl=vec2f(sin(phase),cos(phase*1.27))*(.037+age*.18);
  let centre=F.steamSource.xyz+vec3f(drift.x+curl.x,.05+age*(1.42+seed*.49),drift.y+curl.y);
  let right=unitOr(cross(F.camFwd,vec3f(0,1,0)),vec3f(1,0,0));
  let up=cross(right,F.camFwd);
  let radius=.075+age*(.24+seed*.20);
  let corner=uv*2.0-1.0;
  let pos=centre+radius*(right*corner.x+up*corner.y*(.69+seed*.18));
  var scatter=mix(lookv(5u,F.eraBlend).rgb*.63,vec3f(.34,.36,.39),F.daylight);
  for(var i=0u;i<F.lightCount;i++) {
    let lamp=lights[i];
    let ray=centre-lamp.pos;
    let d2=dot(ray,ray);
    if(d2>=lamp.range*lamp.range){continue;}
    let beam=select(1.0,smoothstep(lamp.cosOuter,mix(lamp.cosOuter,1.0,.35),dot(unitOr(ray,vec3f(0,1,0)),lamp.dir)),lamp.cosOuter>-.99);
    let falloff=sat(1.0-d2/(lamp.range*lamp.range));
    scatter+=lamp.color*(lamp.intensity*beam*falloff*falloff/(d2+.74))*.15;
  }
  return Mist(F.viewProj*vec4f(pos,1),uv,scatter,vec2f(age,seed));
}

@fragment
fn fs_steam(in:Mist) -> @location(0) vec4f {
  let q=in.uv*2.0-1.0;
  let age=in.life.x;
  let xz=q*(2.4+age*1.8)+vec2f(in.life.y*63.0,age*3.7);
  let density=smoothstep(.20,.83,vnoise(xz)*.68+vnoise(xz*2.09+5.0)*.32);
  let rim=1.0-smoothstep(.11,1.0,length(q)+(.50-density)*.21);
  let life=smoothstep(.015,.13,age)*(1.0-smoothstep(.49,1.0,age));
  let alpha=rim*rim*density*life*F.steamSource.w;
  return vec4f(in.scatter*alpha,alpha);
}
