import assert from "node:assert/strict";
import {
  evaluateHealth,
  eligible,
  recipeConflict,
  duplicates,
  validHealth,
  identity,
} from "../src/healthSafety.js";
import { buildPlan, assess } from "../src/planner.js";
import { foods } from "../src/data.js";
import { atHour } from "../src/conditions.js";
import { sampleWeather } from "../src/services.js";
import { shoppingCart } from "../src/shopping.js";
import { guard } from "../src/guard.js";
import { applyRecipes } from "../src/recipePlan.js";
import { route } from "../aws/api/index.js";

const days = atHour(sampleWeather(), "10", false, false);
const values = [14, 32, 420, 88, 91, 2.2];
const health = {
  allergies: ["Milk", "Peanuts", "Wheat", "Tree nuts", "Sesame"],
  intolerances: ["Ginger"],
  sensitivities: ["Spinach"],
  prescribed: ["Tomato"],
  confirmedFoods: ["Cabbage"],
  exclusions: ["Peas"],
};
const profile = { goal: "General health", diet: "Veg", health };
const options = {
  festival: "lohri",
  budget: 1,
  prices: { Paneer: { rate: 1 }, Peanuts: { rate: 1 } },
  exclude: ["Radish"],
};
const state = evaluateHealth(health, profile.diet, options.exclude);
for (const [alias, group] of [
  ["WHEY", "Milk"],
  ["casein", "Milk"],
  ["groundnuts", "Peanuts"],
  ["peanut butter", "Peanuts"],
  ["maida", "Wheat"],
  ["atta", "Wheat"],
  ["semolina", "Wheat"],
  ["tahini", "Sesame"],
  ["tofu", "Soy"],
  ["prawn", "Shellfish"],
  ["egg white", "Eggs"],
  ["salmon", "Fish"],
  ["badam", "Tree nuts"],
])
  assert.equal(identity(alias), group);
assert.equal(eligible(["unknown"], state), false);
assert.ok(!evaluateHealth({ exclusions: ["Paneer"] }).blocked.has("Curd"));
assert.ok(evaluateHealth({ allergies: ["milk"] }).blocked.has("Curd"));
assert.ok(evaluateHealth({ allergies: ["Chana"] }).blocked.has("Besan"));
for (const food of [
  "Paneer",
  "Curd",
  "Peanuts",
  "Dalia",
  "Almonds",
  "Til",
  "Ginger",
  "Spinach",
  "Tomato",
  "Cabbage",
  "Peas",
  "Radish",
  "Fish",
  "Eggs",
  "Chicken",
])
  assert.ok(state.blocked.has(food), food);
for (const swap of [0, 1, 2]) {
  const plan = buildPlan(profile, values, days, { "0-0": swap }, options);
  assert.equal(plan.length, 7);
  for (const day of plan)
    for (const m of day.meals) {
      assert.ok(eligible(m.items, state));
      assert.ok(!m.ruleId.startsWith("festival."));
    }
  assert.ok(shoppingCart(plan).every((x) => !state.blocked.has(x.name)));
}
const mock = {
  title: "Vegetable bowl",
  servings: 1,
  ingredients: [{ name: "Carrot", food: "Carrot", grams: 100 }],
};
const base = buildPlan(profile, values, days);
assert.equal(recipeConflict(mock, state), false);
for (const recipe of [
  { ...mock, steps: ["Stir in whey protein"] },
  { ...mock, title: "Peanut butter bowl" },
  { ...mock, ingredients: [{ name: "casein", food: "Carrot", grams: 100 }] },
  { ...mock, ingredients: [{ name: "mystery", food: null, grams: 100 }] },
]) {
  assert.ok(recipeConflict(recipe, state));
  assert.deepEqual(
    applyRecipes(
      base,
      { "0-0": recipe },
      "Veg",
      { exclude: [] },
      assess(values),
      health,
    ),
    base,
  );
}
for (const h of [
  { lifeStage: ["Pregnant"] },
  { conditions: ["Kidney condition", "Diabetes"] },
  { prescribed: ["Limit nutrient per medical chart"] },
  { allergies: ["unknown blend"] },
  {
    allergies: Object.keys(foods).slice(0, 25),
    prescribed: Object.keys(foods).slice(25),
  },
]) {
  assert.deepEqual(buildPlan({ ...profile, health: h }, values, days), []);
}
const limited = buildPlan(
  { ...profile, health: { limitations: ["No impact"] } },
  values,
  days,
);
assert.ok(
  limited.length === 7 && limited.every((d) => d.routine[3] === "Paused"),
);
assert.deepEqual(
  duplicates({
    medications: [{ active: " B12 " }],
    supplements: [
      { active: "vitamin B12" },
      { active: "unknown" },
      { active: "unknown" },
    ],
  }),
  ["vitamin b12"],
);
assert.deepEqual(
  duplicates({ supplements: [{ name: "Iron" }, { name: "Iron" }] }),
  [],
);
assert.equal(guard("plan an antifungal diet", true), "treatment");
assert.equal(guard("antibiotic sensitivity meal", true), "treatment");
assert.equal(guard("swap a meal", false), "paused");
for (const invalid of [
  null,
  { allergies: "Milk" },
  { override: true },
  { allergies: [""] },
  { supplements: [{ dose: 4 }] },
])
  assert.equal(validHealth(invalid), false);
const request = { confirmed: true, profile, values, days, options };
const post = (body) =>
  route(
    {
      rawPath: "/plan",
      requestContext: { http: { method: "POST" } },
      body: JSON.stringify(body),
    },
    {},
  );
const result = await post(request);
assert.equal(result.statusCode, 200);
assert.deepEqual(
  JSON.parse(result.body).plan,
  JSON.parse(JSON.stringify(buildPlan(profile, values, days, {}, options))),
);
for (const change of [
  { approved: true },
  { options: { exclude: [["Paneer"]] } },
  { options: { nutrition: { Paneer: { verified: true } } } },
  { profile: { ...profile, health: { allergies: false } } },
  { options: { ...options, safety: { blocked: [] } } },
  { confirmed: false },
  { profile: { ...profile, health: { ...health, reviewed: true } } },
])
  assert.equal((await post({ ...request, ...change })).statusCode, 400);
for (const change of [
  {
    values: [7, ...values.slice(1)],
    options: { ranges: values.map(() => [0, 9999]) },
  },
  { profile: { ...profile, health: { conditions: ["Diabetes"] } } },
]) {
  const res = JSON.parse((await post({ ...request, ...change })).body);
  assert.equal(res.suppressed, true);
  assert.deepEqual(res.plan, []);
}
console.log(
  "PASS health constraints, family aliases, recipe conflicts, planner parity and bypass prevention",
);
