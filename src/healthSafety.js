import { foods } from "./data.js";
import policy from "./clinical-policy.json" with { type: "json" };
export { policy };
export const foodFields = {
  allergies: "Food allergies",
  intolerances: "Food intolerances",
  sensitivities: "Food sensitivities",
  prescribed: "Doctor-prescribed exclusions",
  confirmedFoods: "Clinician-confirmed foods to avoid",
  exclusions: "Personal exclusions",
};
const norm = (x) =>
  x
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, " ");
const names = new Map();
for (const [food, row] of Object.entries(foods)) {
  for (const alias of [food, row.hi, row.mr]) names.set(norm(alias), food);
}
for (const [alias, food] of Object.entries({
  gajar: "Carrot",
  carrots: "Carrot",
  matar: "Peas",
  palak: "Spinach",
  "fenugreek leaves": "Methi",
  tamatar: "Tomato",
  tomatoes: "Tomato",
  onions: "Onion",
  chickpeas: "Chana",
  "chickpea flour": "Besan",
  gramflour: "Besan",
  "gram flour": "Besan",
  "mung beans": "Moong",
  flaxseed: "Flax",
  chicken: "Chicken",
}))
  names.set(norm(alias), food);
const groups = new Map();
for (const [group, list] of Object.entries(policy.allergens)) {
  for (const word of [group, ...list]) {
    groups.set(norm(word), group);
    const food = names.get(norm(word));
    if (food) groups.set(norm(food), group);
  }
}
export function identity(word) {
  if (typeof word !== "string") return null;
  const key = norm(word),
    food = names.get(key);
  return groups.get(key) ?? (food && groups.get(norm(food))) ?? food ?? null;
}
// Check free text for explicit conflicts too. The ingredient list remains mandatory.
export function mentionsConflict(text, safety) {
  const words = " " + norm(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, " ") + " ";
  for (const alias of [...names.keys(), ...groups.keys()]) {
    if (!words.includes(" " + alias + " ")) continue;
    if (
      safety.blocked.has(identity(alias)) ||
      (identity(alias) === "Shellfish" && safety.diet !== "Non-veg")
    )
      return true;
    if (
      safety.blocked.has(names.get(alias)) ||
      safety.entries.some(
        (e) =>
          e.key === identity(alias) &&
          !(e.field === "exclusions" && names.has(norm(e.value))),
      )
    )
      return true;
  }
  return false;
}
const productFields = ["name", "active", "dose", "unit", "frequency", "timing"];
const fields = [
  ...Object.keys(foodFields),
  "conditions",
  "lifeStage",
  "limitations",
  ...policy.productReview,
];
const short = (x) => typeof x === "string" && x.length <= 100;
export function validHealth(h = {}) {
  return (
    !!h &&
    typeof h === "object" &&
    !Array.isArray(h) &&
    Object.entries(h).every(
      ([k, values]) =>
        fields.includes(k) &&
        Array.isArray(values) &&
        values.length <= 32 &&
        values.every((x) =>
          policy.productReview.includes(k)
            ? x &&
              typeof x === "object" &&
              !Array.isArray(x) &&
              Object.keys(x).every(
                (p) => productFields.includes(p) && short(x[p]),
              ) &&
              (x.name?.trim() || x.active?.trim())
            : short(x) && x.trim(),
        ),
    )
  );
}
export function duplicates(h = {}) {
  const seen = new Set(),
    duplicate = new Set();
  for (const product of policy.productReview.flatMap((k) => h[k] ?? [])) {
    const raw = norm(product.active ?? "");
    if (
      !raw ||
      /^(unknown|unsure|n\/a|none|not known|not sure|other|unspecified|multivitamin|vitamin|\W+)$/.test(
        raw,
      ) ||
      /[+,;]/.test(raw)
    )
      continue;
    const id = raw === "b12" ? "vitamin b12" : raw;
    if (seen.has(id)) duplicate.add(id);
    seen.add(id);
  }
  return [...duplicate];
}
export function evaluateHealth(h = {}, diet = "Veg", exclude = []) {
  const blocked = new Set(),
    reasons = [],
    entries = [];
  if (
    !validHealth(h) ||
    !["Veg", "Eggs", "Non-veg"].includes(diet) ||
    !Array.isArray(exclude) ||
    exclude.some((n) => typeof n !== "string" || !Object.hasOwn(foods, n))
  ) {
    return {
      blocked,
      entries,
      reasons: ["Invalid health profile. Check the entries before planning."],
      paused: true,
      holdMovement: true,
    };
  }
  for (const rule of policy.review)
    if (rule.fields.some((k) => h[k]?.length)) reasons.push(rule.message);
  const forbidden = new Set(),
    specific = new Set();
  for (const [field, label] of Object.entries(foodFields)) {
    for (const value of h[field] ?? []) {
      const key = identity(value);
      entries.push({ field, label, value, key });
      if (!key)
        reasons.push(
          label +
            " could not be mapped to a known ingredient. Ask a clinician or dietitian to clarify the restriction.",
        );
      else if (field === "exclusions" && names.has(norm(value)))
        specific.add(names.get(norm(value)));
      else forbidden.add(key);
    }
  }
  // A food family may occur in several catalogue forms.
  if (forbidden.has("Chana") || forbidden.has("Besan")) {
    forbidden.add("Chana");
    forbidden.add("Besan");
  }
  if (forbidden.has("Rice") || forbidden.has("Poha")) {
    forbidden.add("Rice");
    forbidden.add("Poha");
  }
  for (const [food, row] of Object.entries(foods)) {
    if (
      specific.has(food) ||
      forbidden.has(identity(food)) ||
      exclude.includes(food) ||
      (row.diet !== "Veg" && row.diet !== diet && diet !== "Non-veg")
    )
      blocked.add(food);
  }
  return {
    blocked,
    entries,
    reasons: [...new Set(reasons)],
    paused: !!reasons.length,
    holdMovement: policy.movementReview.some((k) => h[k]?.length),
    diet,
    allergy: !!h.allergies?.length,
  };
}
export function eligible(items, safety) {
  return (
    !safety.paused &&
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      (n) =>
        typeof n === "string" &&
        Object.hasOwn(foods, n) &&
        !safety.blocked.has(n),
    )
  );
}
export function recipeConflict(recipe, safety) {
  if (
    safety.paused ||
    !Array.isArray(recipe?.ingredients) ||
    !recipe.ingredients.length ||
    (recipe.steps != null && !Array.isArray(recipe.steps))
  )
    return true;
  const text = [recipe.title, ...(recipe.steps ?? [])]
    .filter((x) => typeof x === "string")
    .join(" ");
  if (mentionsConflict(text, safety)) return true;
  return recipe.ingredients.some(
    (i) =>
      !i ||
      !eligible([i.food], safety) ||
      (i.name &&
        (typeof i.name !== "string" || mentionsConflict(i.name, safety))) ||
      (safety.entries.length &&
        (!identity(i.name) || identity(i.name) !== identity(i.food))),
  );
}
