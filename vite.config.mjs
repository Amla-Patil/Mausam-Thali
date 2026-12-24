import { checkHostingApproval } from "./scripts/hosting-approval.mjs";
import reportAssets from "./scripts/report-assets.mjs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode, command }) => {
  if (command === "build") checkHostingApproval(process.env, mode);
  return {
    publicDir: mode === "fixtures" ? "public" : false,
    base: "./",
    plugins: [
      react(),
      reportAssets(),
      {
        name: "isolated-fixtures",
        transformIndexHtml: {
          order: "pre",
          handler(html) {
            return mode === "fixtures"
              ? html.replace("/src/consumer/main.jsx", "/src/main.jsx")
              : html;
          },
        },
      },
    ],
    build: {
      outDir: mode === "fixtures" ? "dist-fixtures" : "dist",
      assetsInlineLimit: 100000,
      modulePreload: false,
      cssCodeSplit: false,
    },
  };
});
