export default {
  publicDir: false,
  build: {
    rollupOptions: { input: process.env.KADE_LAB_ENTRY },
  },
};
