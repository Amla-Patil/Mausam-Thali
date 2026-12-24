// Emit an additional, portable single-file build for double-click demos.
const fs = require("node:fs");
const read = (file) => fs.readFileSync("dist-fixtures/" + file, "utf8");
const html = read("index.html")
  .replace(
    /<link [^>]*href="\.\/([^"]+\.css)"[^>]*>/g,
    (_, name) => "<style>" + read(name) + "</style>",
  )
  .replace(
    /<script [^>]*src="\.\/([^"]+\.js)"[^>]*><\/script>/g,
    (_, name) =>
      '<script type="module">' +
      read(name).replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
if (
  html.includes('src="./assets/') ||
  !html.includes("<style>") ||
  html.length < 100000
)
  throw Error("Unexpected Vite build. Check the HTML asset links.");
async function writeOffline() {
  // Module workers on a file: origin can fail even when their URL is a blob.
  // Keep PDF.js on a dedicated thread by compiling only its portable worker to a classic script.
  const { transformWithEsbuild } = await import("vite");
  const worker = read("report-assets/pdf.worker.mjs");
  const { code } = await transformWithEsbuild(worker, "pdf.worker.mjs", {
    loader: "js",
    format: "iife",
    target: "esnext",
    define: { "import.meta.url": "self.location.href" },
    banner:
      worker.slice(0, worker.indexOf("*/") + 2) +
      "\n// PDF.js worker converted to a classic script for offline use.",
  });
  const assets = fs
    .readdirSync("dist-fixtures/report-assets")
    .map((name) => {
      const data = (
        name === "pdf.worker.mjs"
          ? Buffer.from(code)
          : fs.readFileSync("dist-fixtures/report-assets/" + name)
      ).toString("base64");
      return (
        '<script type="application/octet-stream" id="report-' +
        name +
        '">' +
        data +
        "</script>"
      );
    })
    .join("");
  fs.writeFileSync(
    "Mausam-Thali-Offline.html",
    html.replace("</body>", assets + "</body>"),
  );
}
writeOffline().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
