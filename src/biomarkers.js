import { labs } from "./data.js";

// Unit labels are for transcription only. Only the original policy has stop rules.
const panels = {
  CBC: [
    ["WBC", "cells/µL", "leukocyte count", "total leucocyte count", "TLC"],
    ["RBC", "million/µL", "RBC count"],
    ["Platelets", "cells/µL", "platelet count"],
    ["Hematocrit", "%", "PCV", "haematocrit"],
    ["MCV", "fL"],
    ["MCH", "pg"],
    ["MCHC", "g/dL"],
  ],
  Lipids: [
    ["HDL", "mg/dL", "HDL cholesterol", "HDL-C"],
    ["Total cholesterol", "mg/dL", "cholesterol total"],
    ["Triglycerides", "mg/dL", "TG"],
    ["VLDL", "mg/dL", "VLDL cholesterol"],
  ],
  Thyroid: [
    ["Free T3", "pg/mL", "FT3"],
    ["Free T4", "ng/dL", "FT4"],
    ["Total T3", "ng/dL"],
    ["Total T4", "µg/dL"],
  ],
  Glucose: [
    ["HbA1c", "%", "glycated hemoglobin", "Hb A1c"],
    [
      "Random glucose",
      "mg/dL",
      "RBS",
      "random blood sugar",
      "random blood glucose",
    ],
  ],
  Vitamins: [
    ["Folate", "ng/mL", "folic acid"],
    ["Vitamin C", "mg/dL"],
    ["Vitamin A", "µg/dL"],
    ["Vitamin E", "mg/L"],
  ],
  Iron: [
    ["Ferritin", "ng/mL"],
    ["Serum iron", "µg/dL", "iron"],
    ["TIBC", "µg/dL"],
    ["Transferrin saturation", "%", "TSAT"],
  ],
  Liver: [
    ["ALT", "U/L", "SGPT"],
    ["AST", "U/L", "SGOT"],
    ["ALP", "U/L", "alkaline phosphatase"],
    ["Total bilirubin", "mg/dL", "bilirubin total"],
    ["Albumin", "g/dL"],
    ["GGT", "U/L"],
  ],
  Kidney: [
    ["Creatinine", "mg/dL", "serum creatinine"],
    ["Urea", "mg/dL"],
    ["BUN", "mg/dL"],
    ["eGFR", "mL/min/1.73m²"],
  ],
  Minerals: [
    ["Sodium", "mmol/L"],
    ["Potassium", "mmol/L"],
    ["Chloride", "mmol/L"],
    ["Calcium", "mg/dL"],
    ["Magnesium", "mg/dL"],
    ["Phosphorus", "mg/dL"],
  ],
};
export const registry = [
  ...labs.map(([name, unit], i) => ({
    name,
    unit,
    panel: ["CBC", "Vitamins", "Vitamins", "Lipids", "Glucose", "Thyroid"][i],
    aliases: [
      ["Hb", "Hgb", "Haemoglobin"],
      ["25(OH)D", "Vitamin D (25-OH)"],
      ["B12"],
      ["LDL cholesterol"],
      ["FBS", "FPG"],
      [],
    ][i],
    interpreted: true,
  })),
  ...Object.entries(panels).flatMap(([panel, rows]) =>
    rows.map(([name, unit, ...aliases]) => ({
      panel,
      name,
      unit,
      aliases,
      interpreted: false,
    })),
  ),
];
export const historyLabs = registry.map(({ name, unit }) => [name, unit]);
export const blank = () => registry.map(() => null);
export const measurementsOf = (values) =>
  Object.fromEntries(
    registry.flatMap(({ name, unit }, i) =>
      values[i] == null ? [] : [[name, { value: values[i], unit }]],
    ),
  );
const record = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
export const todayIST = (now = Date.now()) =>
  new Date(now + 19800000).toISOString().slice(0, 10);
export function validDate(date, now) {
  return (
    typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date &&
    date <= todayIST(now)
  );
}
export function normalize(input) {
  const numbers = blank(),
    serious = new Map(),
    conflicts = new Set(),
    dates = new Map(),
    seen = new Map();
  const invalid = { numbers, serious, conflicts, valid: false };
  if (Array.isArray(input)) {
    if (
      input.length !== labs.length ||
      !input.every((v) => v === null || Number.isFinite(v))
    )
      return invalid;
    input = measurementsOf(input);
  }
  if (!record(input)) return invalid;
  if (input.wellness === true && Object.keys(input).length === 1)
    return { ...invalid, valid: true, wellness: true };
  const docs = Object.hasOwn(input, "reports")
    ? input.reports
    : [{ measurements: input, date: "" }];
  if (
    !Array.isArray(docs) ||
    !docs.length ||
    docs.length > 12 ||
    ("reports" in input && Object.keys(input).length !== 1)
  )
    return invalid;
  for (const doc of docs) {
    if (
      !record(doc) ||
      Object.keys(doc).some((k) => !["measurements", "date"].includes(k))
    )
      return invalid;
    const { date = "", measurements } = doc;
    if (
      !record(measurements) ||
      !Object.keys(measurements).length ||
      typeof date !== "string" ||
      ((date || docs.length > 1) && !validDate(date))
    )
      return invalid;
    for (const [name, m] of Object.entries(measurements)) {
      const i = registry.findIndex((r) => r.name === name);
      if (
        i < 0 ||
        !record(m) ||
        Object.keys(m).length !== 2 ||
        m.unit !== registry[i].unit ||
        !Number.isFinite(m.value) ||
        m.value < 0
      )
        return invalid;
      if (labs[i]?.[4](m.value)) serious.set(i, m.value);
      const key = name + date;
      if (seen.has(key) && seen.get(key) !== m.value) conflicts.add(name);
      seen.set(key, m.value);
      if (!dates.has(name) || date > dates.get(name)) {
        numbers[i] = m.value;
        dates.set(name, date);
      }
    }
  }
  return { numbers, valid: !conflicts.size, serious, conflicts };
}
