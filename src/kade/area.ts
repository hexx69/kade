// Turns an area file into solids. Pieces are both what is seen and what is walked on; `collision` adds unseen walls.
export type Vec = [number, number, number];
/** `look` says how the piece is drawn (see town/build.ts); it has no say in what is walked on. */
export type Piece = { kit: string; at: Vec; size: Vec; turn?: number; variant?: string; material?: string; solid?: boolean; glb?: string; look?: string };
export type Area = {
  name: string; tile: number; size: number[]; vista?: number; pieces: Piece[]; collision: { at: Vec; size: Vec; turn?: number }[];
  spawns: Record<string, { at: number[]; yaw: number; pitch?: number }>; views: { name: string; eye: number[]; at: number[] }[];
  triggers: { name: string; at: number[]; size: number[]; event: string }[]; sounds: unknown[];
};
/** A box, or a wedge that rises towards its own +z. x, y, z is the middle of the bounding box. */
export type Solid = { shape: "box" | "wedge"; x: number; y: number; z: number; hx: number; hy: number; hz: number; turn: number; material: string; seen: boolean; solid: boolean };

export const RISE = .16;
/** `at` is the middle of the underside; offset is along the piece's own z before turning. */
function solid(shape: Solid["shape"], at: Vec, size: Vec, turn: number, offset: number, material: string, seen: boolean, hard: boolean): Solid {
  return { shape, x: at[0] + Math.sin(turn) * offset, y: at[1] + size[1] / 2, z: at[2] + Math.cos(turn) * offset, hx: size[0] / 2, hy: size[1] / 2, hz: size[2] / 2, turn, material, seen, solid: hard };
}
export function solids(area: Area): Solid[] {
  const out: Solid[] = [];
  for (const p of area.pieces) {
    const turn = p.turn ?? 0, material = p.material ?? "stone", hard = p.solid ?? true;
    if (p.kit === "stairs") {
      // `at` is the foot of the flight, which climbs towards +z.
      const [width, height, length] = p.size, count = Math.round(height / RISE), run = length / count;
      for (let i = 0; i < count; i++) out.push(solid("box", p.at, [width, height / count * (i + 1), run], turn, (i + .5) * run, material, true, hard));
    } else if (p.kit === "ramp") out.push(solid("wedge", p.at, p.size, turn, p.size[2] / 2, material, true, hard));
    // Any other kit name is a part still to be modelled: until then its size stands in as a grey box.
    else out.push(solid("box", p.at, p.size, turn, 0, material, true, hard));
  }
  for (const c of area.collision) out.push(solid("box", c.at, c.size, c.turn ?? 0, 0, "none", false, true));
  return out;
}
/** Corners of a wedge around its middle, before turning. */
export const wedge = (s: Solid) => [
  -s.hx, -s.hy, -s.hz, s.hx, -s.hy, -s.hz, -s.hx, -s.hy, s.hz, s.hx, -s.hy, s.hz, -s.hx, s.hy, s.hz, s.hx, s.hy, s.hz,
];
