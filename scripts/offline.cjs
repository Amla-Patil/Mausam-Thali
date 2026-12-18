// Emit an additional, portable single-file build for double-click demos.
const fs = require("node:fs");
const read = (file) => fs.readFileSync("dist/" + file, "utf8");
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
fs.writeFileSync("Mausam-Thali-Offline.html", html);
