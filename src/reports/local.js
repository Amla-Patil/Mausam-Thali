import {
  identify,
  maxBytes,
  mime,
  pageLimit,
} from "../../aws/reports/limits.js";
import { pdfLines, visualLines } from "./markers.js";
import { parseReportCSV } from "../services.js";
import { labs } from "../data.js";

// The portable build embeds these public runtimes as inert base64. Decode only on demand.
const urls = new Map();
function decode(inline) {
  return Uint8Array.fromBase64
    ? Uint8Array.fromBase64(inline.textContent)
    : Uint8Array.from(atob(inline.textContent), (x) => x.charCodeAt(0));
}
function asset(name) {
  const inline = document.getElementById("report-" + name);
  if (!inline) return new URL("./report-assets/" + name, document.baseURI).href;
  if (!urls.has(name)) {
    // A file: worker cannot fetch a blob created by the parent document.
    if (name === "core.js")
      return "data:text/javascript;base64," + inline.textContent + "#" + name;
    const parts = [decode(inline)];
    urls.set(
      name,
      URL.createObjectURL(new Blob(parts, { type: "text/javascript" })),
    );
  }
  return urls.get(name);
}
async function tesseract(signal, progress) {
  if (!window.Tesseract)
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = asset("tesseract.js");
      script.onload = resolve;
      script.onerror = () => reject(Error());
      document.head.append(script);
    });
  // Tesseract appends /eng.traineddata.gz. A fragment preserves the exact asset URL.
  const language = document.getElementById("report-english.bin");
  signal.throwIfAborted();
  let failed;
  const startupError = new Promise((_, reject) => {
    failed = () => reject(Error());
  });
  const worker = await Promise.race([
    startupError,
    window.Tesseract.createWorker("eng", 1, {
      corePath: asset("core.js"),
      langPath:
        (language
          ? "data:application/octet-stream;base64," + language.textContent
          : asset("english.bin")) + "#eng",
      workerPath: asset("worker.js"),
      workerBlobURL: false,
      cacheMethod: "none",
      errorHandler: failed,
      logger: (m) => {
        if (m.status === "recognizing text")
          progress(Math.round(m.progress * 100));
      },
    }),
  ]);
  if (signal.aborted) {
    await worker.terminate();
    signal.throwIfAborted();
  }
  return worker;
}
export function ocrLines(data, page) {
  const lines =
    data.blocks?.flatMap((b) => b.paragraphs.flatMap((p) => p.lines)) ?? [];
  if (!lines.length)
    return data.text
      .split(/\r?\n/)
      .map((text) => ({ text, page, source: "Tesseract.js" }));
  return visualLines(
    lines.map((l) => ({
      text: l.text,
      confidence: l.confidence,
      x: l.bbox.x0,
      y: l.bbox.y0,
      height: l.bbox.y1 - l.bbox.y0,
    })),
    "Tesseract.js",
    page,
  );
}
export async function readDocument(file, { mode, signal, stage, cloud }) {
  const kind = file.name
    .split(".")
    .at(-1)
    .toLowerCase()
    .replace(/^jpeg$/, "jpg");
  if (
    !file.name.includes(".") ||
    !file.size ||
    file.size > maxBytes ||
    (!Object.hasOwn(mime, kind) && kind !== "csv")
  )
    throw Error();
  if (kind === "csv") {
    if (file.size > 16384) throw Error();
    const text = await file.text();
    signal.throwIfAborted();
    const values = parseReportCSV(text);
    return {
      fields: values.map((value, i) => ({
        value,
        rows:
          value === null
            ? []
            : [
                {
                  raw: String(value),
                  text: text.split(/\r?\n/).find((l) =>
                    l
                      .trim()
                      .toLowerCase()
                      .startsWith(labs[i][0].toLowerCase() + ","),
                  ),
                  unit: labs[i][1],
                  source: "CSV",
                },
              ],
      })),
      source: "CSV",
    };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  identify(bytes, kind);
  let job, ocr, port;
  const cleanup = () => {
    ocr?.terminate();
    if (job) {
      const closed = job.destroy().catch(() => {});
      if (!signal.aborted) {
        closed.finally(() => port?.terminate());
        return;
      }
    }
    port?.terminate();
  };
  signal.addEventListener("abort", cleanup, { once: true });
  try {
    stage("Extracting text");
    let pdf;
    if (kind === "pdf") {
      const lib = await import(/* @vite-ignore */ asset("pdf.mjs"));
      signal.throwIfAborted();
      const path = asset("pdf.worker.mjs");
      lib.GlobalWorkerOptions.workerSrc = path;
      port = new Worker(path, {
        type: document.getElementById("report-pdf.worker.mjs")
          ? "classic"
          : "module",
      });
      const worker = lib.PDFWorker.create({ port, verbosity: 0 });
      job = lib.getDocument({
        worker,
        data: bytes,
        isEvalSupported: false,
        disableFontFace: true,
        verbosity: 0,
        maxImageSize: 20000000,
        useWasm: false,
      });
      pdf = await Promise.race([
        job.promise,
        new Promise((_, reject) =>
          port.addEventListener("error", () => reject(Error()), { once: true }),
        ),
      ]);
      pageLimit(pdf.numPages);
    }
    signal.throwIfAborted();
    if (mode === "cloud") return await cloud(file, kind);
    if (kind !== "pdf" && mode !== "ocr") throw Error();
    const lines = [];
    const count = pdf?.numPages ?? 1;
    for (let n = 1; n <= count; n++) {
      signal.throwIfAborted();
      stage("Extracting text · page " + n + " of " + count);
      const page = await pdf?.getPage(n);
      const items =
        page && mode !== "ocr" ? (await page.getTextContent()).items : [];
      if (items.length > 20000) throw Error();
      const digital = pdfLines(items, n);
      if (mode !== "ocr" && digital.some((l) => l.text.trim())) {
        lines.push(...digital);
        continue;
      }
      if (mode !== "ocr") continue;
      const progress = (p) =>
        stage(
          "Extracting text · local OCR · page " +
            n +
            " of " +
            count +
            " · " +
            p +
            "%",
        );
      progress(0);
      ocr ??= await tesseract(signal, progress);
      signal.throwIfAborted();
      let image = file;
      if (page) {
        const size = page.getViewport({ scale: 1 });
        const scale = Math.min(
          2.5,
          Math.sqrt(5000000 / (size.width * size.height)),
          4096 / Math.max(size.width, size.height),
        );
        const viewport = page.getViewport({ scale });
        image = document.createElement("canvas");
        image.width = Math.ceil(viewport.width);
        image.height = Math.ceil(viewport.height);
        await page.render({ canvas: image, viewport }).promise;
      }
      signal.throwIfAborted();
      const result = await ocr.recognize(
        image,
        {},
        { blocks: true, text: true },
      );
      lines.push(...ocrLines(result.data, n));
      page?.cleanup();
    }
    return { lines, source: mode === "ocr" ? "Tesseract.js" : "PDF.js" };
  } finally {
    signal.removeEventListener("abort", cleanup);
    if (!signal.aborted) cleanup();
  }
}
