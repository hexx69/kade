import { defineConfig } from "vite";
import { version } from "./package.json";

// Stamp the HTML and the uncached status file together. An old tab keeps
// its original stamp even when a new deployment has taken the domain.
const build = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || String(Date.now());
export default defineConfig({
  plugins: [{
    name: "kade-release",
    apply: "build",
    transformIndexHtml() {
      return [{tag:"meta",attrs:{name:"kade-version",content:version},injectTo:"head"},{tag:"meta",attrs:{name:"kade-build",content:build},injectTo:"head"}];
    },
    generateBundle() {
      this.emitFile({type:"asset",fileName:"version.json",source:JSON.stringify({build,version})});
    },
  }],
  build: { target: "esnext", chunkSizeWarningLimit: 5000 },
});
