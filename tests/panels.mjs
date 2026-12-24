import assert from "node:assert/strict";
import { readPanel, csvPanel } from "../src/reports/panel.js";
import { normalize, measurementsOf } from "../src/biomarkers.js";
import { buildPlan, assess } from "../src/planner.js";
import { route } from "../aws/api/index.js";
import { normalizeRecipe } from "../aws/api/recipes.js";
import { sampleWeather, parseReportCSV } from "../src/services.js";
const profile = { diet: "Veg", goal: "General health" },
  days = sampleWeather();
const parse = (...lines) =>
  readPanel(lines.map((text) => ({ text, source: "PDF.js" })));
const panel = (...lines) =>
  measurementsOf(parse(...lines).fields.map((f) => f.value));
const one = panel("Vitamin D (25-OH) 14 ng/mL");
assert.deepEqual(one, { "Vitamin D": { unit: "ng/mL", value: 14 } });
assert.equal(assess(one).byName.TSH, "Missing");
const plan = buildPlan(profile, one, days);
assert.equal(plan.length, 7);
assert(!JSON.stringify(plan).includes("Glucose in range"));
assert(plan[0].meals[3].influences.includes("Vitamin D"));
assert.equal(buildPlan(profile, { wellness: true }, days).length, 7);
assert.equal(buildPlan(profile, {}, days).length, 0);
assert.equal(
  buildPlan(profile, [null, 14, null, null, null, null], days).length,
  7,
);
assert.equal(assess({ LDL: { unit: "mmol/L", value: 3 } }).complete, false);
assert.equal(assess({ ...one, wellness: true }).complete, false);
assert.equal(parse("Hb 9 mmol/L").fields[0].value, null);
assert.equal(parse("Hb 7 g/dL", "Hb 12 g/dL").fields[0].value, null);
assert.equal(csvPanel("test,value,unit\nLDL,88,mg/dL").fields[3].value, 88);
assert.equal(parse("Unlisted marker 4 mg/dL").unknown.length, 1);
const lipids = panel("HDL 50 mg/dL", "LDL 95 mg/dL", "Triglycerides 90 mg/dL");
assert.equal(Object.keys(lipids).length, 3);
assert.equal(panel("HbA1c 5.4 %").HbA1c.value, 5.4);
const docs = (a, b, date = "2025-02-03") => ({
  reports: [
    { date: "2025-01-01", measurements: a },
    { date, measurements: b },
  ],
});
assert.equal(normalize(docs(one, lipids)).numbers[3], 95);
const severe = panel("Haemoglobin 7 g/dL"),
  other = panel("Hb 14 g/dL");
assert.deepEqual(assess(severe).serious, [0]);
assert.equal(assess(docs(severe, other, "2025-01-01")).complete, false);
assert.deepEqual(buildPlan(profile, docs(severe, other), days), []);
const api = async (values, confirmed = true) =>
  route(
    {
      rawPath: "/plan",
      requestContext: { http: { method: "POST" } },
      body: JSON.stringify({ values, profile, days, confirmed }),
    },
    {},
  );
assert.equal((await api(one, false)).statusCode, 400);
assert.deepEqual(
  JSON.parse((await api(one)).body).plan,
  JSON.parse(JSON.stringify(plan)),
);
assert.equal(
  JSON.parse((await api(docs(severe, other))).body).suppressed,
  true,
);
assert.equal((await api(docs(severe, other, "2025-01-01"))).statusCode, 400);
assert.deepEqual(
  normalizeRecipe(
    {
      data: {
        recipe: {
          Recipe_id: "1",
          Recipe_title: "Test",
          ingredients: ["Carrot"],
        },
        instructions: [{ steps: ["Wash", "Slice"] }],
      },
    },
    "1",
  ).steps,
  ["Wash", "Slice"],
);
console.log(
  "PASS partial, combined and conflicting reports, units, wellness, safety and nested instructions",
);

assert.deepEqual(parseReportCSV("test,value,unit\nLDL,88,mg/dL"), [
  null,
  null,
  null,
  88,
  null,
  null,
]);
assert.equal(parse("Vitamin D 26 ng/mL").unknown.length, 1);
