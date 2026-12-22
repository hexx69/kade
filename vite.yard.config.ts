import { defineConfig } from "vite";
export default defineConfig({ publicDir: false, build: { target: "esnext", chunkSizeWarningLimit: 4000, rollupOptions: { input: "yard.html" } } });
