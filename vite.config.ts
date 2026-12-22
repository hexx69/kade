import { defineConfig } from "vite";
// The page and everything it loads is static. public/city is made by tools/ship.mjs.
export default defineConfig({ build: { target: "esnext", chunkSizeWarningLimit: 5000 } });
