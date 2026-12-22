// Cuts the strip around the horizon out of a 16k Radiance .hdr and writes it as a plain picture: stored = (light / 8) ^ (1 / 2.2).
// The strip runs from 46 % to 71 % of the height: buildings at eye level and the ground from about 2 m outwards. Usage: node band.mjs in.hdr out.jpg
import { readFileSync, writeFileSync, unlinkSync } from "node:fs"; import { execFileSync } from "node:child_process";
const [, , src, out] = process.argv, b = readFileSync(src); let p = b.indexOf("\n\n") + 2; const e = b.indexOf(10, p), [, H, W] = b.subarray(p, e).toString().match(/-Y (\d+) \+X (\d+)/).map(Number); p = e + 1;
const y0 = Math.round(H * .46), n = 2048, px = Buffer.alloc(W * n * 3), row = new Uint8Array(W * 4), lut = new Uint8Array(65536); for (let i = 0; i < 65536; i++) lut[i] = Math.round(255 * Math.pow(i / 65535, 1 / 2.2));
for (let y = 0; y < y0 + n; y++) { p += 4; for (let c = 0; c < 4; c++) { let x = c * W; const end = x + W; while (x < end) { let k = b[p++]; if (k > 128) { k -= 128; row.fill(b[p++], x, x + k); } else { row.set(b.subarray(p, p + k), x); p += k; } x += k; } }
  if (y < y0) continue; let o = (y - y0) * W * 3; for (let x = 0; x < W; x++) { const f = Math.pow(2, row[x + W * 3] - 136) / 8 * 65535; for (let c = 0; c < 3; c++) px[o++] = lut[Math.min(65535, Math.round(row[x + W * c] * f))]; } }
writeFileSync(out + ".raw", px); execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${n}`, "-i", out + ".raw", "-q:v", "2", "-pix_fmt", "yuvj444p", out]); unlinkSync(out + ".raw"); console.log(W, H, y0 / H, n / H);
