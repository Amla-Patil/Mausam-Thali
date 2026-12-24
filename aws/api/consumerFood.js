import { revise, persist, visible } from "./revisions.js";
import { getPrices } from "./prices.js";
import { createHash } from "node:crypto";
import { recipes } from "./recipes.js";
import { FoodError } from "./foodProvider.js";
import { assess } from "./core/planner.js";
import {
  eligible,
  mentionsConflict,
  recipeConflict,
} from "./core/healthSafety.js";
import { portions, restriction } from "./core/recipePlan.js";
import {
  checkProfile,
  requireInput,
  calculate,
  marketRates,
} from "./kitchen.js";
import { dateAt } from "./provider.mjs";

export const cityMarket = (store, city) =>
  getPrices(store, false, undefined, undefined, city);

function canSwap(recipe, p) {
  const report = assess({ reports: p.reports });
  return (
    restriction(
      recipe,
      p.diet,
      { budget: p.budget, exclude: [] },
      report,
      { ruleId: "consumer" },
      p.health,
    ) || (!recipe.steps.length ? "Cooking instructions are unavailable." : "")
  );
}

// Recheck the exact provider ingredients and instructions when a saved swap is pinned.
export function preserveRecipes(meals, previous, p, safety) {
  return meals.map((m, i) => {
    const old = previous?.meals[i];
    if (!m.locked || !old?.recipe) return m;
    requireInput(
      !recipeConflict(old.recipe, safety) && !canSwap(old.recipe, p),
      "REVIEW",
    );
    return { ...old, locked: true, why: "Foodoscope · kept at your request" };
  });
}

export async function providerRequest(
  body,
  {
    store,
    owner,
    user,
    consent,
    now,
    market,
    lookup,
    browse = recipes,
    loadNutrients,
  },
) {
  const { action, profile, food, id, page, index, createdAt } = body;
  const allowed = {
    recipes: ["page", "profile"],
    recipe: ["id", "profile"],
    nutrition: ["food", "profile"],
    swapRecipe: ["id", "index", "createdAt", "version"],
  }[action];
  requireInput(
    Object.keys(body).every((k) => k === "action" || allowed.includes(k)),
  );
  const swap = action === "swapRecipe";
  if (swap) requireInput(consent?.history && consent?.ai, "CONSENT");
  const saved = swap ? await user.read("workspace") : null;
  if (swap)
    requireInput(
      saved &&
        typeof createdAt === "string" &&
        saved.createdAt === createdAt &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < 28,
      "STALE",
    );
  const p = swap ? saved.profile : profile;
  const { safety } = checkProfile(p);
  if (!(await store.admit("audit#food#" + owner))) throw new FoodError(429);
  if (action === "nutrition") {
    requireInput(eligible([food], safety), "REVIEW");
    const record = await lookup(food, store);
    requireInput(
      record?.food === food &&
        record.basis === "100 g" &&
        record.source === "USDA FoodData Central" &&
        Number.isSafeInteger(record.fdcId) &&
        record.nutrients,
      "UNAVAILABLE",
    );
    return { record };
  }
  if (action === "recipes") {
    requireInput(Number.isInteger(page) && page >= 1 && page <= 5);
    const list = await browse(undefined, page);
    return {
      ...list,
      items: list.items.filter((x) => !mentionsConflict(x.title, safety)),
    };
  }
  requireInput(typeof id === "string" && /^[1-9]\d{0,9}$/.test(id));
  const recipe = await browse(id, 1);
  requireInput(
    recipe?.id === id &&
      recipe.source === "Foodoscope" &&
      !recipeConflict(recipe, safety),
    "REVIEW",
  );
  const reason = canSwap(recipe, p);
  const version = createHash("sha256")
    .update(JSON.stringify(recipe))
    .digest("hex");
  if (!swap) return { recipe, reason, version };
  requireInput(body.version === version, "STALE");
  requireInput(!reason, "REVIEW");
  const old = saved.plan.meals[index];
  requireInput(old.date === dateAt(now, Math.floor(index / 4)), "STALE");
  const meals = saved.plan.meals.slice();
  meals[index] = {
    date: old.date,
    slot: old.slot,
    name: recipe.title,
    changedFrom: old.name,
    recipe,
    why: "Foodoscope · one serving per person",
    instructions: recipe.steps,
    portions: Object.fromEntries(
      portions(recipe).map((x) => [x.food, x.grams]),
    ),
  };
  const foods = new Set(meals.flatMap((m) => Object.keys(m.portions)));
  const [quotes, records] = await Promise.all([
    market(store, p.city).catch(() => null),
    loadNutrients(foods, store, lookup),
  ]);
  const feed = { fetchedAt: saved.plan.weatherAt, days: saved.plan.days };
  const plan = calculate(
    { p, feed, rates: marketRates(p, quotes, now) },
    meals,
    records,
  );
  const workspace = { profile: p, plan, createdAt: new Date().toISOString() };
  requireInput(Buffer.byteLength(JSON.stringify(workspace)) < 350000, "INPUT");
  requireInput(
    (await user.read("workspace"))?.createdAt === createdAt,
    "STALE",
  );
  plan.conditions = saved.plan.conditions;
  plan.source = saved.plan.source;
  const next = revise(workspace, saved, "Foodoscope swap");
  await persist(user, next, saved);
  return { workspace: visible(next), saved: true };
}
