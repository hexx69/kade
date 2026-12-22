import { defineConfig } from "vite";
export default defineConfig({ publicDir: false, build: { target: "esnext", chunkSizeWarningLimit: 4000, rollupOptions: { input: process.env.PAGE ?? "yard.html" } } });
