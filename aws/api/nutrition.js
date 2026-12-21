import { FoodError, once, providerJson, requireData } from "./foodProvider.js";

// Exact generic descriptions only. Do not infer a plant part or cooked state from search rank.
const descriptions = {
  Oats: ["Oats"],
  Rice: ["Rice, white, long-grain, regular, raw, unenriched"],
  Til: ["Seeds, sesame seeds, whole, dried"],
  Rajma: ["Beans, kidney, all types, mature seeds, raw"],

  Tomato: [
    "Tomatoes, red, ripe, raw, year round average",
    "Tomatoes, red, ripe, raw",
  ],
  Carrot: ["Carrots, raw"],
  Spinach: ["Spinach, raw"],
  Methi: ["Fenugreek leaves, raw", "Fenugreek, leaves, raw"],
  Onion: ["Onions, raw"],
  Ginger: ["Ginger root, raw"],
  Peas: ["Peas, green, raw"],
  Cabbage: ["Cabbage, raw"],
  Cauliflower: ["Cauliflower, raw"],
  Radish: ["Radishes, raw"],
  Beetroot: ["Beets, raw"],
  Cucumber: ["Cucumber, with peel, raw"],
  Guava: ["Guavas, common, raw"],
  Orange: ["Oranges, raw, all commercial varieties"],
  Banana: ["Bananas, raw"],
  Pomegranate: ["Pomegranates, raw"],
  Lemon: ["Lemons, raw, without peel"],
  Eggs: ["Egg, whole, raw, fresh"],
  Almonds: ["Nuts, almonds"],
  Peanuts: ["Peanuts, all types, raw"],
  Moong: ["Mung beans, mature seeds, raw"],
  Chana: ["Chickpeas (garbanzo beans, bengal gram), mature seeds, raw"],
  Masoor: ["Lentils, raw"],
  Besan: ["Chickpea flour (besan)"],
  Jowar: ["Sorghum grain"],
  Flax: ["Seeds, flaxseed"],
};
const fields = {
  Calories: [[1008, 2048, 2047], "kcal"],
  Protein: [[1003], "g"],
  Carbohydrates: [[1005], "g"],
  Fat: [[1004], "g"],
  Fibre: [[1079], "g"],
  Iron: [[1089], "mg"],
  Calcium: [[1087], "mg"],
  "Vitamin D": [[1114], "ug"],
  "Vitamin B12": [[1178], "ug"],
  "Vitamin C": [[1162], "mg"],
  Folate: [[1177], "ug"],
  Magnesium: [[1090], "mg"],
  Potassium: [[1092], "mg"],
  Sodium: [[1093], "mg"],
  Zinc: [[1095], "mg"],
  "Saturated fat": [[1258], "g"],
};
const types = ["Foundation", "SR Legacy"];
const normalize = (value) =>
  typeof value === "string"
    ? value
        .toLowerCase()
        .trim()
        .replace(/[,\s]+/g, " ")
    : "";
function matches(food, x) {
  return (
    types.includes(x?.dataType) &&
    Number.isSafeInteger(x.fdcId) &&
    x.fdcId > 0 &&
    descriptions[food].some((d) => normalize(d) === normalize(x.description))
  );
}
function nutrients(rows) {
  return Object.fromEntries(
    Object.entries(fields).map(([label, [ids, unit]]) => {
      for (const id of ids) {
        const found = rows.find(
          (x) =>
            x?.nutrient?.id === id &&
            x.nutrient.unitName?.toLowerCase().replace(/[µμ]/, "u") === unit &&
            Number.isFinite(x.amount) &&
            x.amount >= 0,
        );
        if (found)
          return [
            label,
            { amount: found.amount, unit: found.nutrient.unitName, id },
          ];
      }
      return [label, null];
    }),
  );
}
export async function cachedNutrition(food, store) {
  const hit = await store.read("fdc-v1:" + food);
  return hit?.food === food &&
    hit.source === "USDA FoodData Central" &&
    hit.basis === "100 g" &&
    matches(food, hit) &&
    hit.nutrients &&
    hit.expiresAt > Date.now()
    ? hit
    : null;
}
export function nutrition(food, store, io = {}) {
  if (!Object.hasOwn(descriptions, food))
    throw new FoodError(404, "unsupported");
  const key = "fdc-v1:" + food;
  return once(key, async () => {
    try {
      const hit = await cachedNutrition(food, store);
      if (hit) return hit;
    } catch {
      console.warn(JSON.stringify({ event: "nutrition", stage: "cache_read" }));
    }
    const signal = AbortSignal.timeout(8000);
    const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
    let match;
    // Keep alias retries and pagination inside one shared deadline.
    for (const query of descriptions[food]) {
      for (let pageNumber = 1; pageNumber <= 3; pageNumber++) {
        url.search = new URLSearchParams({
          query,
          dataType: types.join(","),
          pageSize: 50,
          pageNumber,
        });
        const data = await providerJson(url, io, signal);
        requireData(Array.isArray(data.foods));
        match = data.foods
          .filter((x) => matches(food, x))
          .sort(
            (a, b) => types.indexOf(a.dataType) - types.indexOf(b.dataType),
          )[0];
        if (
          match ||
          !data.foods.length ||
          !(Number(data.totalPages) > pageNumber)
        )
          break;
      }
      if (match) break;
    }
    if (!match) throw new FoodError(404, "no_match");
    const detail = await providerJson(
      new URL("/fdc/v1/food/" + match.fdcId, url),
      io,
      signal,
    );
    requireData(
      matches(food, detail) &&
        detail.fdcId === match.fdcId &&
        detail.dataType === match.dataType &&
        Array.isArray(detail.foodNutrients),
    );
    const values = nutrients(detail.foodNutrients);
    requireData(Object.values(values).some(Boolean));
    const ttl = 86400;
    const value = {
      food,
      source: "USDA FoodData Central",
      fdcId: detail.fdcId,
      description: detail.description,
      dataType: detail.dataType,
      basis: "100 g",
      confidence: "exact generic description",
      nutrients: values,
      expiresAt: Date.now() + ttl * 1000,
    };
    try {
      await store.write(key, value, ttl);
    } catch {
      console.warn(
        JSON.stringify({ event: "nutrition", stage: "cache_write" }),
      );
    }
    return value;
  });
}
