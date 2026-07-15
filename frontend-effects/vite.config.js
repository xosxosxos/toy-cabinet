import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  define: {
    "process.env.NODE_ENV": JSON.stringify("production")
  },
  build: {
    outDir: resolve(import.meta.dirname, "../static/dist"),
    emptyOutDir: true,
    lib: {
      entry: resolve(import.meta.dirname, "src/main.jsx"),
      formats: ["es"],
      fileName: () => "stellar-scene.js"
    },
    rollupOptions: {
      output: {
        assetFileNames: "stellar-scene.[ext]"
      }
    }
  }
});
