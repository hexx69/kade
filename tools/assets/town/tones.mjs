// Bakes the town's ink tone map: one 1024 px tile, three materials in three channels.
//   R dressed stone and paving, G old plaster, B weathered wood. White is bare stone, black is a deep joint.
// Run from the repository root: node tools/assets/town/tones.mjs   (needs ffmpeg and cwebp)
// Sources are the project's own tone maps in lab/public and one CC0 Poly Haven photograph; see docs/ASSETS.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const SIZE = 1024, CACHE = ".cache/town/ph", OUT = "src/kade/assets/tones.webp";
mkdirSync(CACHE, { recursive: true });
const PLANKS = `${CACHE}/weathered_planks_diff_1k.jpg`;
if (!existsSync(PLANKS)) {
  const response = await fetch("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/weathered_planks/weathered_planks_diff_1k.jpg", { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw Error(`Poly Haven answered ${response.status}`);
  writeFileSync(PLANKS, Buffer.from(await response.arrayBuffer()));
}

const gray = (file) => Float32Array.from(execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${SIZE}:${SIZE}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 26 }), (v) => v / 255);
const map = (name) => gray(`lab/public/${name}.webp`);
const grain = map("pave-grain"), chisel = map("wall-chisel"), pits = map("floor"), plaster = map("stone"), rain = map("wall-weathered"), planks = gray(PLANKS);

/** Value noise that repeats every tile, so the masks tile like the drawings. */
function noise(cells, seed) {
  let s = seed;
  const grid = Array.from({ length: cells * cells }, () => (s = (s * 48271) % 2147483647) / 2147483647);
  const at = (x, y) => grid[((y % cells) + cells) % cells * cells + ((x % cells) + cells) % cells];
  return (x, y) => {
    const gx = x / SIZE * cells, gy = y / SIZE * cells, ix = Math.floor(gx), iy = Math.floor(gy);
    const fx = gx - ix, fy = gy - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * u, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * u;
    return a + (b - a) * v;
  };
}
/** Ragged patches: three sizes of noise, so no edge is a smooth blob. */
const ragged = (cells, seed) => { const a = noise(cells, seed), b = noise(cells * 4, seed + 1), c = noise(cells * 13, seed + 2); return (x, y) => a(x, y) * .6 + b(x, y) * .28 + c(x, y) * .12; };
const patch = ragged(5, 11), patch2 = ragged(7, 23), wear = ragged(12, 37);
/** Local mean, wrapped, for turning a photograph into strokes. */
function blur(src, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < SIZE; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[y * SIZE + ((x + SIZE) % SIZE)];
    for (let x = 0; x < SIZE; x++) { tmp[y * SIZE + x] = sum / n; sum += src[y * SIZE + (x + r + 1) % SIZE] - src[y * SIZE + (x - r + SIZE) % SIZE]; }
  }
  for (let x = 0; x < SIZE; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[((y + SIZE) % SIZE) * SIZE + x];
    for (let y = 0; y < SIZE; y++) { out[y * SIZE + x] = sum / n; sum += tmp[((y + r + 1) % SIZE) * SIZE + x] - tmp[((y - r + SIZE) % SIZE) * SIZE + x]; }
  }
  return out;
}
const mean = blur(planks, 14);

const rgb = Buffer.alloc(SIZE * SIZE * 3);
const sum = [0, 0, 0];
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const i = y * SIZE + x, p = patch(x, y), q = patch2(x, y), w = wear(x, y);
  // Stone: mostly bare, with engraved passages, chisel dashes and a few black pits.
  let stone = .96;
  if (p > .64) stone = .86;
  if (grain[i] < .72 && q > .42) stone = Math.min(stone, .50);
  if (chisel[i] < .62 && p < .50) stone = Math.min(stone, .46);
  if (pits[i] < .30 && w > .50) stone = Math.min(stone, pits[i] < .14 ? .04 : .40);
  // Plaster: two flat tones, chips with black edges and rain running down.
  let lime = q > .66 ? .88 : .97;
  if (plaster[i] < .60) lime = .74;
  if (plaster[i] < .22) lime = .16;
  if (rain[i] < .66 && p > .50) lime = Math.min(lime, .60);
  // Wood: the planks' own grain and splits, along u.
  // The planks stand upright in the photograph; turned, their grain runs along u.
  const t = x * SIZE + y, d = planks[t] - mean[t];
  let wood = w > .62 ? .80 : .93;
  if (d < -.035) wood = .52;
  if (d < -.085) wood = .10;
  const tones = [stone, lime, wood];
  for (let c = 0; c < 3; c++) { rgb[i * 3 + c] = Math.round(tones[c] * 255); sum[c] += tones[c]; }
}
writeFileSync(`${CACHE}/tones.ppm`, Buffer.concat([Buffer.from(`P6\n${SIZE} ${SIZE}\n255\n`), rgb]));
execFileSync("cwebp", ["-quiet", "-lossless", "-exact", `${CACHE}/tones.ppm`, "-o", OUT]);
console.log("average tone", sum.map((v) => (v / SIZE / SIZE).toFixed(3)).join(" "), "->", OUT);
