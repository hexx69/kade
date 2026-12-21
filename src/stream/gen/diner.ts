// The landmark: a chrome-and-neon diner at the mouth of the alley. The building and its sign are the same in both eras;
// 2026 adds awning, litter and a phone box, 2226 turns the frontage into a shrine and puts towers over it.
import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, rgb } from "./builder.ts";
import type { Plot } from "./layout.ts";
import { faceFrame } from "./pal.ts";
import type { Rng } from "./rng.ts";

const CREAM = rgb(196, 184, 160), RED = rgb(170, 28, 34), TEAL = rgb(30, 110, 116), CHROME = rgb(190, 194, 200);
const PINK = rgb(249, 55, 40), CYAN = rgb(123, 156, 150), WARM = rgb(250, 203, 147);

/** Structure, interior and sign. Set b.era = BOTH before calling. */
export function dinerShell(b: ChunkBuilder, p: Plot): void {
  const { f, wd } = faceFrame(p, p.face);
  const hw = wd / 2, D = p.face === 0 || p.face === 2 ? p.z1 - p.z0 : p.x1 - p.x0;
  const H = 3.6;
  // Front: skirt below the glass, fascia above it, glass between.
  b.fbox(f, M.PAINTED_METAL, 0, 0.575, -0.1, wd - 0.4, 1.15, 0.2, TEAL);
  b.fbox(f, M.PAINTED_METAL, 0, 3.125, -0.1, wd - 0.4, 0.95, 0.2, CREAM);
  b.fbox(f, M.PAINTED_METAL, 0, 2.95, 0.03, wd - 0.2, 0.34, 0.06, RED);
  // The opaque built-in glass path can only draw the frame and a few reflection strips.
  // Keep the opening clear so the interior reads from across the avenue.
  b.fbox(f, M.GLASS, 0, 2.57, -.065, wd - .4, .12, .018, WARM);
  b.fbox(f, M.GLASS, 0, 1.23, -.08, wd - .4, .12, .026, WARM);
  for (let i = -3; i <= 3; i++) b.fbox(f, M.METAL, (i * (wd - 0.4)) / 7, 1.9, -0.05, 0.1, 1.5, 0.1, CHROME);
  // Entrance: a door set over the skirt and glass, with a handle.
  b.fbox(f, M.PAINTED_METAL, 2.6, .57, .05, 1.36, 1.12, .1, CHROME);
  for (const u of [1.93, 3.27]) b.fbox(f, M.METAL, u, 1.16, .045, .075, 2.32, .1, CHROME);
  b.fbox(f, M.METAL, 2.6, 2.33, .045, 1.39, .1, .10, CHROME);
  b.fbox(f, M.METAL, 3.16, 1.25, .12, .04, .28, .08, CHROME);
  // Side walls (the alley side, on the left seen from the street, has a long window) and back.
  const wall = (u: number, win: boolean): void => {
    if (!win) { b.fbox(f, M.PAINTED_METAL, u, H / 2, -D / 2, 0.2, H, D, CREAM); return; }
    b.fbox(f, M.PAINTED_METAL, u, H / 2, -0.75, 0.2, H, 1.5, CREAM);
    b.fbox(f, M.PAINTED_METAL, u, H / 2, -D + 0.75, 0.2, H, 1.5, CREAM);
    b.fbox(f, M.PAINTED_METAL, u, 0.575, -D / 2, 0.2, 1.15, D - 3, TEAL);
    b.fbox(f, M.PAINTED_METAL, u, 3.125, -D / 2, 0.2, 0.95, D - 3, CREAM);
    b.fbox(f, M.PAINTED_METAL, u, 1.9, -D / 2, .19, 1.5, D - 3, rgb(61, 67, 60));
  };
  wall(-hw + 0.1, p.alleyE);
  wall(hw - 0.1, false);
  b.fbox(f, M.PAINTED_METAL, 0, H / 2, -D + 0.1, wd - 0.4, H, 0.2, CREAM);
  b.fbox(f, M.CONCRETE, 0, 0.04, -D / 2, wd - 0.4, 0.08, D - 0.3, rgb(60, 60, 66));
  // Roof slab with a front overhang, a barrel roof and a neon edge.
  b.fbox(f, M.PAINTED_METAL, 0, 3.75, -D / 2 + 0.275, wd + 0.3, 0.3, D + 0.55, CREAM);
  b.put(MESH.CYLINDER, M.METAL, f.x(0, -D / 2), 3.9, f.z(0, -D / 2), 4.4, wd - 0.8, 4.4, CHROME, 0, f.yaw, 0, Math.PI / 2);
  b.fbox(f, M.METAL, 0, 3.78, .56, wd + .3, .075, .075, CHROME);
  b.fbox(f, M.NEON, 0, 3.0, 0.1, wd - 0.3, 0.05, 0.05, PINK, 3.0);
  // Interior seen through the glass: counter, stools, booths, ceiling lights.
  b.fbox(f, M.PAINTED_METAL, 0.6, 0.55, -4.0, wd - 5.5, 1.0, 0.9, CREAM);
  b.fbox(f, M.METAL, 0.6, 1.07, -4.0, wd - 5.4, 0.05, 1.0, CHROME);
  for (let i = 0; i < 7; i++) {
    const u = 0.6 - (wd - 7) / 2 + (i * (wd - 7)) / 6;
    b.fcyl(f, M.METAL, u, 0.35, -3.0, 0.08, 0.7, CHROME);
    b.fcyl(f, M.LEATHER, u, 0.74, -3.0, 0.4, 0.1, RED);
  }
  for (let i = 0; i < 3; i++) {
    const u = hw - 2.6 - i * 2.9;
    b.fbox(f, M.LEATHER, u, 0.5, -0.9, 1.6, 0.9, 0.5, RED);
    b.fbox(f, M.PAINTED_METAL, u, 0.75, -1.7, 1.0, 0.06, 0.8, CHROME);
    b.fbox(f, M.LEATHER, u, 0.5, -2.5, 1.6, 0.9, 0.5, RED);
  }
  for (const u of [-4.6, 0, 4.6]) {
    b.fcyl(f, M.METAL, u, 3.03, -2.6, .042, 1.10, rgb(69, 53, 41));
    b.fcyl(f, M.PAINTED_METAL, u, 2.47, -2.6, .49, .28, rgb(106, 79, 56));
    b.fsph(f, M.NEON, u, 2.32, -2.6, .25, WARM, 1.65);
  }
  b.fbox(f, M.BRICK, 0, 1.86, -D + .26, wd - .45, 3.45, .12, rgb(117, 78, 56));
  b.fbox(f, M.PAINTED_METAL, 0, 2.2, -D + .95, wd - 4, .08, 1.35, rgb(85, 69, 52));
  for (let i = 0; i < 9; i++) b.fcyl(f, M.METAL, -3.4 + i * .62, 2.33, -D + .64, .17, .18, rgb(149, 122, 83));
  for (const [u, z, y] of [[-2.1, -4.57, 1.65], [4.1, -2.28, 1.36]]) {
    b.put(MESH.TORSO, M.CLOTH, f.x(u, z), y - .39, f.z(u, z), .42, .59, .29, rgb(46, 50, 37), 0, f.yaw + .7);
    b.put(MESH.HEAD, M.SKIN, f.x(u - .04, z), y, f.z(u - .04, z), .16, .22, .20, rgb(121, 88, 67), 0, f.yaw + .7);
  }
  // The sign: board on posts, big pink letters, a cyan underline.
  b.fbox(f, M.SIGN, -2.9, 4.95, -0.3, 0.14, 2.2, 0.14, rgb(30, 30, 34));
  b.fbox(f, M.SIGN, 2.9, 4.95, -0.3, 0.14, 2.2, 0.14, rgb(30, 30, 34));
  b.fbox(f, M.METAL, 0, 7.15, -0.3, 8.0, 2.2, 0.15, rgb(18, 16, 22));
  b.ftext(f, "DINER", 0, 7.25, -0.14, 1.42, PINK, 3.1, .081);
  b.fbox(f, M.NEON, 0, 6.3, -0.14, 6.6, .052, .052, PINK, 2.4);
  // Lights: warm inside, pink and cyan from the sign. Present in both eras because the sign is.
  b.light(f.x(0, -2.5), 2.28, f.z(0, -2.5), 8, 1, .58, .31, 28);
  b.light(f.x(-4.6, -2.6), 2.30, f.z(-4.6, -2.6), 8, 1, .59, .33, 18);
  b.light(f.x(0, 2.5), 5.5, f.z(0, 2.5), 19, 1, .105, .066, 66, .065);
  b.light(f.x(2.0, .32), 2.27, f.z(2.0, .32), 8, 1, .60, .34, 15);
}

