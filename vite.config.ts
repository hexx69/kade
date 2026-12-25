import { packPoses } from "./scripts/poses.ts";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { build as viteBuild, defineConfig, type Plugin } from "vite";
import { version } from "./package.json";

// Stamp the HTML and the uncached status file together. An old tab keeps
// its original stamp even when a new deployment has taken the domain.
const build = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || String(Date.now());
let poses:{fileName:string;source:Buffer};
const revisions: Record<string,string> = {};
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
    return [{tag:"script",attrs:{type:"application/json",id:"kade-files"},children:JSON.stringify(files),injectTo:"body-prepend"}];
  } },
};
const kadePage:Plugin = {
  name: "kade-page",
  apply: "build",
  async closeBundle() {
    const {outDir} = this.environment.config.build;
    await viteBuild({configFile:false, logLevel:"warn", plugins:[kadeFiles],
      build:{target:"esnext", chunkSizeWarningLimit:5000, outDir, emptyOutDir:false, copyPublicDir:false, rollupOptions:{input:"kade.html"}}});
  },
};
export default defineConfig({

  plugins: [kadePage, {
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
  build: { target: "esnext", chunkSizeWarningLimit: 5000 },
});
