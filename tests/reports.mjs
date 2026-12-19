import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parseMarkers, pdfLines } from "../src/reports/markers.js";
import { ocrLines, readDocument } from "../src/reports/local.js";
import { cloudClient } from "../src/reports/cloud.js";
import { identify, maxBytes, pageLimit } from "../aws/reports/limits.js";
import { handle } from "../aws/reports/route.js";
import { route } from "../aws/api/index.js";
import { sampleWeather } from "../src/services.js";

// A small, fictional, text-only PDF with a real cross-reference table.
function fixture() {
  const stream = "BT /F1 12 Tf 50 700 Td (Haemoglobin 13.7 gm/dL 12-16) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((s, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + s + "\nendobj\n";
  });
  return new TextEncoder().encode(
    pdf +
      xref +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      pdf.length +
      "\n%%EOF",
  );
}
const bytes = fixture();
identify(bytes, "pdf");
const task = getDocument({
  data: bytes.slice(),
  verbosity: 0,
  useSystemFonts: false,
  isEvalSupported: false,
});
try {
  const pdf = await task.promise;
  const page = await pdf.getPage(1);
  const [hb] = parseMarkers(pdfLines((await page.getTextContent()).items, 1));
  assert.equal(hb.value, 13.7);
  assert.equal(hb.rows[0].range, "12-16");
} finally {
  await task.destroy();
}
const parse = (...lines) =>
  parseMarkers(lines.map((text) => ({ text, source: "fictional" })));
const results = parse(
  "Hb 135 g/L",
  "Vitamin D (25-OH) 24.2 ng/mL",
  "Serum Vit. B-12 345 ng/L",
  "LDL-C (Direct) 98 mg/dl <100",
  "Blood Sugar (Fasting) 94.6 mg/dL",
  "TSH (CLIA) 2.35 µIU/mL",
);
const values = results.map((f) => f.value);
assert.deepEqual(values, [13.5, 24.2, 345, 98, 94.6, 2.35]);
assert.equal(parse("25(OH)D 23.5 ng/mL")[1].value, 23.5);
assert.equal(results[3].rows[0].range, "<100");
for (const name of ["FBS", "FPG", "Fasting plasma glucose", "Glucose, Fasting"])
  assert.equal(parse(name + " 90 mg/dL")[4].value, 90);
for (const label of [
  "HbA1c 6.4 %",
  "Total cholesterol 150 mg/dL",
  "RBS 97 mg/dL",
  "Random blood glucose 100 mg/dL",
  "Vitamin D 22 ng/mL",
  "1,25 dihydroxy vitamin D 18 ng/mL",
  "25 OH Vitamin D3 30 ng/mL",
  "TSH 0.4 - 4.5 mIU/L",
  "LDL < 100 mg/dL",
  "Reference range Hb 12 g/dL",
  "Hb 12 g/dL 14 g/dL",
  "Hb -2 g/dL",
  "Hb 12",
  "Hb 12,5 g/dL",
  "TSH 2.5 mmol/L",
])
  assert.ok(
    parse(label).every((x) => x.value === null),
    label,
  );
assert.equal(parse("TSH 2.0 mIU/L", "TSH 3.0 mIU/L")[5].value, null);
assert.match(parse("FBS 5.1 mmol/L")[4].warning, /Unsupported/);
assert.ok(parse("LDL 80 mg/dL")[0].warning);
const fakeLine = (text, x0, confidence) => ({
  text,
  confidence,
  bbox: { x0, y0: 30, y1: 45 },
});
const ocr = ocrLines(
  {
    blocks: [
      {
        paragraphs: [
          { lines: [fakeLine("2.5 mIU/L", 120, 81), fakeLine("TSH", 0, 99)] },
        ],
      },
    ],
  },
  2,
);
assert.equal(parseMarkers(ocr)[5].value, 2.5);
assert.equal(parseMarkers(ocr)[5].rows[0].confidence, 81);
for (const kind of ["jpg", "png", "pdf"])
  assert.throws(() => identify(new Uint8Array(50), kind));
assert.throws(() => identify(bytes, "jpg"));
assert.throws(() => identify(new Uint8Array(maxBytes + 1), "pdf"));
assert.throws(() => pageLimit(11));
const local = {
  mode: "text",
  stage() {},
  signal: new AbortController().signal,
};
await assert.rejects(readDocument(new File(["bad"], "example.pdf"), local));
await assert.rejects(
  readDocument(new File(["not a report"], "example.csv"), local),
);
const csv =
  "test,value,unit\nHemoglobin,13,g/dL\nVitamin D,25,ng/mL\nVitamin B12,310,pg/mL\nLDL,90,mg/dL\nFasting glucose,91,mg/dL\nTSH,2,mIU/L";
