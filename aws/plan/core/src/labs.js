import limits from "./safety-policy.json" with { type: "json" };
("use strict");


// Illustrative adult ranges and conservative demo stops, never clinical triage.
export const labs = [
  ["Hemoglobin", "g/dL", 12, 16, null, "General physician"],
  ["Vitamin D", "ng/mL", 20, 50, null, "Endocrinologist"],
  ["Vitamin B12", "pg/mL", 200, 900, null, "General physician"],
  ["LDL", "mg/dL", 20, 100, null, "Physician or cardiologist"],
  ["Fasting glucose", "mg/dL", 70, 100, null, "Diabetologist"],
  ["TSH", "mIU/L", 0.4, 4, null, "Endocrinologist"],
];
for (const lab of labs) {
  const [min, max] = limits[lab[0]];
  lab[4] = (x) => x < min || (lab[0] === "Vitamin B12" ? x > max : x >= max);
}
