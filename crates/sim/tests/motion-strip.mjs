// Render the native harness CSV as front and side motion strips without a graphics dependency.
import { readFileSync, writeFileSync } from "node:fs";
import { BONE } from "../../../src/shared/contract.ts";

const [input, output, selection] = process.argv.slice(2);
if (!(input && output)) throw new Error("Usage: node motion-strip.mjs motion.csv motion.svg");
const phases = new Map();
for (const line of readFileSync(input, "utf8").trim().split("\n")) {
  const [phase, tick, yaw, ...fields] = line.split(",");
  if (selection && !new RegExp(selection).test(phase)) continue;
  const parts = Array.from({ length: BONE.COUNT }, (_, i) => fields.slice(i * 3, i * 3 + 3).map(Number));
  if (!phases.has(phase)) phases.set(phase, []);
  phases.get(phase).push({ tick: Number(tick), yaw: Number(yaw), parts });
}

const parent = [0, 0, 1, 1, 1, 3, 4, 5, 6, 0, 0, 9, 10, 11, 12];
const width = 1150;
const frameWidth = 123;
const row = 122;
const height = Math.max(width, row * phases.size * 2);
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  '<rect width="100%" height="100%" fill="#15222b"/>',
  '<g font-family="Helvetica,sans-serif" font-size="12" fill="#cedce4">',
];
let band = 0;
for (const [label, frames] of phases) {
  const heading = frames[0].yaw;
  for (const front of [false, true]) {
    const from = band++ * row;
    const ground = from + 104;
    const axis = front ? [Math.cos(heading), -Math.sin(heading)] : [-Math.sin(heading), -Math.cos(heading)];
    svg.push(
      `<rect x="0" y="${from}" width="100%" height="${row - 1}" fill="#1d303d"/>`,
      `<text x="12" y="${from + 25}" font-size="16">${label}</text>`,
      `<text x="12" y="${from + 45}">${front ? "Front" : "Side"}</text>`,
      `<path d="M105 ${ground} H${width - 8}" stroke="#607d8f"/>`,
    );
    const subset = frames.slice(0, 8);
    for (let f = 0; f < subset.length; f++) {
      const { parts, tick } = subset[f];
      const pelvis = parts[BONE.PELVIS];
      const x0 = 153 + f * frameWidth;
      const xy = parts.map(([x, y, z]) => [x0 + ((x - pelvis[0]) * axis[0] + (z - pelvis[2]) * axis[1]) * 48, ground - y * 48]);
      for (let b = 1; b < BONE.COUNT; b++) {
        const [x, y] = xy[b];
        const [px, py] = xy[parent[b]];
        const color = [BONE.UARM_L, BONE.LARM_L, BONE.HAND_L, BONE.ULEG_L, BONE.LLEG_L, BONE.FOOT_L].includes(b)
          ? "#ffba6e" : "#8fd0ec";
        svg.push(`<path d="M${px} ${py}L${x} ${y}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`);
      }
      for (const [b, [x, y]] of xy.entries()) {
        const size = b === BONE.HEAD ? 4.5 : b === BONE.PELVIS ? 3 : 1.8;
        svg.push(`<circle cx="${x}" cy="${y}" r="${size}" fill="#f0ece2"/>`);
      }
      svg.push(`<text x="${x0}" y="${ground + 13}" text-anchor="middle">${Math.round(tick * 1000 / 60)} ms</text>`);
    }
  }
}
svg.push("</g></svg>");
writeFileSync(output, svg.join("\n"));
