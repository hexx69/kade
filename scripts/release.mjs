// Builds a clean release folder: only the packs in the manifest, no debug pages, headers included.
//   node scripts/release.mjs <outDir>
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const out = process.argv[2]; if (!out) throw new Error("usage: release.mjs <outDir>");
execFileSync("pnpm", ["-s", "check"], { stdio: "inherit" });
execFileSync("pnpm", ["exec", "vite", "build", "--outDir", out, "--emptyOutDir"], { stdio: "ignore" });
const manifest = JSON.parse(readFileSync(join(out, "packs/index.json"), "utf8"));
const live = new Set(manifest.packs.map((p) => p.url.split("/").pop()));
let removed = 0;
for (const f of readdirSync(join(out, "packs"))) if (f.endsWith(".kpk") && !live.has(f)) { rmSync(join(out, "packs", f)); removed++; }
for (const f of live) statSync(join(out, "packs", f)); // throws if the manifest names a missing pack
const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
writeFileSync(join(out, "vercel.json"), JSON.stringify({ $schema: vercel.$schema, headers: [...vercel.headers,
  { source: "/packs/(.*).kpk", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  { source: "/packs/index.json", headers: [{ key: "Cache-Control", value: "no-cache" }] }] }, null, 2));
const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : [statSync(join(d, e.name)).size]);
console.log(`${out}: ${(size(out) / 1e6).toFixed(1)} MB, largest file ${(Math.max(...files(out)) / 1e6).toFixed(1)} MB, removed ${removed} old packs`);
