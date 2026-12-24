import { validDate, historyLabs as labs } from "./biomarkers.js";
export function snapshot(
  { confirmed, numbers, editNumbers, busy, demo, importer },
  date,
) {
  if (!confirmed || demo || busy || !validDate(date)) return null;
  numbers = editNumbers ?? numbers;
  const measurements = {};
  labs.forEach(([name, unit], i) => {
    if (Number.isFinite(numbers[i]) && numbers[i] >= 0)
      measurements[name] = { unit, value: numbers[i] };
  });
  return Object.keys(measurements).length
    ? {
        confirmed: true,
        measurements,
        date,
        source: importer.review?.source || "Manual",
      }
    : null;
}
export function series(rows, [name, unit]) {
  const sorted = rows
    .filter((r) => r.confirmed === true && validDate(r.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const read = (r) => {
    const m = r.measurements?.[name];
    return m?.unit === unit && Number.isFinite(m.value) && m.value >= 0
      ? m.value
      : null;
  };
  const byDate = new Map();
  for (const row of sorted) {
    const value = read(row);
    if (value == null) continue;
    if (!byDate.has(row.date)) byDate.set(row.date, new Set());
    byDate.get(row.date).add(value);
  }
  let prior = null;
  const previousByDate = new Map();
  for (const [date, values] of byDate) {
    if (values.size !== 1) {
      prior = null;
      continue;
    }
    previousByDate.set(date, prior);
    prior = { date, value: [...values][0] };
  }
  return sorted.map((row) => {
    const value = read(row),
      base = previousByDate.get(row.date),
      previous = base?.value ?? null;
    return {
      date: row.date,
      source: row.source,
      value,
      previous,
      previousDate: base?.date ?? null,
      difference:
        value == null || previous == null
          ? null
          : Number(Math.abs(value - previous).toPrecision(10)),
    };
  });
}
export function selectedProfile({ profile, options }, selected) {
  const { age, height, weight, city, goal, diet, health = {} } = profile;
  const { exclude, festival, budget } = options;
  const groups = {
    basic: {
      age: Number(age),
      height: Number(height),
      weight: Number(weight),
      city,
    },
    dietary: { goal, diet },
    health: Object.fromEntries(
      Object.entries(health).filter(
        ([k]) => !["medications", "supplements"].includes(k),
      ),
    ),
    meals: { exclude, festival },
    budget,
  };
  return Object.fromEntries(
    Object.entries(groups).filter(([k]) => selected[k]),
  );
}
