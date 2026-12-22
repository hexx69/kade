// GPU culling: frustum, distance, small size, era mask and (previous frame) hierarchical-Z occlusion for the camera;
// frustum and caster flag for each shadow cascade. One thread per instance, all views at once.
@group(1) @binding(0) var<storage, read_write> visible: array<u32>;
@group(1) @binding(1) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(2) var hiz: texture_2d<f32>;

@group(1) @binding(3) var<storage, read_write> scratch: array<u32>;
const ASSIGNMENTS = NUM_VIEWS*DRAW_BUCKETS;
const INDEX_MASK = (1u<<DRAW_INDEX_BITS)-1u;
const REJECTED = 0xffffffffu;
const FADE_ASSIGNMENTS=ASSIGNMENTS+NUM_VIEWS*TOTAL_INSTANCES;
const FADE_WEIGHTS=FADE_ASSIGNMENTS+TOTAL_INSTANCES;

fn chunkFade(idx:u32) -> f32 {
  if(F.chunkFades==0u || idx>=DYN_BASE){return 0.0;}
  return bitcast<f32>(scratch[CHUNK_FADE_AT+idx]);
}

// Clip the projected mesh bounds to the viewport. Offscreen geometry must not
// force a highly tessellated LOD for the small part actually being drawn.
fn projectedArea(center:vec3f, extent:vec3f, rotation:vec4f) -> f32 {
  var lo=vec2f(1.0);
  var hi=vec2f(-1.0);
  for(var i=0u;i<8u;i++) {
    let corner=select(-extent,extent,(vec3u(i)&vec3u(1,2,4))!=vec3u(0));
    let clip=F.viewProjU*vec4f(center+qrot(rotation,corner),1.0);
    if(clip.w<=F.near){return F.renderSize.x*F.renderSize.y;}
    lo=min(lo,clip.xy/clip.w);
    hi=max(hi,clip.xy/clip.w);
  }
  let span=max(vec2f(0),min(hi,vec2f(1))-max(lo,vec2f(-1)))*F.renderSize*.5;
  return span.x*span.y;
}

fn appendInstance(v:u32,drawing:u32) -> u32 {
  let b=v*DRAW_BUCKETS+drawing;
  let n=atomicAdd(&args[b*5u+1u],1u);
  return (drawing<<DRAW_INDEX_BITS)|n;
}

@compute @workgroup_size(64)
fn reset(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < NUM_VIEWS * DRAW_BUCKETS) { atomicStore(&args[id.x * 5u + 1u], 0u); }
}

