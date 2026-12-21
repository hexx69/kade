// Asset pack format (.kpk): what the converter writes and the renderer reads.
//
//   "KPK1" | u32 jsonBytes | JSON (PackIndex) | zero padding to 256 | blob
// All offsets are bytes from the start of the blob and are 256-aligned for textures, 4-aligned for geometry.
// A pack stands alone. Files stay under about 8 MB; larger sets are split, and textures come after the meshes that use them.

/** Vertex, 32 bytes: f32x3 position | snorm8x4 normal | snorm8x4 tangent (w = bitangent sign) | f32x2 uv | unorm8x4 (ao, wear, tint mask, sway weight: hair tips, hems, leaves, cables). */
export const VERTEX_BYTES = 32;
/** Second stream for skinned meshes, 8 bytes: uint8x4 BONE indices | unorm8x4 weights (sum 255). */
export const SKIN_BYTES = 8;
export const MAX_LODS = 4;

/**
 * Every surface is two square BC7 textures, 1024 (hero: 2048), full mip chain, stored in texture arrays by size:
 *   A (bc7-rgba-unorm-srgb): base colour, alpha = opacity or cavity
 *   B (bc7-rgba-unorm):      normal.xy, roughness, metalness
 */
export interface PackSurface {
  id: number; // unique across packs
  name: string;
  size: 1024 | 2048;
  a: { offset: number; bytes: number }[]; // one per mip, largest first
  b: { offset: number; bytes: number }[];
  /** Metres covered by one repeat when the surface is applied by world position. */
  metres: number;
}

export interface PackMaterial {
  id: number; // >= MATERIAL_ASSET_BASE, or a built-in MATERIAL id to give it a scanned surface
  surface: number;
  mapping: "uv" | "world";
  /** Instance tint multiplies the base colour where the vertex tint mask is set. */
  tintable: boolean;
  roughnessScale: number;
  emissive: number;
  kind: "opaque" | "masked" | "glass" | "skin" | "hair" | "cloth" | "carpaint";
}

export interface PackLod {
  vertexOffset: number;
  vertexCount: number;
  skinOffset?: number;
  indexOffset: number; // u32 indices
  /** One range per material. */
  parts: { material: number; firstIndex: number; indexCount: number }[];
  /** Use this level once its projected height falls below this share of the screen. */
  screen: number;
}

export interface PackMesh {
  id: number; // >= MESH_ASSET_BASE
  name: string; // stable lookup name, e.g. "prop/hydrant", used by the world generator
  category: "prop" | "vehicle" | "character" | "building";
  min: [number, number, number]; // metres, Y up, front -Z, origin at the base centre (characters: between the feet)
  max: [number, number, number];
  lods: PackLod[];
  /** Characters only: which eras they belong to. */
  eraMask?: number;
}

export interface PackIndex {
  surfaces: PackSurface[];
  materials: PackMaterial[];
  meshes: PackMesh[];
}

/** public/packs/index.json: load in order. `catalog` lets the world generator place things without opening packs. */
export interface PackManifest {
  packs: { url: string; bytes: number }[];
  catalog: { id: number; name: string; category: PackMesh["category"]; min: number[]; max: number[]; eraMask?: number }[];
}
