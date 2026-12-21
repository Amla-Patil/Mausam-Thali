import { seasonOf } from "./core/season.js";
// Only enumerated, eligible food IDs cross the model boundary. No report or free text.
import { normalize, validDate } from "./core/biomarkers.js";
import { evaluateHealth, eligible } from "./core/healthSafety.js";
import { getCity } from "./cities.mjs";
import { dateAt } from "./provider.mjs";

export function requireInput(ok, code = "INPUT") {
  if (!ok) throw Object.assign(new Error("Invalid input"), { code });
}
const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const only = (x, keys) =>
  x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.keys(x).every((k) => keys.includes(k));
const slots = ["Breakfast", "Lunch", "Snack", "Dinner"];
const groups = {
  grain: ["Oats", "Jowar", "Rice", "Bajra", "Ragi"],
  protein: ["Moong", "Masoor", "Paneer", "Eggs", "Chicken", "Fish"],
  vegetable: [
    "Carrot",
    "Spinach",
    "Peas",
    "Tomato",
    "Cabbage",
    "Cauliflower",
    "Beetroot",
    "Methi",
  ],
  fruit: ["Guava", "Orange", "Banana", "Pomegranate", "Amla"],
};
const methods = ["porridge", "grain bowl", "stew"];
const ingredients = Object.values(groups).flat();
export function checkProfile(p) {
  requireInput(
    only(p, [
      "city",
      "diet",
      "goal",
      "servings",
      "budget",
      "minutes",
      "health",
      "reports",
      "confirmed",
      "rates",
    ]),
  );
  const city = getCity(p.city);
  requireInput(
    city &&
      city.name === p.city &&
      ["Veg", "Eggs", "Non-veg"].includes(p.diet) &&
      ["Variety", "Lower cost", "Quick preparation"].includes(p.goal) &&
      int(p.servings, 1, 10) &&
      int(p.budget, 0, 1000000) &&
      int(p.minutes, 5, 180) &&
      Array.isArray(p.reports) &&
      p.reports.length <= 12 &&
      p.confirmed === true &&
      only(p.health, [
        "allergies",
        "intolerances",
        "prescribed",
        "exclusions",
        "conditions",
        "limitations",
      ]) &&
      only(p.rates, ingredients) &&
      Object.values(p.rates).every(
        (x) => Number.isFinite(x) && x > 0 && x <= 100000,
      ),
  );
  const safety = evaluateHealth(p.health, p.diet);
  requireInput(!safety.paused, "REVIEW");
  if (p.reports.length) {
    requireInput(p.reports.every((r) => validDate(r?.date)));
    const data = normalize({ reports: p.reports });
    requireInput(data.valid && data.serious.size === 0, "REVIEW");
  }
  const choices = Object.fromEntries(
    Object.entries(groups).map(([k, foods]) => [
      k,
      foods.filter((f) => eligible([f], safety)),
    ]),
  );
  requireInput(
    Object.values(choices).every((list) => list.length),
    "REVIEW",
  );
  return { choices, safety, city };
}
export function marketRates(p, market, now) {
  const rates = {};
  if (
    market?.city === p.city &&
    market.source === "Agmarknet" &&
    Date.parse(market.expiresAt) > now
  ) {
    for (const [food, q] of Object.entries(market.prices || {})) {
      const age = now - Date.parse(q.date + "T00:00:00+05:30");
      if (
        ingredients.includes(food) &&
        q.unitAssumed === false &&
        q.unit === "INR/kg" &&
        q.district === p.city &&
        age >= 0 &&
        age < 72 * 3600000 &&
        Number.isFinite(q.rate) &&
        q.rate > 0 &&
        q.marketCount > 0
      )
        rates[food] = {
          rate: q.rate,
          date: q.date,
          source: "Agmarknet wholesale",
          markets: q.marketCount,
          names: q.markets,
          commodities: q.commodities,
        };
    }
  }
  for (const [food, rate] of Object.entries(p.rates))
    rates[food] = { rate, source: "Your price", date: dateAt(now) };
  return rates;
}
export function prepare(p, feed, market, now) {
  const { choices, safety, city } = checkProfile(p);
  const age = now - Date.parse(feed?.fetchedAt);
  requireInput(
    feed?.city === p.city &&
      feed.scale === "US AQI" &&
      !feed.stale &&
      age >= -300000 &&
      age <= 45 * 60000 &&
      feed.days?.length === 7 &&
      feed.days.every(
        (d, i) =>
          d.date === dateAt(now, i) &&
          d.hours?.length === 24 &&
          d.hours.every(
            (h) => Number.isFinite(h.temp) && Number.isInteger(h.code),
          ),
      ),
    "WEATHER",
  );
  const rates = marketRates(p, market, now);
  const days = feed.days.map((d) => ({
    date: d.date,
    air: [8, 13, 16, 19].map((i) =>
      d.hours[i].aqi == null
        ? "unknown"
        : d.hours[i].aqi > 100
          ? "poor"
          : "moderate or better",
    ),
    temperatures: [8, 13, 16, 19].map((i) => d.hours[i].temp),
    rain: d.hours.some((h) => h.rainfall > 0 || h.code >= 51),
  }));
  const safeRates = Object.fromEntries(
    Object.values(choices)
      .flat()
      .filter((f) => rates[f])
      .map((f) => [f, rates[f].rate]),
  );
  return {
    p,
    choices,
    safety,
    days,
    rates,
    feed,
    context: {
      city: city.name,
      region: city.region,
      season: seasonOf(days[0].date),
      observedProduce: Object.keys(safeRates).filter(
        (n) => rates[n].source === "Agmarknet wholesale",
      ),
      days,
      choices,
      methods,
      goal: p.goal,
      servings: p.servings,
      weeklyINR: p.budget || null,
      minutes: p.minutes,
      INRperKg: safeRates,
    },
  };
}
const nutrientFields = ["Calories", "Protein", "Carbohydrates", "Fat", "Fibre"];
const completeSum = (values) =>
  values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) : null;
