// Editable shopping list on top of the shared cart. Pure: the UI keeps the state.
import { foods } from "../data.js";
import { gramsFor } from "../mealRules.js";
import { shoppingCart } from "../shopping.js";

const MAX = 100000;
const known = (n) => Object.hasOwn(foods, n);
const clamp = (g) => Math.min(MAX, Math.max(0, Math.round(g)));

// Set { grams } or { units }, or step with { addGrams } or { addUnits }. One unit is one serving.
export function changeQuantity(quantities, name, current, change) {
  const unit = known(name) ? gramsFor(name) : 0;
  const grams =
    change.grams ??
    (change.units !== undefined
      ? change.units * unit
      : current + (change.addGrams ?? (change.addUnits ?? NaN) * unit));
  return unit && Number.isFinite(grams)
    ? { ...quantities, [name]: clamp(grams) }
    : quantities;
}

export function shoppingList(
  plan,
  {
    household = 1,
    quantities = {},
    pantry = {},
    purchased = [],
    prices = {},
  } = {},
) {
  if (!Number.isInteger(household) || household < 1 || household > 10)
    throw new RangeError("Invalid household");
  const planned = new Map(
    shoppingCart(plan).map((x) => [x.name, x.grams * household]),
  );
  const bought = new Set(purchased);
  const names = new Set([
    ...planned.keys(),
    ...Object.keys(quantities).filter(known),
  ]);
  const items = [...names].map((name) => {
    const need = planned.get(name) ?? 0;
    const have = Number.isFinite(pantry[name]) ? clamp(pantry[name]) : 0;
    // A quantity typed by the user is what they buy. Otherwise the pantry is deducted.
    const grams = Number.isFinite(quantities[name])
      ? clamp(quantities[name])
      : Math.max(0, need - have);
    return {
      name,
      category: foods[name].category,
      planned: need,
      pantry: have,
      grams,
      units: Math.round((grams / gramsFor(name)) * 10) / 10,
      cost: Math.ceil(
        ((prices[name]?.rate ?? foods[name].price) * grams) / 1000,
      ),
      purchased: bought.has(name),
    };
  });
  const total = (list) => list.reduce((sum, x) => sum + x.cost, 0);
  return {
    groups: [...new Set(Object.values(foods).map((f) => f.category))]
      .map((category) => ({
        category,
        items: items.filter((x) => x.category === category),
      }))
      .filter((g) => g.items.length),
    total: total(items),
    remaining: total(items.filter((x) => !x.purchased)),
  };
}
