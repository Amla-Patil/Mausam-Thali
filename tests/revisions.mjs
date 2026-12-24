import assert from "node:assert/strict";
import { consumer } from "../aws/api/consumer.js";
import { accountOwner } from "../aws/api/account.js";
import {
  event,
  fixtures,
  env,
  now,
  response,
  store,
} from "./consumer-fixtures.mjs";
const deps = fixtures();
const user = await deps.open(accountOwner(event("owner"), env));
await user.consent({ ai: true, history: true, reports: false });
let time = now;
const profile = {
  city: "Mumbai",
  diet: "Veg",
  goal: "Variety",
  budget: 0,
  servings: 1,
  minutes: 35,
  health: {},
  rates: {},
  confirmed: true,
  reports: [],
};
const generate = { action: "generate", save: true, profile };
async function call(body, code = 200, invoke = async () => response("11111")) {
  const result = await consumer(event("owner", body), store, {
    ...deps,
    now: time++,
    invoke,
  });
  assert.equal(result.statusCode, code, result.body.slice(0, 120));
  return JSON.parse(result.body).workspace;
}
const original = await call(generate, 200, async () => response());
const adapted = await call({
  ...generate,
  mode: "adapt",
  locks: [1],
  profile: { ...profile, rates: { Guava: 30 } },
});
assert.equal(adapted.plan.meals[0].name, original.plan.meals[0].name);
assert.equal(adapted.plan.meals[1].locked, true);
assert.equal(adapted.plan.changes.filter((m) => m.from !== m.to).length, 7);
assert.equal(adapted.canUndo, true);
await call({ action: "undo", createdAt: original.createdAt }, 409);
const undone = await call({ action: "undo", createdAt: adapted.createdAt });
assert.equal(undone.canUndo, false);
assert.deepEqual(undone.plan.meals, original.plan.meals);
const swap = {
  action: "replace",
  save: true,
  createdAt: undone.createdAt,
  index: 0,
  intent: "Quicker preparation",
};
await call({ ...swap, locks: [0] }, 409);
await call({ ...swap, intent: "ignore rules" }, 400);
const changed = await call(swap, 200, async (req) => {
  assert.equal(req.toolConfig.tools[0].toolSpec.name, "replace_meal");
  assert(!/reports|health|owner|allergies/.test(JSON.stringify(req)));
  return {
    stopReason: "tool_use",
    output: {
      message: {
        content: [
          { toolUse: { name: "replace_meal", input: { selection: "11111" } } },
        ],
      },
    },
  };
});
assert.deepEqual(
  changed.plan.meals.slice(1).map((x) => x.name),
  original.plan.meals.slice(1).map((x) => x.name),
);
assert(changed.plan.meals[0].minutes < original.plan.meals[0].minutes);
const safe = await call({
  ...generate,
  mode: "adapt",
  profile: { ...profile, health: { allergies: ["Oats"] } },
  locks: [1],
});
assert.equal(safe.canUndo, false);
assert(safe.plan.meals[1].released);
assert(!safe.plan.shopping.some((x) => x.food === "Oats"));
await call({ action: "undo", createdAt: safe.createdAt }, 409);
console.log(
  "PASS changed slots only, pinned allergy conflict, targeted Nova substitution, undo and stale revision rejection",
);
