import assert from "node:assert/strict";
import { buildPlan, assess } from "../src/planner.js";
import { sampleWeather, parseReportCSV } from "../src/services.js";
import {
  parseMarkers,
  reviewReady,
  otherFindings,
} from "../src/reports/markers.js";
import { readDocument } from "../src/reports/local.js";
import { snapshot } from "../src/history.js";
import { route } from "../aws/api/index.js";
const days = sampleWeather(),
  profile = { diet: "Veg", goal: "General health" };
const request = (values, confirmed = true) =>
  route(
    {
      rawPath: "/plan",
      requestContext: { http: { method: "POST" } },
      body: JSON.stringify({ confirmed, days, profile, values }),
    },
    {},
  );
const good = [14, 24, 400, 90, 92, 2.3],
  stops = [7, 130, 72, 190, 200, 15];
for (let mask = 0; mask < 64; mask++) {
  const v = good.map((x, i) => (mask & (1 << i) ? x : null));
  const result = assess(v);
  assert.equal(result.ready, mask !== 0);
  assert.equal(result.complete, mask === 63);
  const plan = buildPlan(profile, v, days);
  assert.equal(plan.length, mask ? 7 : 0);
  const response = await request(v);
  assert.equal(response.statusCode, mask ? 200 : 400);
  if (mask)
    assert.deepEqual(
      JSON.parse(response.body).plan,
      JSON.parse(JSON.stringify(plan)),
    );
}
for (const [i, stop] of stops.entries()) {
  const v = good.map((_, j) => (i === j ? stop : null));
  assert.deepEqual(assess(v).serious, [i]);
  assert.equal(buildPlan(profile, v, days).length, 0);
  assert.equal(JSON.parse((await request(v)).body).suppressed, true);
}
const csv = "test,value,unit\nVitamin D,23,ng/mL";
const one = parseReportCSV(csv);
assert.deepEqual(one, [null, 23, null, null, null, null]);
assert.equal((await request(one, false)).statusCode, 400);
assert.equal((await request([14, -1, null, null, null, null])).statusCode, 400);
assert.throws(() => parseReportCSV(csv + "\nVitamin D,24,ng/mL"));
assert.throws(() => parseReportCSV(csv.replace("ng/mL", "mg/dL")));
const { fields } = await readDocument(new File([csv], "test.csv"), {
  mode: "text",
  signal: new AbortController().signal,
  stage() {},
});
assert.deepEqual(
  fields.map((f) => f.rows.length),
  [0, 1, 0, 0, 0, 0],
);
assert.deepEqual(
  Object.keys(
    snapshot({ confirmed: true, numbers: one, importer: {} }, "2026-01-01")
      .measurements,
  ),
  ["Vitamin D"],
);
const mixed = parseMarkers([
  { text: "25-OH Vitamin D 23 ng/mL" },
  { text: "LDL 4.2 mmol/L" },
]);
assert.deepEqual(
  mixed.map((f) => f.value),
  one,
);
assert.equal(reviewReady(mixed, one), false);
assert.equal(reviewReady(mixed, [null, 23, null, 90, null, null]), true);
const lipids = [
  "HDL 51 mg/dL",
  "Triglycerides 100 mg/dL",
  "LDL 90 mg/dL",
  "Patient ID 999",
].map((text) => ({ page: 1, text }));
assert.deepEqual(otherFindings(lipids), lipids.slice(0, 2));
assert.equal(parseMarkers(lipids)[3].value, 90);
console.log("PASS · 64 report subsets, safety stops, CSV, history and review");
