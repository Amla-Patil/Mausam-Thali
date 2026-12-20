import assert from "node:assert/strict";
import { registry } from "../src/biomarkers.js";
import { readPanel } from "../src/reports/panel.js";
import { getWeather, sampleWeather } from "../src/services.js";
import { shoppingList } from "../src/planning/shoppingQuantities.js";
import { validPlan } from "../src/planning/history.js";
import { classifyWeather } from "../src/planner.js";
import { dateAt } from "../aws/weather/provider.mjs";
import { sceneFor } from "../src/conditions.js";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

import { activeMinutes } from "../src/planning/prep.js";
const now = Date.parse("2026-12-20T08:00:00Z");
const days = sampleWeather().map((d, i) => ({
  ...d,
  date: dateAt(now, i),
  code: 0,
}));
const payload = {
  city: "Mumbai",
  days,
  scale: "US AQI",
  fetchedAt: new Date(now).toISOString(),
};
const read = (patch) =>
  getWeather(
    "https://example.invalid",
    async (url) => {
      assert.equal(url, "https://example.invalid/weather?city=mumbai");
      return { ok: true, json: async () => ({ ...payload, ...patch }) };
    },
    now,
    "Mumbai",
  );
assert.equal((await read({})).source, "Open-Meteo");
assert.equal((await read({ city: "Delhi" })).source, "Sample");
assert.equal(
  (await read({ fetchedAt: new Date(now - 10800001).toISOString() })).source,
  "Sample",
);
assert(classifyWeather((await read({ stale: true })).days[0]).inside);
assert.equal(sceneFor({ ...days[0], rainfall: 1 }, "15:30").theme, "rain");
console.log("PASS city identity, freshness, stale exercise and precipitation");

const handler = process.argv[2] || "aws/plan/index.js";
const { route } = await import(pathToFileURL(resolve(handler)));
process.env.PLANNING_AI = "false";
const profile = { city: "Mumbai", goal: "General health", diet: "Veg" };
const post = async (path, body) => {
  const res = await route({
    rawPath: path,
    requestContext: { http: { method: "POST" } },
    body: JSON.stringify(body),
  });
  assert.equal(res.statusCode, 200);
  return JSON.parse(res.body);
};
for (const prefix of ["", "/planning"]) {
  const result = await post(prefix + "/plan", {
    confirmed: true,
    profile,
    days,
    values: [14, 30, 650, 70, 90, 3],
  });
  assert(validPlan(result.plan, profile));
  assert.equal(result.seasonal.source, "fallback-rules");
  const swap = await post(prefix + "/plan/substitute", {
    food: "Spinach",
    pantry: ["Carrot"],
    profile: { diet: "Veg" },
    safety: { safetyBlocked: false, blockedFoods: [] },
    city: "Pune",
  });
  assert.equal(swap.source, "rules");
  const list = (household) =>
    shoppingList(result.plan, { household }).groups.flatMap((g) => g.items);
  const single = list(1);
  list(3).forEach((x, i) => assert.equal(x.grams, 3 * single[i].grams));
  assert.throws(() => list(0));
  const quick = await post(prefix + "/plan", {
    confirmed: true,
    profile,
    days,
    values: [14, 30, 650, 70, 90, 3],
    options: { activeMinutes: 10 },
  });
  assert(validPlan(quick.plan, profile));
  const totalMinutes = (week) =>
    week.plan
      .flatMap((day) => day.meals)
      .reduce((sum, m) => sum + activeMinutes(m), 0);
  assert(totalMinutes(quick) < totalMinutes(result));
  const saved = shoppingList(result.plan, {
    household: 1,
    leftovers: { "0-Breakfast": 1 },
  });
  assert(saved.total < shoppingList(result.plan).total);
  assert.throws(() =>
    shoppingList(result.plan, { leftovers: { "0-Breakfast": 2 } }),
  );
}
console.log(
  "PASS both SAM route layouts, rules-only mode, household quantities",
);

// One isolated fictional line per marker, plus negative controls. No patient data.
let tp = 0,
  fp = 0,
  fn = 0;
for (const [i, entry] of registry.entries()) {
  const label = entry.name === "Vitamin D" ? "25-OH Vitamin D" : entry.name;
  const fields = (text) =>
    readPanel([{ text, page: 1, source: "fixture" }]).fields;
  const line = fields(label + " 12 " + entry.unit);
  if (line[i].value === 12) tp++;
  else fn++;
  fp += line.filter((field, j) => j !== i && field.value != null).length;
  for (const input of [label + " 12", label + " 12 unsupported"]) {
    fp += fields(input).filter((f) => f.value != null).length;
  }
}
console.log({ tp, fp, fn });
assert.equal(fp, 0);
assert.equal(fn, 0);
