import { ACTOR_WORDS, CLIP, ERA, MATERIAL, MESH, MESH_ASSET_BASE } from "../../shared/contract.ts";
import type { CatalogMesh, WorldChunk } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { ChunkSource } from "../source.ts";
import { fetchPlanned } from "./schema.ts";
import type { Piece, PlannedMesh, Point } from "./schema.ts";
import type { Exhibit } from "./gallery-layout.ts";

const GRAY = rgb(111, 111, 111);
const WHITE = rgb(255, 255, 255);

export function actorBuffer(rows: readonly { at: Point; yaw: number; clip: keyof typeof CLIP; look: number; seed: number }[]): ArrayBuffer {
  const buffer = new ArrayBuffer(rows.length * ACTOR_WORDS * 4);
  const f = new Float32Array(buffer), u = new Uint32Array(buffer);
  rows.forEach(({ at, yaw, clip, look, seed }, i) => {
    const o = i * ACTOR_WORDS;
    f.set(at, o);
    f[o + 3] = yaw;
    u[o + 4] = CLIP[clip];
    u[o + 5] = look;
    u[o + 6] = ERA.PRESENT;
    u[o + 7] = seed;
  });
  return buffer;
}

export const extent = (mesh: Pick<Exhibit, "min" | "max">): Point => [
  Math.max(.018, mesh.max[0] - mesh.min[0]),
  Math.max(.018, mesh.max[1] - mesh.min[1]),
  Math.max(.018, mesh.max[2] - mesh.min[2]),
];

export function place(b: ChunkBuilder, piece: Piece, asset: CatalogMesh | undefined, plan?: Exhibit, gallery = false): void {
  const floor = piece.name.startsWith("ground/");
  // The grey volume of a missing prop is useful in the gallery, but hides the set in a street view.
  const shell = piece.name.startsWith("facade/") && piece.name.includes("/wall-");
  if (!asset && !gallery && !floor && !shell && piece.material !== "NEON") return;
  const [x, y, z] = piece.at;
  const [pitch, yaw, roll] = piece.rotation ?? [0, 0, 0];
  const measured = asset ?? plan;
  const dims = piece.size ?? (measured ? extent(measured) : [1, 1, 1] as Point);
  const [width, height, depth] = dims;
  const material = piece.material ? MATERIAL[piece.material] : MATERIAL.CONCRETE;
  const tint = piece.tint ? rgb(...piece.tint) : asset ? WHITE : GRAY;
  if (asset) {
    const sx = asset.max[0] - asset.min[0] > .0001 ? width / (asset.max[0] - asset.min[0]) : 1;
    const sy = asset.max[1] - asset.min[1] > .0001 ? height / (asset.max[1] - asset.min[1]) : 1;
    const sz = asset.max[2] - asset.min[2] > .0001 ? depth / (asset.max[2] - asset.min[2]) : 1;
    const anchorX = -(asset.max[0] + asset.min[0]) * sx / 2;
    const anchorY = -asset.min[1] * sy;
    const anchorZ = -(asset.max[2] + asset.min[2]) * sz / 2;
    const cRoll = Math.cos(roll), sRoll = Math.sin(roll), cPitch = Math.cos(pitch), sPitch = Math.sin(pitch);
    const ox = anchorX * cRoll - anchorY * sRoll;
    const oy = anchorX * sRoll + anchorY * cRoll;
    const oz = oy * sPitch + anchorZ * cPitch;
    const frame = new Frame(x, z, yaw);
    b.put(asset.id, material, frame.x(ox, oz), y + oy * cPitch - anchorZ * sPitch,
      frame.z(ox, oz), sx, sy, sz, tint, 0, yaw, pitch, roll, 1);
  } else {
    b.put(MESH.BOX, floor || material === MATERIAL.NEON ? material : MATERIAL.CONCRETE, x, y + height / 2, z, width, height, depth, tint, material === MATERIAL.NEON ? .8 : 0, yaw, pitch, roll);
  }
  if (piece.solid || piece.collision) {
    const frame = new Frame(x, z, yaw);
    const [ox, oy, oz] = piece.collision?.offset ?? [0, 0, 0];
    const [sx, sy, sz] = piece.collision?.size ?? dims;
    b.colBox(frame.x(ox, oz), y + oy + sy / 2, frame.z(ox, oz), sx / 2, sy / 2, sz / 2, yaw);
  }
}

export abstract class AuthoredSource implements ChunkSource {
  protected ready = new Map<string, CatalogMesh>();
  protected planned = new Map<string, PlannedMesh>();
  async prepare(): Promise<void> {
    for (const mesh of await fetchPlanned()) this.planned.set(mesh.name, mesh);
  }
  setCatalog(catalog: CatalogMesh[]): boolean {
    const next = new Map<string, CatalogMesh>();
    for (const mesh of catalog) {
      if (mesh.id >= MESH_ASSET_BASE && Number.isInteger(mesh.id) && mesh.min.length === 3 && mesh.max.length === 3
          && mesh.min.every((min, i) => Number.isFinite(min) && Number.isFinite(mesh.max[i]) && mesh.max[i] >= min)) next.set(mesh.name, mesh);
    }
    if (next.size === this.ready.size && Array.from(next).every(([name, mesh]) => this.ready.get(name)?.id === mesh.id)) return false;
    this.ready = next;
    return true;
  }
  protected piece(builder: ChunkBuilder, piece: Piece): boolean {
    if ((piece.requires && !this.ready.has(piece.requires)) || (piece.unless && this.ready.has(piece.unless))) return false;
    const names = [piece.name, ...piece.aliases ?? []];
    const asset = (piece.variant ? names.map((name) => this.ready.get(name + "@" + piece.variant)).find(Boolean) : undefined)
      ?? names.map((name) => this.ready.get(name)).find(Boolean);
    place(builder, piece, asset, this.planned.get(piece.name));
    return asset !== undefined;
  }
  abstract load(cx: number, cz: number): WorldChunk;
  abstract spawn(): [number, number, number, number];
}