fn occluded(c: vec3f, r: f32) -> bool {
  if (F.hizValid < 0.5) { return false; }
  let cp = F.prevViewProjU * vec4f(c, 1.0);
  let w = cp.w;
  if (w <= r + F.near * 2.0) { return false; }
  let ndc = cp.xy / w;
  let ry = r / (w * F.tanHalfFov) * 1.15;
  let rx = ry / F.aspect;
  let uvMin = vec2f(0.5 + (ndc.x - rx) * 0.5, 0.5 - (ndc.y + ry) * 0.5);
  let uvMax = vec2f(0.5 + (ndc.x + rx) * 0.5, 0.5 - (ndc.y - ry) * 0.5);
  if (uvMax.x < 0.0 || uvMax.y < 0.0 || uvMin.x > 1.0 || uvMin.y > 1.0) { return false; }
  let lo = clamp(uvMin, vec2f(0.0), vec2f(0.999)) * F.renderSize;
  let hi = clamp(uvMax, vec2f(0.0), vec2f(0.999)) * F.renderSize;
  let sz = max(hi.x - lo.x, hi.y - lo.y);
  let mip = min(u32(max(ceil(log2(max(sz, 1.0))), 0.0)), F.hizMips - 1u);
  let dims = vec2i(textureDimensions(hiz, mip));
  let a = clamp(vec2i(lo) >> vec2u(mip), vec2i(0), dims - 1);
  let b = clamp(vec2i(hi) >> vec2u(mip), vec2i(0), dims - 1);
  let m = min(min(textureLoad(hiz, vec2i(a.x, a.y), mip).x, textureLoad(hiz, vec2i(b.x, a.y), mip).x),
              min(textureLoad(hiz, vec2i(a.x, b.y), mip).x, textureLoad(hiz, vec2i(b.x, b.y), mip).x));
  let nearest = F.near / max(w - r, F.near);
  return nearest * 1.03 < m;
}

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let total = F.staticCount + F.dynCount;
  if (i >= total) { return; }
  let idx = select(DYN_BASE + (i - F.staticCount), i, i < F.staticCount);
  for (var v=0u;v<NUM_VIEWS;v++) {
    if ((F.viewMask & (1u<<v))!=0u) { scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i]=REJECTED; }
  }
  scratch[FADE_ASSIGNMENTS+i]=REJECTED;
  let inst = instances[idx];
  let mask = inst.flags & FLAG_ERA_MASK;
  if (mask == 0u) { return; }
  var bucket = inst.mesh;
  var character = false;
  var assetNumber=0u;
  var cameraLOD=0u;
  var lodCount=0u;
  var maxS = max(inst.scale.x, max(inst.scale.y, inst.scale.z));
  if (bucket >= MESH_COUNT) {
    if (bucket < MESH_ASSET_BASE || bucket >= MESH_ASSET_BASE + ASSET_MESH_SLOTS) { return; }
    assetNumber=bucket-MESH_ASSET_BASE;
    let asset=geometry.assets[assetNumber];
    lodCount=asset.flags.x;
    if (asset.flags.x == 0u) { return; }
    bucket = asset.lod.x;
    character = asset.flags.y != 0u;
    if (character) { maxS = 1.4; }
    let size = geometry.meshes[bucket].radius * 2.0 * maxS;
    let screen = size / max(distance(inst.pos,F.camPos) * 2.0 * F.tanHalfFov, .1);
    for (var level = 1u; level < asset.flags.x; level++) {
      if(screen<asset.screen[level]) { bucket=asset.lod[level]; cameraLOD=level; }
    }
  }
  if (!eraVisible(mask, inst.pos)) { return; }
  let mi = geometry.meshes[bucket];
  let c = select(inst.pos + qrot(inst.rot, mi.center * inst.scale), inst.pos, character);
  let extent=mi.halfExtent*select(abs(inst.scale),vec3f(maxS),character);
  let r=select(mi.radius*maxS,length(extent)*select(1.0,1.12,character),lodCount>0u);
  let isDyn = idx >= DYN_BASE;
  let chunk=chunkFade(idx);

  for (var v = 0u; v < NUM_VIEWS; v++) {
    if ((F.viewMask & (1u << v)) == 0u) { continue; }
    var ok = true;
    var drawing = bucket;
    if (v == 0u) {
      if ((inst.flags & FLAG_FIRST_PERSON_HIDDEN) != 0u) { continue; }
      let d = distance(F.camPos, c);
      if (d - r > F.cullDist) { ok = false; }
      // projected radius in pixels; emissive things stay visible a little longer
      let px = r / max(d, 0.1) * (F.renderSize.y * 0.5 / F.tanHalfFov);
      let displayDiameter=2.0*px*F.outSize.y/F.renderSize.y;
      if (bucket==MESH_BEVEL_BOX && (d-r>6.0 || displayDiameter<40.0)) { drawing=MESH_BOX; }
      if (px < F.minPx * select(1.0, 0.4, inst.emissive > 0.5)) { ok = false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.planes[k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
      if (ok && !isDyn && r < 60.0 && occluded(c, r)) { ok = false; }
      if(ok && lodCount>1u && F.portrait<.5) {
        let asset=geometry.assets[assetNumber];
        let coverage=projectedArea(c,extent,inst.rot);
        let baseDensity=select(8.0,5.0,character);
        // Keep the loose-cloth mesh and facial silhouettes at conversation distance.
        let requirement=baseDensity*select(1.0,smoothstep(6.0,8.0,d),character);
        let authoredHeight=r/max(d*F.tanHalfFov,.1);
        drawing=asset.lod.x;
        for(var level=0u;level+1u<lodCount;level++) {
          let finer=asset.lod[level];
          let coarser=asset.lod[level+1u];
          let triangles=f32(geometry.meshes[finer].indexCount)/3.0;
          if(geometry.meshes[coarser].indexCount>=geometry.meshes[finer].indexCount){continue;}
          let measured=coverage/max(1.0,triangles);
          let densityRatio=measured/max(.001,requirement);
          let authorRatio=authoredHeight/max(.001,asset.screen[level+1u]);
          // A sparse projection alone cannot justify exceeding the asset's
          // authored error limit. Fade entirely inside that limit.
          let fineRatio=max(densityRatio,authorRatio);
          if(fineRatio>=1.0){break;}
          drawing=coarser;
          if(fineRatio>.85 && chunk==0.0) {
            let fineWeight=smoothstep(.85,1.0,fineRatio);
            scratch[FADE_ASSIGNMENTS+i]=appendInstance(0u,finer);
            scratch[FADE_WEIGHTS+i]=u32(round(fineWeight*255.0));
            break;
          }
        }
      } else if(lodCount>0u && F.portrait>.5) {
        drawing=geometry.assets[assetNumber].lod.x;
      }
    } else {
      if ((inst.flags & FLAG_CAST_SHADOW)==0u || (v>3u)==isDyn || chunk<0.0) { continue; }
      let cv=(v-1u)%3u;
      if (bucket==MESH_BEVEL_BOX && r < F.cascadeInfo[cv].x*13.0) { drawing=MESH_BOX; }
      if(lodCount>1u) {
        // Distant cascades can simplify leaves. The near map needs the
        // camera's canopy silhouette, especially in long, low-sun shadows.
        let nearCanopy=cv==0u && geometry.assets[assetNumber].flags.w!=0u;
        let bias=select(select(1u,2u,cv>0u),0u,nearCanopy);
        let lod=min(cameraLOD+bias,lodCount-1u);
        drawing=geometry.assets[assetNumber].lod[lod];
      }
      let minCaster=select(1.3,3.4,cv>0u);
      if(ok && r < F.cascadeInfo[cv].x*minCaster) { ok=false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.cascadePlanes[cv * 6u + k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
    }
    if (ok && F.transmission>.5 && inst.mesh<MESH_COUNT && inst.material==MATERIAL_GLASS) {
      if(v>0u){continue;}
      switch drawing {
        case MESH_BOX: {drawing=GLASS_BOX_BUCKET;}
        case MESH_BEVEL_BOX: {drawing=GLASS_BEVEL_BUCKET;}
        case MESH_PLANE: {drawing=GLASS_PLANE_BUCKET;}
        default: {}
      }
    }
    if (ok) {
      scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i]=appendInstance(v,drawing);
    }
  }
}

@compute @workgroup_size(1)
fn prefixCounts(@builtin(global_invocation_id) gid: vec3u) {
  let view = gid.x;
  if ((F.viewMask & (1u<<view))==0u) { return; }
  var at=(view+select(0u,1u,view>0u))*VIEW_VISIBLE;
  for (var m=0u;m<F.drawCount;m++) {
    let b=view*DRAW_BUCKETS+m;
    scratch[b]=at;
    let count=atomicLoad(&args[b*5u+1u]);
    if(view==0u && geometry.meshes[m].glassCount>0u) {
      atomicStore(&args[(NUM_VIEWS*DRAW_BUCKETS+m)*5u+1u],count);
    }
    at+=count;
  }
}

@compute @workgroup_size(64)
fn scatterVisible(@builtin(global_invocation_id) gid: vec3u) {
  let i=gid.x;
  if (i>=F.staticCount+F.dynCount) { return; }
  let idx=select(DYN_BASE+(i-F.staticCount),i,i<F.staticCount);
  for (var v=0u;v<NUM_VIEWS;v++) {
    if ((F.viewMask & (1u<<v))==0u) { continue; }
    let assignment=scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i];
    if (assignment!=REJECTED) {
      let slot=v*DRAW_BUCKETS+(assignment>>DRAW_INDEX_BITS);
      var record=idx;
      if(v==0u) {
        let fade=scratch[FADE_ASSIGNMENTS+i];
        if(fade!=REJECTED) {
          let weight=scratch[FADE_WEIGHTS+i];
          let fineSlot=fade>>DRAW_INDEX_BITS;
          visible[scratch[fineSlot]+(fade&INDEX_MASK)]=idx|((256u|weight)<<DRAW_INDEX_BITS);
          record|=(512u|weight)<<DRAW_INDEX_BITS;
        }
        let chunk=chunkFade(idx);
        if(chunk!=0.0) {
          let t=smoothstep(0.0,CHUNK_FADE_SECONDS,F.time-(abs(chunk)-1.0));
          let mask=select(512u,256u,chunk>0.0);
          record=idx|((mask|u32(round(t*255.0)))<<DRAW_INDEX_BITS);
        }
      }
      visible[scratch[slot]+(assignment&INDEX_MASK)]=record;
    }
  }
}