export function summarize(items) {
  return {
    cost: completeSum(items.map((x) => x.cost)),
    nutrition: Object.fromEntries(
      nutrientFields.map((k) => [
        k,
        completeSum(items.map((x) => x.nutrition[k])),
      ]),
    ),
  };
}
export function compose(ctx, codes, previous, locks = []) {
  const { p, choices, safety, rates, days } = ctx;
  requireInput(
    Array.isArray(codes) &&
      codes.length === 28 &&
      codes.every((c) => typeof c === "string" && /^\d{5}$/.test(c)),
    "MODEL",
  );
  requireInput(Array.isArray(locks) && locks.every((i) => int(i, 0, 27)));
  const servings = p.servings;
  return codes.map((code, i) => {
    const slot = slots[i % 4],
      date = days[Math.floor(i / 4)].date;
    const [a, b, c, d, e] = code.split("").map(Number);
    const grain = choices.grain[a],
      protein = choices.protein[b],
      veg = choices.vegetable[c],
      fruit = choices.fruit[d],
      method = methods[e];
    requireInput(grain && protein && veg && fruit && method, "MODEL");
    const snack = slot === "Snack";
    let meal = {
      slot,
      date,
      method: snack ? "fresh fruit" : method,
      portions: snack
        ? { [fruit]: 150 }
        : {
            [grain]: 65,
            [protein]:
              protein === "Eggs"
                ? 100
                : ["Moong", "Masoor"].includes(protein)
                  ? 50
                  : 100,
            [veg]: 100,
          },
    };
    const old = previous?.meals?.[i];
    if (
      locks.includes(i) &&
      old?.date === date &&
      old.slot === slot &&
      eligible(Object.keys(old.portions), safety)
    ) {
      meal = {
        slot,
        date,
        method: old.method,
        portions: old.portions,
        locked: true,
      };
    }
    const ids = Object.keys(meal.portions);
    requireInput(eligible(ids, safety), "REVIEW");
    const [g, pr, v] = ids;
    meal.name = snack ? g : [g, pr, v].join(" · ") + " " + meal.method;
    meal.instructions = snack
      ? [
          "Wash the fruit thoroughly. Remove any peel, stones or seeds as appropriate and slice.",
        ]
      : [
          "Rinse " +
            g +
            ". Cook in water according to its package directions until tender.",
          "Wash and chop " + v + ". Steam until tender.",
          {
            Chicken: "Cook chicken separately to 74°C at its centre.",
            Fish: "Cook fish separately to 63°C at its centre and remove bones.",
            Eggs: "Boil the eggs until the whites and yolks are firm.",
            Paneer: "Cube pasteurized paneer and heat thoroughly.",
          }[pr] ||
            "Rinse " +
              pr +
              " and boil separately until fully cooked and tender.",
          {
            "grain bowl":
              "Layer the cooked ingredients in a bowl and serve warm.",
            porridge:
              "Simmer the grain in extra water until soft. Fold in the cooked vegetables and protein.",
            stew: "Combine in a pot with water and simmer together until hot.",
          }[meal.method],
        ];
    meal.minutes = snack ? 5 : meal.method === "grain bowl" ? 25 : 35;
    meal.why = meal.locked
      ? "Kept at your request"
      : snack
        ? "Fruit from your allowed list"
        : days[Math.floor(i / 4)].rain && meal.method === "stew"
          ? "Warm preparation on a rainy day"
          : "Matches your dietary and exclusion filters";
    meal.changedFrom = old && old.name !== meal.name ? old.name : null;
    return meal;
  });
}
export function calculate(ctx, meals, records) {
  const { p, rates, feed } = ctx;
  const quantities = {};
  const item = (food, grams) => {
    const hit = records[food],
      q = rates[food];
    const nutrition = Object.fromEntries(
      nutrientFields.map((k) => [
        k,
        Number.isFinite(hit?.nutrients?.[k]?.amount)
          ? (hit.nutrients[k].amount * grams) / 100
          : null,
      ]),
    );
    return {
      food,
      grams,
      quote: q || null,
      cost: q ? (grams * q.rate) / 1000 : null,
      nutrition,
      fdcId: hit?.fdcId ?? null,
    };
  };
  const rows = meals.map((m) => {
    const parts = Object.entries(m.portions).map(([food, g]) => {
      const grams = g * p.servings;
      quantities[food] = (quantities[food] || 0) + grams;
      return item(food, grams);
    });
    return { ...m, ...summarize(parts) };
  });
  const shopping = Object.entries(quantities).map(([food, g]) => item(food, g));
  return {
    city: p.city,
    servings: p.servings,
    weatherAt: feed.fetchedAt,
    meals: rows,
    shopping,
    days: feed.days.map((d, i) => ({
      date: d.date,
      ...summarize(rows.slice(i * 4, i * 4 + 4)),
    })),
    ...summarize(shopping),
  };
}
