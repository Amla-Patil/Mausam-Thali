import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const resolve = createRequire(import.meta.url).resolve;
// Fixed allowlist. No report data or dynamic paths enter the asset server.
const files = {
  "pdf-license.txt": "pdfjs-dist/LICENSE",
  "ocr-license.txt": "tesseract.js/LICENSE.md",
  "core-license.txt": "tesseract.js-core/LICENSE",
  "tesseract.min.js.LICENSE.txt":
    "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
  "worker.min.js.LICENSE.txt": "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "pdf.mjs": "pdfjs-dist/build/pdf.mjs",
  "pdf.worker.mjs": "pdfjs-dist/build/pdf.worker.mjs",
  "tesseract.js": "tesseract.js/dist/tesseract.min.js",
  "worker.js": "tesseract.js/dist/worker.min.js",
  "core.js": "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "english.bin": "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
};
export default function reportAssets() {
  return {
    name: "local-report-assets",
    configureServer(server) {
      server.middlewares.use("/report-assets", (req, res, next) => {
        const name = req.url.slice(1);
        if (!Object.hasOwn(files, name)) return next();
        res.setHeader(
          "Content-Type",
          name.endsWith(".bin")
            ? "application/octet-stream"
            : name.endsWith(".txt")
              ? "text/plain"
              : "text/javascript",
        );
        res.end(readFileSync(resolve(files[name])));
      });
    },
    generateBundle() {
      for (const [name, path] of Object.entries(files))
        this.emitFile({
          type: "asset",
          fileName: "report-assets/" + name,
          source: readFileSync(resolve(path)),
        });
    },
  };
}
