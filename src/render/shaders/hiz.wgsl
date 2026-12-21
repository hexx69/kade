@group(1) @binding(0) var depth: texture_depth_2d;
@group(1) @binding(1) var previous: texture_2d<f32>;
@group(1) @binding(2) var outputMip: texture_storage_2d<r32float,write>;

@compute @workgroup_size(8,8)
fn depthCopy(@builtin(global_invocation_id) gid: vec3u) {
  if (any(gid.xy>=textureDimensions(outputMip))) { return; }
  let coordinate=vec2i(gid.xy);
  let d=select(0.0,textureLoad(depth,coordinate,0),all(gid.xy<vec2u(F.renderSize)));
  textureStore(outputMip,coordinate,vec4f(d));
}

@compute @workgroup_size(8,8)
fn minDepth(@builtin(global_invocation_id) gid: vec3u) {
  if (any(gid.xy>=textureDimensions(outputMip))) { return; }
  let p=vec2i(gid.xy)*2;
  let hi=vec2i(textureDimensions(previous))-1;
  let a=textureLoad(previous,p,0).x;
  let b=textureLoad(previous,min(p+vec2i(1,0),hi),0).x;
  let c=textureLoad(previous,min(p+vec2i(0,1),hi),0).x;
  let d=textureLoad(previous,min(p+vec2i(1,1),hi),0).x;
  textureStore(outputMip,vec2i(gid.xy),vec4f(min(min(a,b),min(c,d))));
}
