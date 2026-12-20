// Checks every piece of model output before a user sees it. Fails closed.
import { foods } from "./core/src/data.js";

// Other words for catalogue foods, so text cannot name one indirectly.
const aliases = {
  Almonds: ["almond", "badam"],
  Besan: ["gram flour"],
  Chana: ["chickpea"],
  Curd: ["dahi"],
  Dates: ["date"],
  Eggs: ["egg"],
  Flax: ["flaxseed", "linseed"],
  Masoor: ["lentil"],
  Mushrooms: ["mushroom"],
  Oats: ["oat"],
  Peanuts: ["peanut", "groundnut"],
  Rajma: ["kidney bean"],
  Til: ["sesame"],
};
// Allergens, animal foods and sweeteners outside the catalogue cannot be checked, so never allowed.
// shortcut: a word list cannot catch everything, replace with a reviewed ingredient database before real use.
const offCatalogue =
  "milk|ghee|butter|cream|cheese|yogh?urt|khoya|mawa|dairy|lassi|nut|cashew|kaju|pistachio|pista|walnut|hazelnut|pecan|coconut|wheat|atta|maida|sooji|suji|semolina|rava|gluten|barley|rye|soy|soya|tofu|mustard|meat|mutton|lamb|pork|beef|prawn|shrimp|crab|shellfish|seafood|gelatin|honey|sugar|wine|alcohol|bhang";
// Medical claims only: "healthy" and "a festive treat" must pass.
const claims =
  /\b(cur(es?|ing)\b|treat(ment\b|s? (diabet|disease|an[ae]*mia))|heal(s|ing)?\b|medicin|diabet|cholesterol|blood (sugar|pressure)|weight loss)/i;
const mentions = (text, words) =>
  new RegExp("\\b(" + words + ")(s|es)?\\b", "i").test(text);

export const eligible = (name, diet, banned) =>
  typeof name === "string" &&
  Object.hasOwn(foods, name) &&
  !banned.has(name) &&
  ["Veg", diet].includes(foods[name].diet);

// Text may name a catalogue food only if it is one of the checked ingredients.
export function safeText(text, max, allowed) {
  return (
    typeof text === "string" &&
    text.length > 0 &&
    text.length <= max &&
    // Plain English only, so another script cannot slip past the word checks.
    /^[\x20-\x7E°½¼¾–—’]+$/.test(text) &&
    !claims.test(text) &&
    !mentions(text, offCatalogue) &&
    Object.keys(foods).every(
      (name) =>
        allowed.includes(name) ||
        !mentions(text, [name, ...(aliases[name] ?? [])].join("|")),
    )
  );
}

export function safeRecipe(recipe, diet, banned) {
  const { ingredients, steps, prepMinutes } = recipe ?? {};
  if (
    !Array.isArray(ingredients) ||
    !ingredients.length ||
    ingredients.length > 8 ||
    new Set(ingredients).size !== ingredients.length ||
    !ingredients.every((n) => eligible(n, diet, banned)) ||
    !Array.isArray(steps) ||
    !steps.length ||
    steps.length > 6 ||
    !steps.every((s) => safeText(s, 240, ingredients)) ||
    !Number.isInteger(prepMinutes) ||
    prepMinutes < 1 ||
    prepMinutes > 240
  )
    return null;
  return { ingredients, steps, prepMinutes };
}

export const recipeSchema = (ingredients) => ({
  ingredients: {
    type: "array",
    items: { type: "string", enum: ingredients },
  },
  steps: { type: "array", items: { type: "string" } },
  prepMinutes: { type: "integer" },
});

export const textRules =
  "Use only ingredients from the list, plus water, salt and common spices. Never mention any other food in any text. No health or medical claims. Plain English.";
