import reportAssets from "./scripts/report-assets.mjs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: "./",
  plugins: [react(), reportAssets()],
  build: {
    assetsInlineLimit: 100000,
    modulePreload: false,
    cssCodeSplit: false,
  },
});
