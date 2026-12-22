import { CLIP, MATERIAL } from "../../shared/contract.ts";
import type { CatalogMesh } from "../../shared/contract.ts";

export type Point = [number, number, number];
export type Activity = Exclude<keyof typeof CLIP, "COUNT">;
export type Finish = Exclude<keyof typeof MATERIAL, "COUNT" | "FACADE_OLD" | "FACADE_FUTURE">;

export interface Piece {
  name: string;
  at: Point;
  size?: Point;
  rotation?: Point;
  tint?: Point;
  material?: Finish;
  variant?: string;
  /** Normalized centre and full size when the bounds contain a large empty area. */
  collision?: { offset: Point; size: Point };
  solid?: boolean;
  /** Alternate catalogue names for older versions of the same piece. */
  aliases?: string[];
  requires?: string;
  unless?: string;
}
interface Actor { at: Point; yaw: number; clip: Activity; look: number; seed: number; requires?: string }
interface Light { at: Point; color: Point; range: number; watts: number; direction?: Point; cone?: number; flicker?: number }
interface Place {
  name: string;
  tags: string[];
  pieces?: Piece[];
  decals?: Piece[];
  actors?: Actor[];
  lights?: Light[];
  signs?: { title: string; model?: string; line?: string; at: Point; size: [number, number]; colors: [Point, Point]; yaw?: number; lit?: boolean }[];
  cables?: { at: Point; to: Point; sag: number }[];
  colliders?: { at: Point; size: Point }[];
}
export interface BlockLayout {
  title: string;
  spawn: [number, number, number, number];
  places: Place[];
  walk: { points: Point[]; edges: [number, number][] };
  shots: { at: Point; aim: Point; hour: number; rain: number; subject?: boolean; fovDegrees?: number }[];
}

export interface PlannedMesh extends Omit<CatalogMesh, "id"> {
  pivot?: number[];
  status?: string;
}

const tuple = (value: unknown, size: number): value is number[] =>
  Array.isArray(value) && value.length === size && value.every((v) => typeof v === "number" && Number.isFinite(v));

function validatePiece(piece: Piece): void {
  if (!piece || typeof piece.name !== "string" || !piece.name.includes("/") || !tuple(piece.at, 3)
      || piece.size && (!tuple(piece.size, 3) || piece.size.some((n) => n <= 0))
      || piece.rotation && !tuple(piece.rotation, 3)
      || piece.tint && !tuple(piece.tint, 3)
      || piece.material && (!Object.hasOwn(MATERIAL, piece.material) || MATERIAL[piece.material] >= MATERIAL.COUNT)
      || piece.requires && typeof piece.requires !== "string"
      || piece.unless && typeof piece.unless !== "string"
      || piece.aliases && !piece.aliases.every((name) => typeof name === "string" && name.includes("/"))
      || piece.collision && (!tuple(piece.collision.offset, 3) || !tuple(piece.collision.size, 3) || piece.collision.size.some((n) => n <= 0))) {
    throw new Error("Invalid block piece " + piece?.name);
  }
}

export function readLayout(source: unknown): BlockLayout {
  const layout = source as BlockLayout;
  if (!layout || typeof layout.title !== "string" || !tuple(layout.spawn, 4) || !Array.isArray(layout.places)
      || !Array.isArray(layout.walk?.points) || !Array.isArray(layout.walk.edges) || !Array.isArray(layout.shots)
      || layout.shots.length !== 6) throw new Error("Invalid block layout");
  const names = new Set<string>();
  for (const place of layout.places) {
    if (!place.name || names.has(place.name) || !Array.isArray(place.tags)
        || !place.tags.length || !place.tags.every((tag) => typeof tag === "string" && /^[a-z0-9-]+$/.test(tag))) {
      throw new Error("Invalid place " + place.name);
    }
    names.add(place.name);
    for (const piece of place.pieces ?? []) validatePiece(piece);
    for (const piece of place.decals ?? []) validatePiece(piece);
    for (const actor of place.actors ?? []) {
      if (!tuple(actor.at, 3) || !Number.isFinite(actor.yaw) || !Object.hasOwn(CLIP, actor.clip) || CLIP[actor.clip] >= CLIP.COUNT
          || actor.requires !== undefined && (typeof actor.requires !== "string" || !actor.requires.includes("/"))
          || !Number.isInteger(actor.look) || actor.look < 0 || actor.look > 255 || !Number.isInteger(actor.seed) || actor.seed < 0) {
        throw new Error("Invalid actor at " + place.name);
      }
    }
    for (const sign of place.signs ?? []) {
      if (!sign.title || !tuple(sign.at, 3) || !tuple(sign.size, 2) || !sign.colors.every((color) => tuple(color, 3))
          || sign.model !== undefined && (typeof sign.model !== "string" || !sign.model.includes("/"))
          || sign.yaw !== undefined && !Number.isFinite(sign.yaw)) throw new Error("Invalid sign at " + place.name);
    }
    for (const cable of place.cables ?? []) {
      if (!tuple(cable.at, 3) || !tuple(cable.to, 3) || !(cable.sag > 0)) throw new Error("Invalid cable at " + place.name);
    }
    for (const collider of place.colliders ?? []) {
      if (!tuple(collider.at, 3) || !tuple(collider.size, 3) || collider.size.some((n) => n <= 0)) throw new Error("Invalid collider at " + place.name);
    }
    for (const light of place.lights ?? []) {
      if (!tuple(light.at, 3) || !tuple(light.color, 3) || !(light.range > 0) || !(light.watts > 0)
          || light.direction && (!tuple(light.direction, 3) || Math.abs(Math.hypot(...light.direction) - 1) > .005)
          || light.flicker !== undefined && (light.flicker < 0 || light.flicker > 1)
          || light.cone !== undefined && (light.cone < 0 || light.cone > 1)) throw new Error("Invalid light at " + place.name);
    }
  }
  for (const p of layout.walk.points) if (!tuple(p, 3)) throw new Error("Invalid walk point");
  for (const edge of layout.walk.edges) {
    if (!tuple(edge, 2) || !edge.every((i) => Number.isInteger(i) && i >= 0 && i < layout.walk.points.length) || edge[0] === edge[1]) {
      throw new Error("Invalid walk edge");
    }
  }
  for (const shot of layout.shots) {
    if (!tuple(shot.at, 3) || !tuple(shot.aim, 3) || !(shot.hour >= 0 && shot.hour <= 24) || !(shot.rain >= 0 && shot.rain <= 1)
        || shot.fovDegrees !== undefined && !(shot.fovDegrees >= 20 && shot.fovDegrees <= 95)) {
      throw new Error("Invalid shot pose");
    }
  }
  return layout;
}

export async function fetchPlanned(): Promise<PlannedMesh[]> {
  try {
    const url = new URL("packs/planned.json", new URL(import.meta.env.BASE_URL, location.href));
    const response = await fetch(url);
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return [];
    const data: unknown = await response.json();
    const entries = Array.isArray(data) ? data : (data as { catalog?: unknown }).catalog;
    if (!Array.isArray(entries)) return [];
    return entries.filter((mesh): mesh is PlannedMesh => !!mesh && typeof mesh.name === "string"
      && tuple(mesh.min, 3) && tuple(mesh.max, 3) && mesh.max.every((max: number, i: number) => max >= mesh.min[i]));
  } catch { return []; }
}