export function dinerPresent(b: ChunkBuilder, p: Plot): void {
  const { f, wd } = faceFrame(p, p.face);
  // Striped awning, window lettering, the stuff a street collects.
  for (let i = 0; i < 7; i++) {
    const u = ((i + .5) / 7 - .5) * (wd - 1);
    b.fbox(f, M.CLOTH, u, 3.2, 0.9, (wd - 1) / 7 - .005, 0.05, 1.6, i % 2 ? CREAM : RED, 0, 0, 0.3);
  }
  b.ftext(f, "OPEN", -3.6, 1.23, -0.2, 0.34, rgb(255, 40, 40), 5, 0.04);
  b.ftext(f, "EAT", 4.9, 1.23, -0.2, 0.34, CYAN, 5, 0.04);
  // Phone box at the corner, with its own light panel.
  const pu = wd / 2 + 2.2, pv = 0.62;
  b.fbox(f, M.PAINTED_METAL, pu, 1.15, pv, 0.95, 2.3, 0.95, RED);
  b.fbox(f, M.GLASS, pu, 1.2, pv + 0.49, 0.7, 1.7, 0.03, rgb(200, 230, 240), 1.2);
  b.fbox(f, M.PAINTED_METAL, pu, 2.38, pv, 1.05, 0.12, 1.05, RED);
  b.colBox(f.x(pu, pv), 1.15, f.z(pu, pv), 0.5, 1.15, 0.5, f.yaw);
  b.light(f.x(pu, pv + 0.5), 1.8, f.z(pu, pv + 0.5), 4, 0.8, 0.95, 1, 5);
  // Newspaper stand, bins, bags by the door.
  const nu = -wd / 2 - 1.8;
  b.fbox(f, M.PAINTED_METAL, nu, 0.55, 0.62, 1.0, 1.1, 0.6, rgb(30, 70, 120));
  b.fbox(f, M.PAINTED_METAL, nu, 1.15, 0.55, 1.1, 0.06, 0.8, rgb(30, 70, 120), 0, 0, -0.25);
  b.fbox(f, M.CLOTH, nu, 0.85, 0.94, 1.0, 0.3, 0.03, rgb(200, 200, 190), 0.4);
  b.colBox(f.x(nu, 0.62), 0.6, f.z(nu, 0.62), 0.55, 0.6, 0.35, f.yaw);

}

