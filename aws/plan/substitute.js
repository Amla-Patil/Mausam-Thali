// Swap one food. Rules pick the safe candidates; the model only chooses among them.
import { foods } from "./core/src/data.js";
import { getCity } from "./core/src/planning/cities.js";
import { regionFoods, seasonOf } from "./core/src/planning/regionalFoods.js";
import { callTool } from "./bedrock.js";
import { sharedCache } from "./cache.js";
import {
  eligible,
  recipeSchema,
  safeRecipe,
  safeText,
  textRules,
} from "./guard.js";

export async function substitute({
  food,
  pantry,
  diet,
  banned,
  city,
  bedrock,
  cache = sharedCache,
  now = Date.now(),
}) {
  // The India date, for the season.
  const date = new Date(now + 19800000).toISOString().slice(0, 10);
  const local = city ? regionFoods(city, date) : null;
  const inSeason = (n) => !local?.unavailable.includes(n);
  const safe = Object.keys(foods).filter(
    (n) =>
      n !== food &&
      foods[n].category === foods[food].category &&
      eligible(n, diet, banned),
  );
  const have = safe.filter((n) => pantry.includes(n));
  // What the user already has wins, then what is in season.
  const candidates = (have.length ? have : safe).sort(
    (a, b) => inSeason(b) - inSeason(a),
  );
  if (!candidates.length)
    return {
      substitute: null,
      recipe: null,
      reason: "No safe substitute for " + food + " is available.",
      source: "rules",
    };
  const pick = candidates[0];
  const rules = {
    substitute: pick,
    recipe: {
      ingredients: [pick],
      steps: ["Use " + pick + " in place of " + food + " in the same dish."],
    },
    reason:
      pick +
      " is a safe choice from the same food group as " +
      food +
      (have.length ? ", and it is in your pantry." : "."),
    source: "rules",
  };
  const ingredients = Object.keys(foods).filter((n) =>
    eligible(n, diet, banned),
  );
  const place = getCity(city)?.name ?? "India";
  const prompt = [
    "Replace " +
      food +
      " in a home-cooked Indian meal in " +
      place +
      ", " +
      seasonOf(date) +
      " season, for a " +
      diet +
      " eater.",
    "Choose the best substitute from: " + candidates.join(", ") + ".",
    "Give a one-sentence reason and a short practical recipe using it. Ingredient list: " +
      ingredients.join(", ") +
      ".",
    textRules,
  ].join("\n");
  const schema = {
    type: "object",
    properties: {
      substitute: { type: "string", enum: candidates },
      reason: { type: "string" },
      ...recipeSchema(ingredients),
    },
    required: ["substitute", "reason", "ingredients", "steps", "prepMinutes"],
  };
  function check(value) {
    const recipe = safeRecipe(value, diet, banned);
    if (
      !recipe ||
      !candidates.includes(value.substitute) ||
      !recipe.ingredients.includes(value.substitute) ||
      // The reason may name the food being replaced.
      !safeText(value.reason, 200, [...recipe.ingredients, food])
    )
      return null;
    return {
      substitute: value.substitute,
      recipe,
      reason: value.reason,
      source: "nova-2-lite",
    };
  }
  const result = await cache(
    ["sub", food, place, seasonOf(date), diet, ...candidates].join("#"),
    "#" + [...banned].sort(),
    () => callTool(prompt, schema, bedrock),
    check,
    now,
  );
  return result ?? rules;
}
