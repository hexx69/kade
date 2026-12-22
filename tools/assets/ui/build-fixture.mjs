import { build } from "vite";
import { copyFileSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const out = process.argv[2];
if (!out) throw new Error("Pass an absolute output directory");
const fixture = join(root, "kade-ui-fixture.html");
const index = readFileSync(join(root, "index.html"), "utf8");
const module = /<script type="module">[\s\S]*?<\/script>/;
const html = index.replace(module, '<script type="module" src="/tools/assets/ui/fixture.ts"></script>');
writeFileSync(fixture, html, {flag:"wx"});
try {
  await build({
    root, publicDir: false, logLevel: "warn",
    build: { outDir: out, emptyOutDir: true, rolldownOptions: { input: fixture } },
  });
  writeFileSync(join(out, "no-webgpu.html"), index.replace('<script type="module">', '<script>Object.defineProperty(navigator, "gpu", {value:undefined})</script><script type="module">'));
  writeFileSync(join(out, "first-paint.html"), html.replace(/<script[\s\S]*?<\/script>/g, ""));
  writeFileSync(join(out, "failed-module.html"), index.replace(module, '<script type="module" src="/missing-world.js"></script>'));
  copyFileSync(join(root, "public/load.jpg"), join(out, "fixture-city.jpg"));
  copyFileSync(join(root, "public/credits.html"), join(out, "credits.html"));
} finally {
  unlinkSync(fixture);
}
console.log(relative(root, out));
