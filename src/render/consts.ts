// WGSL constants generated from the contract at startup, so a number is never written down twice.
import * as C from "../shared/contract.ts";
import { makeStruct } from "./layout.ts";
import { MAX_LODS } from "../shared/assets.ts";
import { PROBE_COHORTS } from "./maintenance.ts";

function block(prefix: string, obj: Record<string, number>, skip: string[] = []): string {
  let s = "";
  for (const [k, v] of Object.entries(obj)) {
    if (skip.includes(k)) continue;
    s += `const ${prefix}_${k} = ${v}u;\n`;
  }
  return s;
}

// Cluster grid and other renderer-internal constants. These are not shared with other threads.
export const CLUSTER = { X: 16, Y: 9, Z: 24, MAX_LIGHTS_PER: 48, NEAR: 0.3, FAR: 260 } as const;
export const STATIC_CAPACITY = 100_000;
export const CHUNK_FADE_SECONDS = .6;
export const DYN_BASE = STATIC_CAPACITY;
// Look pieces are private renderer records. Snapshot capacity and bone order stay unchanged.
export const RENDER_DYNAMIC = C.MAX_DYNAMIC + 3_000;
export const TOTAL_INSTANCES = STATIC_CAPACITY + RENDER_DYNAMIC;
export const MAX_LIGHTS = 1024;
export const BUILTIN_GLASS_MESHES = [C.MESH.BOX,C.MESH.BEVEL_BOX,C.MESH.PLANE] as const;
export const FIRST_PACK_BUCKET = C.MESH.COUNT + BUILTIN_GLASS_MESHES.length;
export const NUM_VIEWS = 7; // camera, three moving-caster views, three static-caster views
export const chunkFadeOffset = (drawCapacity:number):number =>
  (NUM_VIEWS*drawCapacity+(NUM_VIEWS+2)*TOTAL_INSTANCES)*4;
export const MATERIAL_SLOTS = 256;
/** The high bits of a GPU cull assignment store one draw bucket. */
export const CULL_INSTANCE_BITS = 17;
export function drawBucketCapacity(catalogLength: number | undefined): number {
  const meshCount=catalogLength ?? 80;
  const estimated=FIRST_PACK_BUCKET + Math.ceil(meshCount * MAX_LODS * 1.25) + 32;
  const limit=2 ** (32 - CULL_INSTANCE_BITS);
  return Math.min(limit,Math.ceil(estimated/64)*64);
}
export const ASSET_MESH_SLOTS = 8192;
export const VIEW_VISIBLE = TOTAL_INSTANCES;
export const VISIBLE_CAPACITY = (NUM_VIEWS + 1) * VIEW_VISIBLE;
export const GEOMETRY_STRIDE = 48;
export const VERTEX_CAPACITY = 1_800_000;
export const CLOTH_PEOPLE = 6;
export const CLOTH_JOBS = CLOTH_PEOPLE*3;
export const CLOTH_JOB_SIZE = 768;
export const INDEX_CAPACITY = 5_200_000;
export const LOOK_VECS = 8; // vec4f per era look

