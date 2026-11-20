import { defineConfig } from "vite";

export default defineConfig({
  base: "/player/",
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: "dist",
  },
});
