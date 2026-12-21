import { defineConfig } from "vite";

// SharedArrayBuffer needs these two headers; vercel.json sends the same ones in production.
const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };

export default defineConfig({
  server: { headers },
  preview: { headers },
  worker: { format: "es" },
  build: { target: "esnext" },
});
