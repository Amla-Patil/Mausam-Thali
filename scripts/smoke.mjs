import assert from "node:assert/strict";
import { validPlan } from "../src/planning/history.js";
import { getWeather } from "../src/services.js";
const [, , base, stack, ai] = process.argv;
assert(["template", "planning-cloud"].includes(stack));
const prefix = stack === "template" ? "/planning" : "";
const profile = { diet: "Veg", goal: "General health", city: "Pune" };
const values = [14, 30, 650, 70, 90, 3];
async function post(path, data) {
  const start = performance.now();
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, path + " failed: HTTP " + response.status);
  console.log(path, Math.round(performance.now() - start), "ms");
  return response.json();
}
let days;
for (const city of ["Pune", "Mumbai", "Delhi"]) {
  const forecast = await getWeather(base, fetch, Date.now(), city);
  assert(
    forecast.source === "Open-Meteo" && !forecast.stale,
    city + " fresh weather unavailable",
  );
  console.log(
    city,
    forecast.fetchedAt,
    "AQI coverage",
    forecast.days[0].hours.filter((h) => Number.isFinite(h.aqi)).length,
    "/24",
  );
  if (city === "Pune")
    days = forecast.days.map((d) => ({ ...d, ...d.hours[10] }));
}
const plan = await post(prefix + "/plan", {
  confirmed: true,
  profile,
  values,
  days,
});
assert(!plan.suppressed && validPlan(plan, profile));
console.log("Validated 28 meals. Seasonal source:", plan.seasonal?.source);
const swap = await post(prefix + "/plan/substitute", {
  food: "Spinach",
  pantry: ["Carrot"],
  profile: { diet: "Veg" },
  safety: { safetyBlocked: false, blockedFoods: [] },
  city: "Pune",
});
assert(Object.hasOwn(swap, "substitute"));
if (ai === "true")
  assert.equal(
    plan.seasonal?.source,
    "nova-2-lite",
    "Check Bedrock access and logs. Fallback is not model evidence.",
  );
