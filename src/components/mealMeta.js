// Pure presentation helpers derived strictly from src/data.js (no invented macros or calories).
import { foods } from "../data.js";

export function mealNutrients(items = [], max = 3) {
  const seen = new Set();
  const out = [];
  for (const name of items) {
    const raw = foods[name]?.nutrients;
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const label = formatNutrient(part.trim());
      if (label && !seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
      if (out.length >= max) return out;
    }
  }
  return out;
}

function formatNutrient(token) {
  if (!token) return "";
  const map = {
    C: "Vitamin C",
    D: "Vitamin D",
    B12: "Vitamin B12",
    iron: "Iron",
    calcium: "Calcium",
    fibre: "Fibre",
    protein: "Protein",
    folate: "Folate",
    carotene: "Beta-carotene",
    potassium: "Potassium",
    carbohydrate: "Carbs",
    fat: "Healthy fats",
  };
  return map[token] ?? "";
}

export function triggerLabel(type) {
  const map = {
    aqi: "Air quality",
    weather: "Weather",
    city: "City",
    price: "Price",
    festival: "Festival",
    date: "Forecast roll",
    budget: "Budget",
    exclusion: "Exclusion",
    lock: "Locked meal",
    plan: "Rebalance",
  };
  return map[type] ?? type ?? "Update";
}