export const FRAME = makeStruct("Frame", [
  { name: "view", type: "mat4x4f" },
  { name: "viewProj", type: "mat4x4f" },
  { name: "invViewProj", type: "mat4x4f" },
  { name: "viewProjU", type: "mat4x4f" },
  { name: "prevViewProjU", type: "mat4x4f" },
  { name: "cascadeVP", type: "mat4x4f", count: 3 },
  { name: "planes", type: "vec4f", count: 6 },
  { name: "cascadePlanes", type: "vec4f", count: 18 },
  { name: "cascadeInfo", type: "vec4f", count: 3 }, // x texel size (m), y radius, z far split (view depth), w Y texel size (m)
  { name: "looks", type: "vec4f", count: 16 },
  { name: "camPos", type: "vec3f" },
  { name: "time", type: "f32" },
  { name: "camFwd", type: "vec3f" },
  { name: "dt", type: "f32" },
  { name: "playerPos", type: "vec3f" },
  { name: "waveRadius", type: "f32" },
  { name: "renderSize", type: "vec2f" },
  { name: "outSize", type: "vec2f" },
  { name: "materialMipBias", type: "f32" },
  { name: "effectStep", type: "f32" },
  { name: "halfSize", type: "vec2f" },
  { name: "jitter", type: "vec2f" },
  { name: "prevJitter", type: "vec2f" },
  { name: "fogDim", type: "vec4f" }, // x,y,z froxel counts, w far distance
  { name: "frame", type: "u32" },
  { name: "tanHalfFov", type: "f32" },
  { name: "aspect", type: "f32" },
  { name: "near", type: "f32" },
  { name: "eraTarget", type: "u32" },
  { name: "eraBlend", type: "f32" },
  { name: "transition", type: "f32" },
  { name: "historyValid", type: "f32" },
  { name: "drawCount", type: "u32" },
  { name: "firstPerson", type: "u32" },
  { name: "dynBase", type: "u32" },
  { name: "staticCount", type: "u32" },
  { name: "chunkFades", type: "u32" },
  { name: "dynCount", type: "u32" },
  { name: "lightCount", type: "u32" },
  { name: "viewMask", type: "u32" },
  { name: "cullDist", type: "f32" },
  { name: "minPx", type: "f32" },
  { name: "ssrSteps", type: "u32" },
  { name: "rainAmount", type: "f32" },
  { name: "cascadeCount", type: "u32" },
  { name: "hizValid", type: "f32" },
  { name: "hizMips", type: "u32" },
  { name: "splashCount", type: "u32" },
  { name: "rainCount", type: "u32" },
  { name: "aoSteps", type: "u32" },
  { name: "voxelOrigin", type: "vec4f", count: 2 },
  { name: "weather", type: "vec4f" },
  { name: "steamSource", type: "vec4f" }, // wetness, puddle fill, gutter flow, cloud cover
  { name: "wind", type: "vec4f" }, // world XZ, temperature, lightning
  { name: "splash", type: "vec4f", count: 4 }, // x, y, z, event time
  { name: "daylight", type: "f32" },
  { name: "hour", type: "f32" },
  { name: "probeMode", type: "u32" },
  { name: "transmission", type: "f32" },
  { name: "lensFocus", type: "f32" },
  { name: "lensStrength", type: "f32" },
  { name: "portrait", type: "f32" },
  { name: "screenEnabled", type: "f32" },
  { name: "bloomEnabled", type: "f32" },
  { name: "postEffects", type: "f32" },
  { name: "voxelReset", type: "f32" },
  { name: "probeStart", type: "u32" },
  { name: "probeCount", type: "u32" },
  { name: "probeSample", type: "u32" },
  { name: "froxelFog", type: "f32" },
  { name: "fogAmount", type: "f32" },
  { name: "bounceAmount", type: "f32" },
  { name: "exposureBias", type: "f32" },
  { name: "debugView", type: "u32" },
]);

export function wgslHeader(drawCapacity:number): string {
  let s = "// ---- generated from contract.ts ----\n";
  s += block("MESH", C.MESH);
  s += block("MATERIAL", C.MATERIAL);
  s += block("FLAG", C.FLAG);
  s += block("ERA", C.ERA);
  s += block("BONE", C.BONE);
  s += `const CLOTH_JOB_SIZE = ${CLOTH_JOB_SIZE}u;\n`;
  s += `const DRAW_BUCKETS = ${drawCapacity}u; const DRAW_INDEX_BITS = ${CULL_INSTANCE_BITS}u; const VIEW_VISIBLE = ${VIEW_VISIBLE}u;
`;
  s += `const MESH_ASSET_BASE = ${C.MESH_ASSET_BASE}u; const ASSET_MESH_SLOTS = ${ASSET_MESH_SLOTS}u;
`;
  s += `const INSTANCE_WORDS = ${C.INSTANCE_WORDS}u;\nconst LIGHT_WORDS = ${C.LIGHT_WORDS}u;\n`;
  s += `const DYN_BASE = ${DYN_BASE}u;\nconst TOTAL_INSTANCES = ${TOTAL_INSTANCES}u;\nconst NUM_VIEWS = ${NUM_VIEWS}u;\n`;
  s += `const CHUNK_FADE_AT = NUM_VIEWS*DRAW_BUCKETS+(NUM_VIEWS+2u)*TOTAL_INSTANCES;
const CHUNK_FADE_SECONDS = ${CHUNK_FADE_SECONDS};\n`;
  s += `const GLASS_BOX_BUCKET = ${C.MESH.COUNT+BUILTIN_GLASS_MESHES.indexOf(C.MESH.BOX)}u;\n`;
  s += `const GLASS_BEVEL_BUCKET = ${C.MESH.COUNT+BUILTIN_GLASS_MESHES.indexOf(C.MESH.BEVEL_BOX)}u;\n`;
  s += `const GLASS_PLANE_BUCKET = ${C.MESH.COUNT+BUILTIN_GLASS_MESHES.indexOf(C.MESH.PLANE)}u;\n`;
  s += `const CL_X = ${CLUSTER.X}u; const CL_Y = ${CLUSTER.Y}u; const CL_Z = ${CLUSTER.Z}u;\n`;
  s += `const CL_MAXL = ${CLUSTER.MAX_LIGHTS_PER}u; const CL_NEAR = ${CLUSTER.NEAR}; const CL_FAR = ${CLUSTER.FAR};\n`;
  s += `const MAX_LIGHTS = ${MAX_LIGHTS}u;\nconst MATERIAL_SLOTS = ${MATERIAL_SLOTS};\n`;
  s += `const PROBE_COHORTS = ${PROBE_COHORTS}u;\n`;
  s += FRAME.wgsl;
  return s;
}