export function dinerFuture(b: ChunkBuilder, p: Plot, rng: Rng): void {
  const { f, wd } = faceFrame(p, p.face);
  const GOLD = rgb(255, 190, 80);
  // A raised apron in front, edged with lantern posts: the diner is kept, not used.
  b.fbox(f, M.FACADE_FUTURE, 0, .055, .83, wd + 1.5, .11, 1.66, rgb(40, 44, 52), 0.3);
  b.colBox(f.x(0, .83), .055, f.z(0, .83), (wd + 1.5) / 2, .055, .83, f.yaw);
  for (let i = 0; i < 24; i++) {
    const u = (wd + 2) * ((i + .5) / 24 - .5);
    b.fsph(f, M.NEON, u, .115, 1.67, .09, i % 5 === 1 ? PINK : GOLD, i % 7 === 0 ? .2 : 2.1);
  }
  for (let i = 0; i < 8; i++) {
    const u = -wd / 2 - 1.2 + (i * (wd + 2.4)) / 7;
    b.fcyl(f, M.METAL, u, 0.7, 1.23, 0.12, 0.9, rgb(30, 30, 34));
    b.fsph(f, M.NEON, u, 1.19, 1.23, .28, GOLD, 4.5);
    b.colCyl(f.x(u, 1.23), .62, f.z(u, 1.23), .12, .62);
    b.fbox(f, M.METAL, u, 2.93, .42, .105, 2.85, .35, rgb(108, 105, 95));
    b.fbox(f, M.METAL, u, 4.28, .22, .105, .29, .72, rgb(122, 115, 105), 0, 0, -.23);
  }
  // Offering table, candles, incense.
  b.fbox(f, M.METAL, 0, 0.5, 0.65, 1.8, 0.7, 0.8, rgb(30, 30, 34));
  b.colBox(f.x(0, 0.65), 0.5, f.z(0, 0.65), 0.9, 0.5, 0.4, f.yaw);
  for (let i = 0; i < 9; i++) b.fcyl(f, M.NEON, -0.7 + i * 0.175, 0.92, 0.65 + ((i % 3) - 1) * 0.2, 0.06, 0.14, GOLD, 4);
  b.fcyl(f, M.METAL, 0.9, 1.0, 0.65, 0.2, 0.2, rgb(150, 110, 50));
  b.light(f.x(0, 0.8), 1.4, f.z(0, 0.8), 6, 1, 0.65, 0.25, 12, 0.5);
  // Banners hanging from the roof slab, and a string of lanterns across the front.
  for (const u of [-wd / 2 + 1, wd / 2 - 1]) b.fbox(f, M.CLOTH, u, 1.9, 0.8, 0.9, 3.6, 0.04, rgb(140, 20, 30), 0.5);
  b.cable(f.x(-wd / 2, 0.7), 4.8, f.z(-wd / 2, 0.7), f.x(wd / 2, 0.7), 4.8, f.z(wd / 2, 0.7), 0.7, 6, 0.03, rgb(60, 50, 30));
  for (let i = 1; i < 12; i++) {
    const t = i / 12, u = -wd / 2 + wd * t;
    b.fsph(f, M.NEON, u, 4.8 - 0.7 * 4 * t * (1 - t) - 0.14, 0.7, 0.2, i % 3 === 0 ? rgb(255, 80, 60) : GOLD, 4);
  }
  // An amber plaque hangs by the apron.
  b.fbox(f, M.METAL, wd / 2 + 2.8, 1.15, .8, .92, 2.3, .32, rgb(46, 44, 39));
  b.ftext(f, "KEEP", wd / 2 + 2.8, 1.74, .98, .20, GOLD, 1.25, .027);
  b.light(f.x(wd / 2 + 3.2, 0.8), 2.5, f.z(wd / 2 + 3.2, 0.8), 7, 1, 0.75, 0.35, 14, 0.2);
  b.colCyl(f.x(wd / 2 + 3.2, 0.8), 0.9, f.z(wd / 2 + 3.2, 0.8), 0.65, 0.9);
  void rng;
}
