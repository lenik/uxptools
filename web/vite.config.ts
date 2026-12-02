import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // relative asset URLs — required for Electron loadFile / file://
  base: "./",
  server: {
    port: 4499,
    proxy: { "/api": "http://127.0.0.1:2499" },
  },
  preview: {
    port: 4499,
  },
  build: { outDir: "dist" },
});
