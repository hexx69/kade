import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const lab = fileURLToPath(new URL("../../../lab", import.meta.url));
export default defineConfig({
  root: lab,
  base: "./",
  build: {
    outDir: "../.cache/hound",
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL("../../../lab/hound.html", import.meta.url)),
    },
  },
});
