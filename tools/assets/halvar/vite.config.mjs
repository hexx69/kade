export default {
  cacheDir: "tmp/vite-cache",
  server: {
    hmr: false,
    watch: { ignored: ["**/pictures/**", "**/tmp/**", "**/out/**"] },
  },
};
