import { foods } from "./data.js";
import { gramsFor } from "./mealRules.js";
export const festivals = {
  sankranti: {
    label: "Makar Sankranti · Maharashtra",
    name: "Tilgul",
    items: ["Til", "Jaggery"],
  },
  lohri: {
    label: "Lohri · Punjab",
    name: "Peanuts and rewari",
    items: ["Peanuts", "Til", "Jaggery"],
  },
};
export function weekCost(plan) {
  return plan.reduce((s, d) => s + d.meals.reduce((t, m) => t + m.cost, 0), 0);
}
export function adapt(
  plan,
  report,
  make,
  swaps,
  { exclude = [], festival = "", budget = 0, prices = {} } = {},
) {
  const avoid = new Set(exclude),
    candidates = [],
    feast = festivals[festival];
  function prepare(m) {
    let items = m.items.slice();
    if (items.some((n) => avoid.has(n))) {
      const available = [
        "Moong",
        "Chana",
        "Masoor",
        "Rajma",
        "Bajra",
        "Rice",
        "Carrot",
        "Peas",
        "Guava",
        "Orange",
        "Jowar",
        "Poha",
        "Amla",
        "Cabbage",
        "Besan",
        "Ragi",
        "Tomato",
        "Dalia",
      ].filter((n) => !avoid.has(n) && !items.includes(n));
      items = items.map((n) => (avoid.has(n) ? available.shift() : n));
      if (items.includes(undefined)) return null;
      m = {
        ...m,
        name: items.slice(0, 3).join(" & ") + " bowl",
        why: "Adapted to your exclusions. Check all ingredients before preparing.",
        ruleId: "ingredient.excluded",
      };
    }
    const costs = items.map((n) =>
      Math.ceil(((prices[n]?.rate ?? foods[n].price) * gramsFor(n)) / 1000),
    );
    return {
      ...m,
      items,
      rates: items.map((n) => prices[n]?.rate ?? foods[n].price),
      costs,
      cost: costs.reduce((a, b) => a + b, 0),
      ruleId: m.ruleId || "menu." + m.mode,
    };
  }
  for (const [i, d] of plan.entries()) {
    for (let j = 0; j < 4; j++) {
      const id = i + "-" + j,
        original = d.meals[j];
      let m = original;
      if (
        !i &&
        j === 2 &&
        feast &&
        !report.flagged.length &&
        !feast.items.some((x) => avoid.has(x))
      ) {
        m = {
          ...m,
          name: feast.name,
          items: feast.items,
          why: "Your festival choice · Share a small serving with family.",
          ruleId: "festival." + festival,
        };
      }
      d.meals[j] = prepare(m);
      if (!d.meals[j]) return [];
      if (budget > 0 && m === original && !(id in swaps)) {
        let best = d.meals[j];
        for (const k of [1, 2]) {
          const option = prepare(make(i, j, k));
          if (option && option.cost < best.cost) best = option;
        }
        const saving = d.meals[j].cost - best.cost;
        if (saving > 0) candidates.push({ i, j, best, saving });
      }
    }
  }
  // Each slot is independent. Largest savings first minimizes the number of edits.
  let total = weekCost(plan);
  for (const { i, j, best, saving } of candidates.sort(
    (a, b) => b.saving - a.saving,
  )) {
    if (total <= budget) break;
    plan[i].meals[j] = {
      ...best,
      ruleId: "budget.lower",
      why: "Lower cost · " + best.why,
    };
    total -= saving;
  }
  return plan;
}
export function diffPlans(a, b) {
  if (a?.length !== 7 || b?.length !== 7) return null;
  const changes = [],
    movement = [];
  b.forEach((d, i) => {
    const last = a[i];
    d.meals.forEach((m, j) => {
      const old = last.meals[j];
      if (old.name === m.name && old.items.join() === m.items.join()) return;
      const reason =
        m.mode !== old.mode
          ? m.weather + " weather"
          : m.ruleId === "budget.lower"
            ? "Lower cost"
            : old.ruleId === "budget.lower"
              ? "Budget adjustment"
              : [m, old].some((x) => x.ruleId.startsWith("festival."))
                ? "Festival choice"
                : [m, old].some((x) => x.ruleId === "ingredient.excluded")
                  ? "Ingredient preference"
                  : "Meal swap";
      changes.push({
        day: i,
        slot: m.key,
        from: old.name,
        to: m.name,
        ruleId: m.ruleId,
        contextChange: reason,
      });
    });
    if (last.routine[0] !== d.routine[0]) {
      const w = d.weather;
      movement.push({
        day: i,
        slot: "Move",
        from: last.routine[0],
        to: d.routine[0],
        ruleId: "move.weather",
        contextChange: w.chilly
          ? "Cold morning"
          : w.aqi > 100
            ? "High AQI"
            : w.inside
              ? "Indoor conditions"
              : "Outdoor conditions restored",
      });
    }
  });
  return {
    changes,
    movement,
    unchanged: 28 - changes.length,
    delta: weekCost(b) - weekCost(a),
  };
}
