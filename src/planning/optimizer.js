import { activeMinutes } from "./prep.js";
// Weekly budget and variety optimizer. Every candidate meal comes from the core
// planner, so diet, exclusions and festival rules apply without being copied here.
import { buildPlan } from "../planner.js";
import { weekCost } from "../adapt.js";
import { foods } from "../data.js";

const SLOTS = 4;
const ids = Array.from(
  { length: 7 * SLOTS },
  (_, n) => Math.floor(n / SLOTS) + "-" + (n % SLOTS),
);
const staples = new Set(["Ginger", "Onion", "Tomato", "Curd"]);
const staple = (n) => staples.has(n) || foods[n].category === "Grains & pulses";

// Takes the week as 28 meals in day then slot order. Ordinary reuse is free.
export function varietyPenalty(meals) {
  let penalty = 0;
  const dishes = new Map(),
    ingredients = new Map();
  meals.forEach((m, n) => {
    if (n >= SLOTS && meals[n - SLOTS].name === m.name) penalty += 3;
    dishes.set(m.name, (dishes.get(m.name) ?? 0) + 1);
    for (const item of m.items)
      if (!staple(item))
        ingredients.set(item, (ingredients.get(item) ?? 0) + 1);
  });
  for (const count of dishes.values()) penalty += Math.max(0, count - 2) * 2;
  for (const count of ingredients.values()) penalty += Math.max(0, count - 7);
  return penalty;
}

const total = (meals) => meals.reduce((sum, m) => sum + m.cost, 0);

export function optimize({
  profile,
  values,
  days,
  swaps = {},
  options = {},
  prices = {},
  adjust = (plan) => plan,
}) {
  const budget = options.budget;
  const build = (k) =>
    buildPlan(
      profile,
      values,
      days,
      { ...Object.fromEntries(ids.map((id) => [id, k])), ...swaps },
      { ...options, prices, budget: 0 },
    );
  const plans = [0, 1, 2].map((k) => {
    const plan = build(k);
    return plan.length ? adjust(plan) : plan;
  });
  if (!plans[0].length) return { plan: [], optimization: null };
  const flat = (plan) => plan.flatMap((d) => d.meals);
  const candidates = plans.filter((p) => p.length).map(flat);
  const base = candidates[0];
  const chosen = [...base];
  const editable = ids
    .map((id, n) => [id, n])
    .filter(
      ([id, n]) => !(id in swaps) && !base[n].ruleId.startsWith("festival."),
    )
    .map(([, n]) => n);
  const beforeCost = total(base);
  // Preserve the original wherever it fits. A lock or exclusion can leave
  // no faster option, so report the overrun instead of dropping the meal.
  const target = options.activeMinutes;
  if (target)
    for (const n of editable) {
      if (activeMinutes(base[n]) <= target) continue;
      for (const list of candidates) {
        if (activeMinutes(list[n]) < activeMinutes(chosen[n]))
          chosen[n] = list[n];
        if (activeMinutes(chosen[n]) <= target) break;
      }
    }
  const preferred = [...chosen];

  // The best single swap by score, or null when no swap qualifies.
  function best(score) {
    const cost = total(chosen),
      penalty = varietyPenalty(chosen);
    let pick = null;
    for (const n of editable)
      for (const list of candidates) {
        const meal = list[n],
          current = chosen[n];
        if (
          target &&
          activeMinutes(meal) > Math.max(target, activeMinutes(preferred[n]))
        )
          continue;
        if (meal.name === current.name && meal.cost === current.cost) continue;
        chosen[n] = meal;
        const value = score({
          saving: current.cost - meal.cost,
          worse: varietyPenalty(chosen) - penalty,
          cost: cost - current.cost + meal.cost,
          before: cost,
        });
        chosen[n] = current;
        if (value !== null && (!pick || value > pick.value))
          pick = { n, meal, value };
      }
    return pick;
  }
  const apply = (score) => {
    for (let move; (move = best(score));) chosen[move.n] = move.meal;
  };
  if (budget > 0) {
    // 1. Fit the budget, giving up as little variety per rupee as possible.
    apply(({ saving, worse, before }) =>
      before > budget && saving > 0 ? saving / (1 + Math.max(0, worse)) : null,
    );
    // 2. Add variety without exceeding the budget, or today's cost if unreachable.
    apply(({ saving, worse, cost, before }) =>
      worse < 0 && cost <= Math.max(budget, before)
        ? -worse * 100000 + saving
        : null,
    );
    // 3. Undo swaps that no longer earn their place.
    for (let undone = true; undone;) {
      undone = false;
      for (const n of editable) {
        if (chosen[n] === preferred[n]) continue;
        const current = chosen[n],
          cost = total(chosen),
          penalty = varietyPenalty(chosen);
        chosen[n] = preferred[n];
        if (
          total(chosen) <= Math.max(budget, cost) &&
          varietyPenalty(chosen) <= penalty
        )
          undone = true;
        else chosen[n] = current;
      }
    }
  }
  const afterCost = total(chosen);
  const changes = [];
  const plan = plans[0].map((d, day) => ({
    ...d,
    meals: d.meals.map((original, slot) => {
      const meal = chosen[day * SLOTS + slot];
      if (meal === original) return original;
      const saving = original.cost - meal.cost;
      const cheaper = saving > 0 && beforeCost > budget;
      const faster =
        target &&
        activeMinutes(original) > target &&
        activeMinutes(meal) < activeMinutes(original);
      const reason = faster
        ? "Less active prep time"
        : cheaper
          ? "Saves ₹" +
            saving +
            (afterCost <= budget ? " to fit" : " toward") +
            " your weekly budget"
          : saving > 0
            ? "Adds variety and saves ₹" + saving
            : saving < 0
              ? "Adds variety for ₹" + -saving + " more, within budget"
              : "Adds variety at the same cost";
      changes.push({
        day,
        slot: meal.key,
        from: original.name,
        to: meal.name,
        saving,
        reason,
      });
      return {
        ...meal,
        ruleId: faster
          ? "time.shorter"
          : cheaper
            ? "budget.lower"
            : "variety.swap",
        why:
          (faster
            ? "Shorter prep · "
            : cheaper
              ? "Lower cost · "
              : "More variety · ") + meal.why,
      };
    }),
  }));
  return {
    plan,
    optimization: {
      optimized: changes.length > 0,
      budgetTarget: budget,
      beforeCost,
      afterCost,
      withinBudget: !budget || weekCost(plan) <= budget,
      varietyScore: Math.max(0, 100 - varietyPenalty(chosen)),
      swaps: changes,
    },
  };
}
