import { packPoses } from "./scripts/poses.ts";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import { version } from "./package.json";

// Stamp the HTML and the uncached status file together. An old tab keeps
// its original stamp even when a new deployment has taken the domain.
const build = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || String(Date.now());
let poses:{fileName:string;source:Buffer};
const revisions: Record<string,string> = {};
export default defineConfig({

  plugins: [{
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
