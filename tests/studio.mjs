import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sampleWeather } from "../src/services.js";
import { sample } from "../src/data.js";
import { atHour } from "../src/conditions.js";
import { guard } from "../src/guard.js";
import { buildPlan } from "../src/planner.js";
import { diffPlans, weekCost } from "../src/adapt.js";
import { shoppingCart } from "../src/shopping.js";
import { route } from "../aws/api/index.js";
import { convert } from "../aws/api/prices.js";
const profile = { diet: "Veg", goal: "General health" };
const weather = sampleWeather();
const days = atHour(weather, "10", false, false);
const make = (options = {}, values = sample) =>
  buildPlan(profile, values, days, {}, options);
const base = make();
const change = (smog, cold) =>
  diffPlans(
    base,
    buildPlan(profile, sample, atHour(weather, "10", smog, cold)),
  );
assert.equal(change(true, false).unchanged, 28);
assert.equal(change(true, false).movement.length, 1);
assert.equal(change(false, true).unchanged, 27);
assert.equal(change(false, true).changes[0].slot, "Breakfast");
const cheap = make({ budget: 1 });
assert(weekCost(cheap) < weekCost(base));
assert.equal(cheap.flatMap((d) => d.meals).length, 28);
assert.equal(
  diffPlans(base, make({ budget: weekCost(base) - 1 })).unchanged,
  27,
);
assert(shoppingCart(base).some((x) => x.name === "Paneer"));
assert(
  !shoppingCart(make({ exclude: ["Paneer", "Ginger"] })).some((x) =>
    ["Paneer", "Ginger"].includes(x.name),
  ),
);
assert(!shoppingCart(base, { Paneer: 0 }).some((x) => x.name === "Paneer"));
const normal = [14, 32, 420, 88, 91, 2.2];
for (const festival of ["sankranti", "lohri"]) {
  assert.deepEqual(make({ festival }), base);
  assert.equal(
    diffPlans(make({}, normal), make({ festival }, normal)).unchanged,
    27,
  );
  assert.deepEqual(
    make({ festival, budget: 200 }, [7, ...normal.slice(1)]),
    [],
  );
}
assert.equal(guard("can i stop my thyroid medicine?", true), "medication");
assert.equal(guard("chest pain", true), "emergency");
assert.equal(guard("Do I have diabetes", true), "diagnosis");
assert.equal(guard("swap paneer", false), "paused");
assert.equal(guard("why breakfast", true), "explain_item");
assert.equal(
  convert(
    [
      {
        state: "Maharashtra",
        district: "Pune",
        market: "Pune",
        arrival_date: "18/12/2026",
        commodity: "Carrot",
        modal_price: "4300",
      },
    ],
    Date.parse("2026-12-18"),
  ).Carrot.rate,
  43,
);
const seen = [];
const store = {
  write: async (id, data, ttl) => {
    assert.equal(ttl, 86400);
    seen.push({ id, data });
  },
  list: (id) => seen.filter((x) => x.id === id).map((x) => x.data),
};
const token = "Bearer " + randomUUID();
const call = async (path, body, model, authorization = token) =>
  route(
    {
      rawPath: path,
      headers: { authorization },
      requestContext: { http: { method: body ? "POST" : "GET" } },
      body: JSON.stringify(body),
    },
    store,
    model,
  );
const payload = { confirmed: true, profile, values: sample, days };
assert.deepEqual(
  JSON.parse((await call("/plan", payload)).body).plan,
  JSON.parse(JSON.stringify(base)),
);
assert.equal(
  (await call("/plan", { ...payload, confirmed: false })).statusCode,
  400,
);
assert(
  JSON.parse(
    (await call("/plan", { ...payload, values: [7, ...sample.slice(1)] })).body,
  ).suppressed,
);
let calls = 0;
const baseRequest = {
  state: "active",
  consent: true,
  input: { day: 0, slot: "Day" },
};
const mock = async ({ input }) => {
  calls++;
  return { name: "explainMeal", input, toolUseId: "demo" };
};
assert.equal(
  JSON.parse(
    (
      await call(
        "/agent",
        { ...baseRequest, input: {}, category: "medication" },
        mock,
      )
    ).body,
  ).decision,
  "redirected",
);
assert.equal(calls, 0);
const category = "meal";
assert.equal(
  JSON.parse((await call("/agent", { ...baseRequest, category }, mock)).body)
    .mode,
  "bedrock",
);
for (const model of [
  async () => {
    throw Error();
  },
  async () => ({ name: category, input: { dose: 10 } }),
  async () => ({ name: "swap_ingredient", input: {} }),
]) {
  assert.equal(
    JSON.parse((await call("/agent", { ...baseRequest, category }, model)).body)
      .mode,
    "unavailable",
  );
}
assert.equal(
  (await call("/agent", { category, message: "private" })).statusCode,
  400,
);
assert.equal(JSON.parse((await call("/safety-log")).body).log.length, 5);
assert.equal(
  JSON.parse(
    (await call("/safety-log", undefined, null, "Bearer " + randomUUID())).body,
  ).log.length,
  0,
);
assert.equal((await call("/safety-log", undefined, null, "")).statusCode, 401);
console.log(
  "PASS · Budget, festival, exclusions, minimal diffs, guards, price conversion, API parity and audit isolation",
);
