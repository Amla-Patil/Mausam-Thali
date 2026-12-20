import { foods } from "./core/data.js";
import mapping from "./price-map.json" with { type: "json" };
import { once, providerJson, requireData } from "./foodProvider.js";
const base = "https://api.foodoscope.com/recipe2-api/";
function text(v, max = 150) {
  return typeof v === "string" || typeof v === "number"
    ? String(v).trim().slice(0, max)
    : "";
}
export function quantity(raw) {
  const s = text(raw);
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);
  const n = m
    ? Number(m[1] || 0) + Number(m[2]) / Number(m[3])
    : /^(?:\d+\.?\d*|\.\d+)$/.test(s)
      ? Number(s)
      : NaN;
  return n > 0 && n <= 100000 ? n : null;
}
const aliases = new Map();
for (const [name, f] of Object.entries(foods)) {
  for (const alias of [name, f.hi, f.mr, ...(mapping[name] || [])])
    aliases.set(alias.toLowerCase(), name);
}
for (const [alias, name] of Object.entries({
  palak: "Spinach",
  gajar: "Carrot",
  matar: "Peas",
  tamatar: "Tomato",
  tomatoes: "Tomato",
  carrots: "Carrot",
  onions: "Onion",
  pyaaz: "Onion",
  dahi: "Curd",
  "methi leaves": "Methi",
  "fresh fenugreek leaves": "Methi",
  egg: "Eggs",
  chickpeas: "Chana",
  "sesame seeds": "Til",
  "mung beans": "Moong",
  "pearl millet": "Bajra",
  "finger millet": "Ragi",
})) {
  if (Object.hasOwn(foods, name)) aliases.set(alias, name);
}
// Ambiguous common names need an explicit plant part or type.
for (const name of ["methi", "मेथी", "pepper"]) aliases.delete(name);
export function ingredient(row) {
  const name = text(
    typeof row === "string"
      ? row
      : (row?.ingredient ??
          row?.Ingredient ??
          row?.ingredient_name ??
          row?.ingredient_phrase ??
          row?.name),
  );
  const state = text(row?.state ?? row?.ingredient_state).toLowerCase();
  const food =
    !state ||
    ["raw", "fresh", "chopped", "sliced", "diced", "minced"].includes(state)
      ? (aliases.get(name.toLowerCase()) ?? null)
      : null;
  const raw = text(row?.quantity ?? row?.Quantity ?? row?.amount);
  const unit = text(
    row?.unit ?? row?.Unit ?? row?.measurement ?? row?.measurement_unit,
  ).toLowerCase();
  const amount = quantity(raw);
  const factor = /^(g|gm|gms|grams?)$/.test(unit)
    ? 1
    : /^(kg|kilograms?)$/.test(unit)
      ? 1000
      : null;
  return {
    name,
    state,
    food,
    raw,
    amount,
    unit,
    grams:
      amount && factor && amount * factor <= 100000 ? amount * factor : null,
    diet: foods[food]?.diet ?? null,
    confidence: food ? "exact alias" : "unresolved",
    season: food ? "winter catalogue" : null,
    priceKey: Object.hasOwn(mapping, food) ? food : null,
  };
}
function summary(row) {
  const id = text(row?.Recipe_id ?? row?.recipe_id ?? row?.recipeId ?? row?.id);
  const title = text(
    row?.Recipe_title ?? row?.recipe_title ?? row?.recipeTitle ?? row?.title,
    250,
  );
  requireData(/^[1-9]\d{0,9}$/.test(id) && title);
  return { id, title };
}
export function normalizeRecipe(payload, id) {
  const root = payload.data ?? payload.payload ?? payload;
  const row = Array.isArray(root) ? root[0] : (root?.recipe ?? root);
  const info = summary(row);
  requireData(info.id === id);
  const list =
    row.ingredients ??
    row.Ingredients ??
    root.ingredients ??
    payload.ingredients;
  requireData(Array.isArray(list) && list.length > 0 && list.length <= 80);
  const ingredients = list.map(ingredient);
  requireData(ingredients.every((i) => i.name));
  const instructions =
    row.instructions ??
    row.Instructions ??
    row.Recipe_instructions ??
    row.recipe_instructions ??
    row.RecipeInstructions ??
    root.instructions ??
    payload.instructions;
  const steps = (Array.isArray(instructions) ? instructions : [instructions])
    .flatMap((x) => x?.steps ?? x)
    .slice(0, 100)
    .map((x) => text(x?.instruction ?? x?.instructions ?? x?.step ?? x, 5000))
    .filter(Boolean);
  const servings = quantity(
    row.servings ?? row.Servings ?? row.number_of_servings,
  );
  const diet = ingredients.some((i) => !i.food)
    ? null
    : ingredients.some((i) => i.diet === "Non-veg")
      ? "Non-veg"
      : ingredients.some((i) => i.diet === "Eggs")
        ? "Eggs"
        : "Veg";
  // Keep unlike calorie fields separate. Foodoscope's measurement basis may vary.
  const reported = Object.entries(row)
    .filter(
      ([key, v]) =>
        /^(calories?|energy|protein|carbohydrates?|fat|fiber|fibre)([_ (].*)?$/i.test(
          key,
        ) && text(v),
    )
    .map(([key, v]) => ({ key, value: text(v) }));
  return {
    ...info,
    source: "Foodoscope",
    ingredients,
    steps,
    diet,
    reported,
    servings:
      Number.isInteger(servings) && servings > 0 && servings <= 100
        ? servings
        : null,
    prep: text(
      row.prep_time ??
        row.Prep_time ??
        row.Preparation_time ??
        row.preparation_time,
    ),
    cook: text(
      row.cook_time ?? row.Cook_time ?? row.Cooking_time ?? row.cooking_time,
    ),
  };
}
export function recipes(id, page, io = {}) {
  return once("recipes:" + (id ? "id" + id : "page" + page), async () => {
    const url = new URL(
      id
        ? "search-recipe/" + id
        : "recipes_cuisine/cuisine/Indian%20Subcontinent",
      base,
    );
    if (!id)
      url.search = new URLSearchParams({
        continent: "Asian",
        subRegion: "Indian",
        page,
        limit: 10,
      });
    const data = await providerJson(url, io, AbortSignal.timeout(6500));
    if (id) return normalizeRecipe(data, id);
    requireData(
      Array.isArray(data.data) &&
        data.data.length <= 10 &&
        data.meta &&
        typeof data.meta === "object",
    );
    const items = [
      ...new Map(data.data.map(summary).map((x) => [x.id, x])).values(),
    ];
    const total = Number(data.meta.total ?? data.meta.totalRecords);
    return {
      source: "Foodoscope",
      items,
      page,
      more:
        page < 5 &&
        (Number.isFinite(total) ? page * 10 < total : data.data.length === 10),
    };
  });
}
