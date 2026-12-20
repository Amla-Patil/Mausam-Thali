# Report fields

The first six fields have prototype planning rules. The remaining fields support transcription and history. Match the test, unit, date and specimen context against the original laboratory document. The parser does not verify specimen identity. If context is missing or incompatible, leave the field blank and seek clarification. Fasting glucose requires an explicit fasting label. Vitamin D in free text requires a 25-OH label. Bare vitamin D, D2, D3 and calcitriol are not interchangeable.

These are registry labels and aliases. OCR recognition differs from structured CSV. Conversions in src/reports/markers.js are limited to the analyte-specific prefixes and volumes in its scales table. Unknown units and duplicate candidates require review. Do not infer reference intervals from the catalogue.

|Panel|Label|Unit|Registry aliases|Planning rule|
|---|---|---|---|---|
CBC | Hemoglobin | g/dL | Hb, Hgb, Haemoglobin | Yes
Vitamins | Vitamin D | ng/mL | 25(OH)D, Vitamin D (25-OH) | Yes
Vitamins | Vitamin B12 | pg/mL | B12 | Yes
Lipids | LDL | mg/dL | LDL cholesterol | Yes
Glucose | Fasting glucose | mg/dL | FBS, FPG | Yes
Thyroid | TSH | mIU/L | — | Yes
CBC | WBC | cells/µL | leukocyte count, total leucocyte count, TLC | No
CBC | RBC | million/µL | RBC count | No
CBC | Platelets | cells/µL | platelet count | No
CBC | Hematocrit | % | PCV, haematocrit | No
CBC | MCV | fL | — | No
CBC | MCH | pg | — | No
CBC | MCHC | g/dL | — | No
Lipids | HDL | mg/dL | HDL cholesterol, HDL-C | No
Lipids | Total cholesterol | mg/dL | cholesterol total | No
Lipids | Triglycerides | mg/dL | TG | No
Lipids | VLDL | mg/dL | VLDL cholesterol | No
Thyroid | Free T3 | pg/mL | FT3 | No
Thyroid | Free T4 | ng/dL | FT4 | No
Thyroid | Total T3 | ng/dL | — | No
Thyroid | Total T4 | µg/dL | — | No
Glucose | HbA1c | % | glycated hemoglobin, Hb A1c | No
Glucose | Random glucose | mg/dL | RBS, random blood sugar, random blood glucose | No
Vitamins | Folate | ng/mL | folic acid | No
Vitamins | Vitamin C | mg/dL | — | No
Vitamins | Vitamin A | µg/dL | — | No
Vitamins | Vitamin E | mg/L | — | No
Iron | Ferritin | ng/mL | — | No
Iron | Serum iron | µg/dL | iron | No
Iron | TIBC | µg/dL | — | No
Iron | Transferrin saturation | % | TSAT | No
Liver | ALT | U/L | SGPT | No
Liver | AST | U/L | SGOT | No
Liver | ALP | U/L | alkaline phosphatase | No
Liver | Total bilirubin | mg/dL | bilirubin total | No
Liver | Albumin | g/dL | — | No
Liver | GGT | U/L | — | No
Kidney | Creatinine | mg/dL | serum creatinine | No
Kidney | Urea | mg/dL | — | No
Kidney | BUN | mg/dL | — | No
Kidney | eGFR | mL/min/1.73m² | — | No
Minerals | Sodium | mmol/L | — | No
Minerals | Potassium | mmol/L | — | No
Minerals | Chloride | mmol/L | — | No
Minerals | Calcium | mg/dL | — | No
Minerals | Magnesium | mg/dL | — | No
Minerals | Phosphorus | mg/dL | — | No
