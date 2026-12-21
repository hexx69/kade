// WGSL constants generated from the contract at startup, so a number is never written down twice.
import * as C from "../shared/contract.ts";
import { makeStruct } from "./layout.ts";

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
export const DYN_BASE = STATIC_CAPACITY;
export const TOTAL_INSTANCES = STATIC_CAPACITY + C.MAX_DYNAMIC;
export const MAX_LIGHTS = 1024;
export const NUM_VIEWS = 4; // camera + 3 cascades
export const MATERIAL_SLOTS = 32;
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
  { name: "cascadeInfo", type: "vec4f", count: 3 }, // x texel size (m), y radius, z far split (view depth), w 1/shadow res
  { name: "looks", type: "vec4f", count: 16 },
  { name: "camPos", type: "vec3f" },
  { name: "time", type: "f32" },
  { name: "camFwd", type: "vec3f" },
  { name: "dt", type: "f32" },
  { name: "playerPos", type: "vec3f" },
  { name: "waveRadius", type: "f32" },
  { name: "renderSize", type: "vec2f" },
  { name: "outSize", type: "vec2f" },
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
  { name: "dynBase", type: "u32" },
  { name: "staticCount", type: "u32" },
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
  { name: "pad0", type: "u32" },
]);

export function wgslHeader(): string {
  let s = "// ---- generated from contract.ts ----\n";
  s += block("MESH", C.MESH);
  s += block("MATERIAL", C.MATERIAL);
  s += block("FLAG", C.FLAG);
  s += block("ERA", C.ERA);
  s += `const INSTANCE_WORDS = ${C.INSTANCE_WORDS}u;\nconst LIGHT_WORDS = ${C.LIGHT_WORDS}u;\n`;
  s += `const DYN_BASE = ${DYN_BASE}u;\nconst TOTAL_INSTANCES = ${TOTAL_INSTANCES}u;\nconst NUM_VIEWS = ${NUM_VIEWS}u;\n`;
  s += `const CL_X = ${CLUSTER.X}u; const CL_Y = ${CLUSTER.Y}u; const CL_Z = ${CLUSTER.Z}u;\n`;
  s += `const CL_MAXL = ${CLUSTER.MAX_LIGHTS_PER}u; const CL_NEAR = ${CLUSTER.NEAR}; const CL_FAR = ${CLUSTER.FAR};\n`;
  s += `const MAX_LIGHTS = ${MAX_LIGHTS}u;\nconst MATERIAL_SLOTS = ${MATERIAL_SLOTS};\n`;
  s += FRAME.wgsl;
  return s;
}
