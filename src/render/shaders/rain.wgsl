@group(1) @binding(0) var<storage, read> shelter: array<f32>;
struct Drop { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) brightness: f32 }
fn triangleVertex(vi: u32) -> vec2f {
  return vec2f(f32((vi==1u || vi==2u || vi==4u)),f32((vi>=2u && vi<=4u)));
}
@vertex
fn vs_rain(@builtin(vertex_index) vi: u32, @builtin(instance_index) id: u32) -> Drop {
  let uv=triangleVertex(vi);
  let hash=hash32(vec2f(f32(id),13.72));
  let centre = floor(F.camPos/5.0)*5.0;
  let fall = fract(hash.y-F.time*(.43+.38*hash.z));
  let relative = (hash.xz-.5)*vec2f(39,39) + fall*F.wind.xy*1.62;
  var p = centre+vec3f(relative.x,(fall-.37)*19.0,relative.y);
  var stream=vec3f(-F.wind.x*.085,-.26-.29*hash.x,-F.wind.y*.085);
  var optical=0.0;
  var width=2.1;
  if(id>=DRIP_FIRST) {
    let outlet=dripOutlets[id-DRIP_FIRST];
    let period=mix(2.5,1.15,sat(F.weather.z))*mix(.8,1.4,hash.z);
    let age=fract(F.time/period+hash.x)*period;
    p=outlet+vec3f(F.wind.x*.045*age,-4.9*age*age,F.wind.y*.045*age);
    stream=vec3f(0,-.019-age*.12,0);
    let glow=smoothstep(0.03,.12,age)*smoothstep(0.06,.20,p.y);
    optical=glow*smoothstep(.035,.18,F.weather.z)*.39;
    width=1.55;
  } else {
    optical=(.35+.65*hash.y)*precipitationExposure(p,vec3f(0,1,0))*F.rainAmount*.25;
  }
  let tail = p + stream;
  let a=F.viewProj*vec4f(p,1);
  let b=F.viewProj*vec4f(tail,1);
  let tangent=(b.xy/max(.1,b.w)-a.xy/max(.1,a.w))*F.renderSize;
  let normal=normalize(vec2f(-tangent.y,tangent.x)+vec2f(.001,0));
  var clip=mix(a,b,uv.y);
  clip.x += normal.x*(uv.x-.5)*clip.w*width/F.renderSize.x;
  clip.y += normal.y*(uv.x-.5)*clip.w*width/F.renderSize.y;
  var out:Drop;
  out.pos=clip;
  out.uv=uv;
  out.brightness=smoothstep(1.2,4.0,a.w)*(1.0-smoothstep(19.0,30.0,a.w))*optical;
  return out;
}
@fragment
fn fs_rain(in:Drop) -> @location(0) vec4f {
  let opacity=(1.0-abs(in.uv.x*2.0-1.0))*sin(in.uv.y*PI)*in.brightness;
  return vec4f(mix(vec3f(.23,.29,.37),vec3f(.55,.63,.74),F.daylight)*opacity,opacity);
}
