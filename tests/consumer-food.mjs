import assert from "node:assert/strict";
import { consumer } from "../aws/api/consumer.js";
import { accountOwner } from "../aws/api/account.js";
import { fixtures, store, event, env, now } from "./consumer-fixtures.mjs";
import { foodFixtures } from "./food-fixtures.mjs";
import { measurementsOf, todayIST } from "../src/biomarkers.js";
const deps = { ...fixtures(), ...foodFixtures };
const profile = {
  city: "Mumbai",
  diet: "Veg",
  goal: "Variety",
  servings: 2,
  budget: 0,
  minutes: 30,
  health: {},
  rates: {},
  reports: [
    {
      date: todayIST(now),
      measurements: measurementsOf([14, 30, 650, 70, 90, 3]),
    },
  ],
  confirmed: true,
};
async function post(body, status = 200, options = {}, sub = "a") {
  const response = await consumer(event(sub, body), store, {
    ...deps,
    ...options,
  });
  assert.equal(response.statusCode, status, response.body.slice(0, 80));
  return JSON.parse(response.body);
}
for (const name of ["a", "b"])
  await (
    await deps.open(accountOwner(event(name), env))
  ).consent({ history: true, ai: true, reports: false });
const gen = { action: "generate", profile, save: true };
const { workspace } = await post(gen);
const listing = { action: "recipes", page: 1, profile };
await post(listing, 401, {}, "");
await post({ ...listing, page: 8 }, 400);
assert.deepEqual(
  (await post(listing)).items.map((x) => x.id),
  ["23"],
);
const detail = { action: "recipe", profile, id: "23" };
const { version, reason } = await post(detail);
assert.equal(reason, "");
await post({ ...detail, id: "24" }, 422);
await post(
  { ...detail, profile: { ...profile, health: { allergies: ["Carrot"] } } },
  422,
);
for (const patch of [{ budget: 20 }, { reports: [] }]) {
  assert((await post({ ...detail, profile: { ...profile, ...patch } })).reason);
}
await post(detail, 503, {
  browse: async () => {
    throw Error();
  },
});
const nutrition = { action: "nutrition", profile, food: "Carrot" };
assert.equal((await post(nutrition)).record.fdcId, 123);
await post({ ...nutrition, food: "Chicken" }, 422);
await post(nutrition, 503, { lookup: async () => null });
const market = { action: "market", city: "Mumbai" };
assert.equal((await post(market)).rates.Tomato.rate, 30);
assert.deepEqual(
  (await post(market, 200, { market: (s) => foodFixtures.market(s, "Pune") }))
    .rates,
  {},
);
// A successful HTTP response alone cannot establish a usable mandi quote.
for (const invalid of [
  { unitAssumed: true },
  { unit: "INR/quintal" },
  { district: "Pune" },
  { date: "2000-01-01" },
  { marketCount: 0 },
]) {
  const quote = await foodFixtures.market(store, market.city);
  Object.assign(quote.prices.Tomato, invalid);
  const result = await post(market, 200, { market: async () => quote });
  assert.deepEqual(result.rates, {});
}
const swap = {
  action: "swapRecipe",
  id: "23",
  index: 0,
  createdAt: workspace.createdAt,
  version,
};
await post({ ...swap, version: "wrong" }, 409);
await post({ ...swap, profile }, 400);
await post(swap, 409, {}, "b");
const result = await post(swap, 200, {
  invoke: () => assert.fail("unexpected model call"),
});
const plan = result.workspace.plan;
assert.equal(plan.meals[0].recipe.id, "23");
assert.equal(plan.meals[0].nutrition.Protein, 6);
assert.equal(plan.shopping.find((x) => x.food === "Tomato").cost, 3);
assert.deepEqual(plan.meals.slice(1), workspace.plan.meals.slice(1));
await post(swap, 409);
assert.equal(
  (await post({ ...gen, locks: [0] })).workspace.plan.meals[0].recipe.id,
  "23",
);
console.log(
  "PASS authenticated consumer provider actions, safety, swap persistence, isolation and totals",
);

import { consumerBase } from "../src/consumer/foodRoute.js";
{
  const main = "https://main.invalid",
    food = "https://foods.execute-api.ap-south-1.amazonaws.com";
  for (const action of [
    "recipes",
    "recipe",
    "nutrition",
    "market",
    "swapRecipe",
  ]) {
    assert.equal(
      consumerBase(main, "/consumer", "POST", action, food + "/", food),
      food,
    );
    assert.equal(consumerBase(main, "/consumer", "POST", action, ""), main);
    assert.throws(() =>
      consumerBase(main, "/consumer", "POST", action, food, ""),
    );
    assert.throws(() =>
      consumerBase(
        main,
        "/consumer",
        "POST",
        action,
        main + "/other",
        main + "/other",
      ),
    );
    assert.equal(
      consumerBase(main, "/consent", "POST", action, food, food),
      main,
    );
  }
  for (const action of ["generate", "undo", "substitute", undefined])
    assert.equal(
      consumerBase(main, "/consumer", "POST", action, food, food),
      main,
    );
  console.log("PASS provider-only authenticated routing and origin validation");
}
