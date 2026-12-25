import maker from "../data/maker.json" with { type: "json" };
import { between, one, random, rgb, type P, Shape } from "./shape.ts";

type Rock = { scan: string; at: P; size: P; yaw: number; tint: string; roll?: number };
const bluff = (scan: string, at: P, size: P, yaw: number, tint = "#b5ac99", roll = 0): Rock =>
  ({ scan, at, size, yaw, tint, roll });
const boulder = (at: P, size: P, yaw: number, tint = "#bcb09a"): Rock =>
  ({ scan: "boulder_01", at, size, yaw, tint });

export const makerSlab = bluff("rock_face_01", maker.slab.at as P, maker.slab.size as P, maker.slab.yaw, "#fff2df", maker.slab.roll);

export const cliffs = [
  bluff("mountainside", [-345, -8, -303], [126, 42, 39], .15, "#fff2df"),
  bluff("rock_face_02", [-243, -8, -283], [111, 33, 30], -.62, "#f8eee0", -.08),
  bluff("namaqualand_cliff_01", [-168, -8, -252], [79, 40, 32], .62, "#f9ead6", -.26),
  bluff("mountainside", [-138, -9, -275], [104, 56, 32], -.20, "#f4e9d8", -.11),
  bluff("rock_face_02", [-104, -9, -254], [75, 46, 34], .30, "#fff2e0", .16),
  makerSlab,
  bluff("namaqualand_cliff_01", [4, -10, -259], [69, 51, 35], -.26, "#f9ecdb", -.16),
  bluff("rock_face_02", [57, -8, -278], [88, 48, 37], .30, "#f6e7d4", -.14),
  bluff("mountainside", [121, -9, -287], [105, 42, 39], -.49, "#f9ebd8", -.16),
  bluff("rock_face_01", [208, -12, -306], [122, 40, 43], .37, "#faeddf", .16),
  bluff("rock_face_02", [306, -9, -318], [112, 31, 29], -.14, "#f9eddf", -.11),
  bluff("mountainside", [372, -7, -333], [51, 17, 16], -.29, "#f3e5d6", -.18),
];

export const shoreRocks = [
  boulder([-21.5, -2.05, -22], [3.5, 2.55, 3.9], -.72),
  boulder([-23.2, -1.95, -26], [2.8, 1.45, 2.5], 1.6, "#9d9687"),
  boulder([-24, -1.65, -18], [1.4, .95, 1.95], 2.8),
  boulder([21.8, -2.1, -18], [2.9, 2.45, 4.8], 2.4),
  boulder([22.8, -1.8, -22.4], [1.95, 1.28, 2.7], -.5, "#968c7e"),
  boulder([29, -2.25, -44], [5, 3, 3.8], 1.6),
  boulder([-31, -2.4, -40], [7.4, 3.8, 4.4], -.4),
  boulder([-36, -1.85, -42.5], [2.7, 1.8, 3.6], 2.4, "#aaa18d"),
];

export const talus = [
  boulder([-187, -6, -237], [27, 14, 14], .4, "#e9d9c4"),
  boulder([-150, -6, -229], [24, 14, 19], -.9, "#e7d2b8"),
  boulder([-134, -6, -239], [35, 26, 28], 2.3, "#e5d4bd"),
  boulder([-116, -7, -232], [18, 17, 16], 1.6),
  boulder([-87, -5, -231], [29, 11, 19], -.2, "#ebd9bc"),
  boulder([-62, -4, -240], [19, 8, 14], 2.7),
  boulder([-28, -6, -241], [22, 11, 17], -1.7),
  boulder([23, -5, -236], [38, 15, 20], 1.4, "#e8d6bd"),
  boulder([35, -9, -248], [38, 27, 27], -1.2, "#e1cdb3"),
  boulder([53, -6, -254], [28, 10, 22], 2.5),
  boulder([108, -5, -249], [24, 12, 15], -.8),
  boulder([141, -4, -253], [25, 8, 17], 1.8),
];

/** A low, recessed ridge behind the open scan shells, so cracks reveal rock and never sky. */
export function headland() {
  const s = new Shape(), r = random(5);
  const skyline = [[-410, 14], [-340, 23], [-250, 28], [-185, 35], [-121, 46], [-81, 48], [-55, 57], [-22, 52],
    [12, 36], [63, 35], [117, 33], [169, 25], [226, 20], [295, 15], [382, 3], [411, -6]];
  const ink = { colour: rgb("#594e43"), tone: "stone" as const };
  const grasses = ["#77785e", "#888772", "#686e57"].map(rgb);
  for (let i = 0; i + 1 < skyline.length; i++) {
    const [a, h] = skyline[i], [b, k] = skyline[i + 1];
    s.quad([a, -11, -313], [b, -11, -313], [b, k, -329], [a, h, -329], ink, [0, 0, 1]);
    s.quad([a, h, -329], [b, k, -329], [b, k - 10, -367], [a, h - 7, -367],
      { colour: one(r, grasses), tone: "stone" }, [0, 1, 0]);
  }
  return s;
}

/** The temple sits on a rock-cut platform. Broken columns show the original roof line. */
export function temple(s: Shape, at: P) {
  const [x, y, z] = at;
  const stone = { colour: rgb("#d5c5a8"), tone: "stone" as const };
  for (let i = 0; i < 3; i++) s.box([x, y - 1.26 + i * .42, z], 16 - i * .8, .42, 8.5 - i * .7, 0, stone);
  for (const side of [-1, 1]) for (const dx of [-6, -3, 0, 3, 6]) {
    const p: P = [x + dx, y, z + side * 2.6], tall = dx > 0 ? (side === 1 ? 2.2 : 3.6) : 5.2;
    s.box(p, 1.17, .28, 1.17, 0, stone);
    s.tube([[p[0], y + .28, p[2]], [p[0], y + tall - .26, p[2]]], .44, .33, 8, stone);
    s.box([p[0], y + tall - .26, p[2]], 1.02, .26, .96, 0, stone);
  }
  for (const side of [-1, 1]) s.box([x - 3.2, y + 5.2, z + side * 2.6], 7.6, .75, 1.12, 0, stone);
  s.box([x - 6, y + 5.2, z], 1.2, .75, 5.5, 0, stone);
}

/** Wind-carved low scrub clings to shelves and the top edge. */
export function scrub(s: Shape, at: P, radius: number, r = random(13)) {
  const palette = ["#606749", "#777b55", "#6d7358", "#858266"].map(rgb);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + r(), d = between(r, .12, .64) * radius, w = between(r, .2, .44) * radius;
    const x = at[0] + Math.cos(a) * d, y = at[1], z = at[2] + Math.sin(a) * d;
    const p: P = [x + w * .3, y + w * .7, z - w * .15], colour = one(r, palette);
    s.tri([x - w, y, z + w * .25], [x + w, y, z + w * .44], p, { colour, tone: "none" }, [0, 0, 1]);
    s.tri([x + w, y, z + w * .44], [x + w * .52, y, z - w * .64], p, { colour, tone: "none" }, [1, 0, 0]);
  }
}
