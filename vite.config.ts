import { packPoses } from "./scripts/poses.ts";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { build as viteBuild, defineConfig, type Plugin } from "vite";
import manifest from "./package.json" with { type: "json" };

const { version } = manifest;
// Stamp the HTML and the uncached status file together. An old tab keeps
// its original stamp even when a new deployment has taken the domain.
const build = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || String(Date.now());
let poses:{fileName:string;source:Buffer};
const revisions: Record<string,string> = {};
// Rapier's package carries its program as 4 MB of text inside the script. Loading the same program as a file
// is a quarter smaller, compiles while it downloads and stays cached when only the game's code changes.
const physicsFile:Plugin = {
  name: "physics-file",
  enforce: "pre",
  transform(code, id) {
    if (!/rapier3d-compat\/dist\/rapier\.mjs$/.test(id.split("?")[0])) return;
    const inlined = /\w+\.toByteArray\("[A-Za-z0-9+/=]{2000,}"\)\.buffer/;
    if (!inlined.test(code)) throw Error("Rapier no longer inlines its program this way: check physicsFile in vite.config.ts");
    return { code: 'import physicsURL from "./rapier_wasm3d_bg.wasm?url";\n' + code.replace(inlined, "physicsURL"), map: null };
  },
};
// A build with an oversized script fails here, not on somebody's slow connection.
const CHUNK_LIMIT = 1_000_000;
const chunkLimit:Plugin = {
  name: "chunk-limit",
  apply: "build",
  generateBundle(_, bundle) {
    for (const item of Object.values(bundle)) if (item.type === "chunk") {
      const size = Buffer.byteLength(item.code);
      if (size > CHUNK_LIMIT) this.error(`${item.fileName} is ${Math.round(size / 1000)} kB, the limit is ${CHUNK_LIMIT / 1000} kB. Move data into files or split the code.`);
    }
  },
};
const split = { codeSplitting: { groups: [
  { name: "three", test: /node_modules[\\/].*three[\\/]/, maxSize: 600_000 },
  { name: "rapier", test: /rapier3d-compat/ },
] } };
// kade.html (the new game) is built in a second pass, so the city's files stay exactly as they were.
// Its loader counts megabytes, so the page is told which files make up the game.
const kadeFiles:Plugin = {
  name: "kade-files",
  transformIndexHtml: { order: "post", handler(_, context) {
    const bundle = context.bundle!, entry = context.chunk!.fileName, seen = new Set<string>();
    const add = (name:string) => {
      const item = bundle[name];
      if (seen.has(name) || item?.type !== "chunk") return;
      seen.add(name);
      for (const next of [...item.imports, ...item.dynamicImports]) add(next);
    };
    add(entry);
    const files = [...seen].filter((name) => name !== entry)
      .map((name) => ["/" + name, Buffer.byteLength((bundle[name] as {code:string}).code)]);
    for (const item of Object.values(bundle)) if (item.type === "asset" && /rapier.*\.wasm$/.test(item.fileName))
      files.push(["/" + item.fileName, item.source.length]);
    return [{tag:"script",attrs:{type:"application/json",id:"kade-files"},children:JSON.stringify(files),injectTo:"body-prepend"}];
  } },
};
const kadePage:Plugin = {
  name: "kade-page",
  apply: "build",
  async closeBundle() {
    const {outDir} = this.environment.config.build;
    await viteBuild({configFile:false, logLevel:"warn", plugins:[physicsFile, chunkLimit, kadeFiles],
      build:{target:"esnext", chunkSizeWarningLimit:1000, outDir, emptyOutDir:false, copyPublicDir:false, rolldownOptions:{input:"kade.html", output:split}}});
  },
};
export default defineConfig({

  plugins: [physicsFile, chunkLimit, kadePage, {
    name: "kade-release",
    apply: "build",
    async config() {
      const data=await packPoses();
      const id=createHash("sha256").update(data).digest("hex").slice(0,20);
      poses={fileName:"assets/poses-"+id+".bin",source:data};
      for (const file of readdirSync("public/city", {recursive:true}).sort()) {
        if (!/\.(glb|ktx2|webp|wasm)$/.test(file)) continue;
        const url = "/city/" + file.replaceAll("\\","/");
        revisions[url] = createHash("sha256").update(readFileSync("public"+url)).digest("hex").slice(0,24);
      }
      return {define:{__KADE_POSES__:JSON.stringify("/"+poses.fileName),__KADE_CITY__:JSON.stringify(revisions)}};
    },
    transformIndexHtml() {
      return [{tag:"meta",attrs:{name:"kade-version",content:version},injectTo:"head"},{tag:"meta",attrs:{name:"kade-build",content:build},injectTo:"head"}];
    },
    generateBundle() {
      this.emitFile({type:"asset",...poses});
      this.emitFile({type:"asset",fileName:"city-worker.js",source:
        "const revisions="+JSON.stringify(revisions)+";\n"+readFileSync("src/city-worker.js","utf8")});
      this.emitFile({type:"asset",fileName:"version.json",source:JSON.stringify({build,version})});
    },
  }],
  build: { target: "esnext", chunkSizeWarningLimit: 1000 },
});
