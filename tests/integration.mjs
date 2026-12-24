import assert from "node:assert/strict";
import { registry, validDate, todayIST, blank } from "../src/biomarkers.js";
import { series } from "../src/history.js";
import { assess, buildPlan } from "../src/planner.js";
import { sampleWeather } from "../src/services.js";
import { readPanel, csvPanel, reconstruct } from "../src/reports/panel.js";
import {
  pageReview,
  reviewComplete,
  coverageReady,
} from "../src/reports/document.js";
import { cleanupQueue, auditCleanup, uploadCleanup } from "../src/cleanup.js";
import { route } from "../aws/api/index.js";
import { cloudClient } from "../src/reports/cloud.js";
assert.equal(registry.length, 47);
assert.equal(registry.filter((r) => r.interpreted).length, 6);
for (const [i, { name, unit }] of registry.entries()) {
  const csv = csvPanel("test,value,unit\n" + name + ",13," + unit);
  assert.equal(csv.fields[i].value, 13, name);
  const fields = readPanel([
    { text: (name === "Vitamin D" ? "25-OH Vitamin D" : name) + " 13 " + unit },
  ]).fields;
  assert.equal(fields[i].value, 13, name);
}
const source = "Tesseract.js";
const line = (text, y = 0, page = 1) => ({
  text,
  page,
  x: 10,
  y,
  height: 10,
  source,
});
for (const suffix of ["%", " /kg", "µ"]) {
  const field = readPanel([line("Hemoglobin 7 g/dL" + suffix)]).fields[0];
  assert.equal(field.value, null);
  assert.equal(field.rows.length, 1);
}
const data = (...lines) => ({
  pages: [
    { page: 1, source },
    { page: 2, source },
  ],
  source,
  lines,
});
const partial = pageReview(data(line("TSH 2 mIU/L")));
assert.equal(partial.pages[1].status, "unresolved");
const read = (r) => r.fields.map((f) => f.value);
assert(!reviewComplete(partial, read(partial), {}));
assert(!coverageReady([]));
const mixed = pageReview(
  data(line("TSH 2 mIU/L"), line("Hemoglobin 7", 5, 2), line("g/dL", 24, 2)),
);
assert(reviewComplete(mixed, read(mixed), {}));
assert.equal(read(mixed)[0], 7);
assert.deepEqual(assess(read(mixed).slice(0, 6)).serious, [0]);
for (const b of [
  line("7 g/dL", 15, 2),
  line("7 g/dL", 88),
  line("Hb 7 g/dL", 15),
  line("12-16 g/dL", 15),
  { ...line("7 g/dL", 10), x: 500 },
]) {
  assert.equal(reconstruct([line("Hb"), b]).length, 2);
}
assert.equal(
  readPanel([line("Fasting Blood"), line("Glucose 94 mg/dL", 20)]).fields[4]
    .value,
  94,
);
const alt = registry.findIndex((x) => x.name === "ALT");
assert.equal(readPanel([line("ALT 12 U/L 20 U/L")]).fields[alt].value, null);
assert.equal(readPanel([line("ALT 12 U/L 10-40")]).fields[alt].value, 12);
const invalid = pageReview(
  data(line("TSH 2 mIU/L"), line("LDL 4 mmol/L", 1, 2), line("Glucose (F) 50")),
);
assert.equal(invalid.unknown.length, 1);
const numbers = read(invalid);
assert(!reviewComplete(invalid, numbers, {}));
numbers[3] = 90;
const checks = { "unknown-0": true, "edit-3": 90 };
assert(!reviewComplete(invalid, numbers, { "unknown-0": true }));
assert(reviewComplete(invalid, numbers, checks));
numbers[3] = 89;
assert(!reviewComplete(invalid, numbers, checks));
const now = Date.parse("2025-03-01T19:01:00Z");
assert.equal(todayIST(now), "2025-03-02");
assert(validDate("2025-03-02", now));
for (const d of ["2025-02-29", "2025-03-03", "2025-3-1", ""])
  assert(!validDate(d, now));
const profile = { goal: "General health", diet: "Veg" },
  days = sampleWeather();
const values = {
  reports: [
    { date: "9999-12-31", measurements: { TSH: { value: 2, unit: "mIU/L" } } },
  ],
};
assert.deepEqual(buildPlan(profile, values, days), []);
assert.equal(
  (
    await route(
      {
        rawPath: "/plan",
        requestContext: { http: { method: "POST" } },
        body: JSON.stringify({ confirmed: true, profile, values, days }),
      },
      {},
    )
  ).statusCode,
  400,
);
const row = (day, value, unit = "mg/dL") => ({
  date: "2025-01-0" + day,
  confirmed: true,
  measurements: value == null ? {} : { LDL: { unit, value } },
});
const points = series(
  [row(4, 85), row(2, null), row(3, 1, "mmol/L"), row(1, 90)],
  ["LDL", "mg/dL"],
);
assert.equal(points[3].difference, 5);
assert.equal(points[3].previousDate, "2025-01-01");
assert.equal(points[1].difference, null);
assert.equal(
  series([row(1, 90), row(1, 91), row(2, 92)], ["LDL", "mg/dL"])[2].difference,
  null,
);
const states = [],
  queue = cleanupQueue((s) => states.push(s));
let logs = 0,
  uploads = 0;
const pending = { id: "test", running: Promise.resolve() };
await queue.add(
  auditCleanup({ token: "test-session" }, async () => ({
    deleted: ++logs > 1,
  })),
  uploadCleanup(pending, async () => {
    uploads++;
  }),
);
assert.equal(states.at(-1), "failed");
await queue.retry();
assert.equal(states.at(-1), "done");
assert.equal(logs, 2);
assert.equal(uploads, 1);
assert.equal(pending.id, null);
const mock = cloudClient(
  "https://fixture.invalid",
  async () => "fixture",
  async (url, opts) => {
    const json = (data) => ({ ok: true, json: async () => data });
    if (opts.method === "PUT") return json({});
    if (opts.method === "DELETE") return json({ deleted: true });
    if (url.endsWith("/reports"))
      return json({
        id: "00000000-0000-4000-8000-000000000000",
        upload: "https://example.s3.ap-south-1.amazonaws.com/fixture",
      });
    if (url.endsWith("/start")) return json({});
    return json({
      status: "complete",
      pageCount: 2,
      lines: [{ ...line("TSH 2 mIU/L") }],
    });
  },
);
const cloud = await mock.run(
  new File(["fictional file content"], "test.pdf"),
  "pdf",
  {
    pageCount: 2,
    signal: new AbortController().signal,
    stage() {},
    onTicket() {},
    consent: true,
  },
);
assert(!coverageReady(pageReview(cloud).pages));
console.log(
  "PASS registry, mixed pages, wrapped rows, ambiguous units, dates, history, cleanup retries and mock cloud coverage",
);
