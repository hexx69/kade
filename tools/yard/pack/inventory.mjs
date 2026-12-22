import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (file) => readFileSync(file, "utf8");
function files(root, dir, pattern) {
  return readdirSync(join(root, dir), { recursive: true })
    .filter((name) => pattern.test(name) && statSync(join(root, dir, name)).isFile())
    .map((name) => join(dir, name));
}

export function inventory(root, sources = "src/world") {
  const catalog = read(join(sources, "catalog.ts"));
  const city = read(join(sources, "city.ts"));
  const shed = read(join(sources, "shed.ts"));
  const surfaces = read(join(sources, "surfaces.ts"));
  const specs = JSON.parse(read(join(root, "garage/specs.json")));
  const index = JSON.parse(read(join(root, "melt/index.json")));
  const models = new Set([
    ...files(root, "buildings", /^[^/]+\.glb$/),
    ...files(root, "melt", /\.glb$/),
    "people/motions.glb",
  ]);
  // Some catalog pieces have not been melted yet. Keep their load paths available.
  for (const [, original] of catalog.matchAll(/"((?:kit|models)\/[^"]+\.(?:glb|gltf))"/g)) {
    if (!models.has("melt/" + original.replace(/\.gltf$/, ".glb"))) models.add(original);
  }

  const citySurfaces = new Set(Array.from(city.matchAll(/\.floor\("([^"]+)"/g), ([, name]) => name));
  const shedSurfaces = new Set(Array.from(shed.matchAll(/\b(?:surface|set)\("([^"]+)"/g), ([, name]) => name));
  const loose = new Set(Array.from(surfaces.matchAll(/"((?:tex)\/[^"]+\.jpg)"/g), ([, path]) => path));
  for (const name of citySurfaces) {
    for (const file of ["diff.jpg", "nor-1k.jpg", "arm-1k.jpg"]) loose.add(`tex/${name}/${file}`);
  }
  for (const name of shedSurfaces) {
    for (const file of ["diff-1k.jpg", "nor-1k.jpg", "arm-1k.jpg"]) loose.add(`tex/${name}/${file}`);
  }
  const stacks = Object.entries(index).flatMap(([group, stack]) => [
    { group, size: stack.size, layers: stack.layers, files: stack.files, srgb: true },
    ...(stack.normals ? [{ group: group + "-n", size: stack.size, layers: stack.layers, files: stack.normals, srgb: false }] : []),
  ]);
  return {
    models: [...models].sort(),
    missing: [...new Set(Object.values(specs).map(({ file }) => "melt/garage/" + file)
      .filter((file) => !existsSync(join(root, file))))].sort(),
    pictures: [
      ...loose,
      ...files(root, "buildings/tex", /\.(?:jpg|jpeg|png|webp)$/i),
      ...files(root, "kit/relief", /\.(?:jpg|jpeg|png|webp)$/i),
    ].sort(),
    stacks,
    metadata: [
      ...files(root, "buildings", /\.json$/),
      ...files(root, "kit", /\.json$/),
      ...files(root, "garage", /\.json$/),
      "melt/index.json",
      ...files(root, "people", /\.(?:json|md)$/),
      ...(readdirSync(root).includes("credits.html") ? ["credits.html"] : []),
    ].sort(),
  };
}