assert.equal(
  (await readDocument(new File([csv], "local.csv"), local)).fields[0].value,
  13,
);
const request = {
  values,
  profile: { diet: "Veg", goal: "General health" },
  days: sampleWeather(),
};
const plan = (body) =>
  route(
    {
      rawPath: "/plan",
      requestContext: { http: { method: "POST" } },
      body: JSON.stringify(body),
    },
    {},
  );
assert.equal((await plan(request)).statusCode, 400);
const stopped = await plan({
  ...request,
  confirmed: true,
  values: [7, ...values.slice(1)],
  options: { ranges: values.map(() => [0, 9999]) },
});
assert.equal(JSON.parse(stopped.body).suppressed, true);

const records = new Map();
const io = {
  sign: async () => "https://fixture.invalid",
  create: (k, r) => records.set(k, r),
  read: (k) => records.get(k),
  remove: (k) => records.delete(k),
  bytes: async () => bytes,
  pages: async () => 2,
  start: async () => "mock-job",
  attach: (k, job) => {
    records.get(k).job = job;
  },
  poll: async (job, token) => ({
    JobStatus: "SUCCEEDED",
    DocumentMetadata: { Pages: 2 },
    NextToken: token ? undefined : "next",
    Blocks: [
      {
        BlockType: "LINE",
        Text: "Hb 13 g/dL",
        Geometry: { BoundingBox: { Left: 0, Top: 0, Height: 1 } },
        Page: token ? 2 : 1,
      },
    ],
  }),
};
const event = (sub, method, path, body) => ({
  rawPath: "/reports" + path,
  requestContext: {
    http: { method },
    authorizer: {
      jwt: { claims: { sub, iss: "fixture", scope: "reports:process" } },
    },
  },
  body: JSON.stringify(body),
});
const consent = {
  consent: true,
  kind: "pdf",
  size: bytes.length,
  checksum: "A".repeat(43) + "=",
};
const create = event("owner", "POST", "", consent);
assert.equal((await handle(create, io)).statusCode, 404);
assert.equal(
  (await handle(event(null, "POST", "", consent), io, true)).statusCode,
  401,
);
assert.equal(
  (
    await handle(
      event("owner", "POST", "", { ...consent, consent: false }),
      io,
      true,
    )
  ).statusCode,
  403,
);
const id = "/" + JSON.parse((await handle(create, io, true)).body).id;
for (const method of ["GET", "DELETE", "POST"])
  assert.equal(
    (
      await handle(
        event("other", method, id + (method === "POST" ? "/start" : "")),
        io,
        true,
      )
    ).statusCode,
    404,
  );
const start = event("owner", "POST", id + "/start");
assert.equal(
  (await handle(start, { ...io, pages: async () => 11 }, true)).statusCode,
  422,
);
assert.equal((await handle(start, io, true)).statusCode, 202);
const status = event("owner", "GET", id);
assert.equal(
  (
    await handle(
      status,
      { ...io, poll: async () => ({ JobStatus: "IN_PROGRESS" }) },
      true,
    )
  ).statusCode,
  202,
);
assert.equal(
  (
    await handle(
      status,
      { ...io, poll: async () => ({ JobStatus: "FAILED" }) },
      true,
    )
  ).statusCode,
  502,
);
assert.equal(JSON.parse((await handle(status, io, true)).body).lines.length, 2);
assert.equal(
  (await handle(event("owner", "DELETE", id), io, true)).statusCode,
  200,
);
assert.equal((await handle(status, io, true)).statusCode, 404);
let attempts = 0;
const cloud = cloudClient(
  "https://fixture.invalid",
  async () => "fixture",
  async () => {
    attempts++;
    throw Error("offline");
  },
);
await assert.rejects(
  cloud.run(new File([bytes], "fixture.pdf"), "pdf", {
    ...local,
    consent: false,
  }),
);
assert.equal(attempts, 0);
await assert.rejects(
  cloud.run(new File([bytes], "fixture.pdf"), "pdf", {
    ...local,
    consent: true,
  }),
);
assert.equal(attempts, 1);
assert.equal(
  (await readDocument(new File([csv], "local.csv"), local)).source,
  "CSV",
);
console.log(
  "PASS fictional reports, units, OCR, ranges, confirmation, isolation and offline fallback",
);
