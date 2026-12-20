import { labs } from "../data.js";

// Match the label first so digits in 25-OH and B12 cannot become results.
const patterns = [
  /\b(?:ha?emoglobin|hgb|hb)(?!\s*(?:a1c|electrophoresis))\b/i,
  /\b(?:25\s*[-( ]?(?:oh|hydroxy)\)?\s*[- ]?(?:vit(?:amin)?\.?\s*)?d|vit(?:amin)?\.?\s*d\s*(?:total\s*)?[(,\- ]*25\s*[-( ]?(?:oh|hydroxy))\b/i,
  /\b(?:vit(?:amin)?\.?\s*b\s*[- ]?12|b12|cobalamin)\b/i,
  /\b(?:ldl(?:\s*[- ]?\s*(?:cholesterol|chol|c))?|low density lipoprotein(?: cholesterol)?)\b/i,
  /\b(?:fasting\s+(?:blood |plasma )?(?:sugar|glucose)|(?:blood |plasma )?(?:glucose|sugar)\s*[,(:-]?\s*fasting|fbs|fpg|fbg)\b/i,
  /\b(?:tsh|thyroid stimulating hormone|thyrotropin)\b/i,
];
// Only metric-prefix and volume changes. Never infer analyte mass from molar units.
const scales = [
  { "g/dl": 1, "gm/dl": 1, "gms/dl": 1, "g/l": 0.1 },
  { "ng/ml": 1, "ug/l": 1 },
  { "pg/ml": 1, "ng/l": 1 },
  { "mg/dl": 1 },
  { "mg/dl": 1 },
  { "miu/l": 1, "uiu/ml": 1 },
];
const decimal = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const interval = new RegExp(
  "(" + decimal + ")\\s*(?:-|to)\\s*(" + decimal + ")",
  "i",
);
const measured = new RegExp(
  "^(" + decimal + ")\\s*(?:[HL]\\s+)?([a-zμµ]+\\s*\\/\\s*[a-z]+)(?![a-z/%µμ])",
  "i",
);
function parseRow(line) {
  if (typeof line.text !== "string" || line.text.length > 1200) return;
  const text = line.text
    .normalize("NFKC")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  const indices = patterns.map((p) => text.match(p));
  const i = indices.findIndex(Boolean);
  if (i < 0) return;
  const match = indices[i];
  const row = {
    text: (line.original ?? line.text).slice(0, 400),
    source: line.source,
    page: line.page,
    confidence: Number.isFinite(line.confidence) ? line.confidence : null,
    index: i,
    value: null,
    warning: "Check the result and unit manually.",
  };
  if (
    indices.filter(Boolean).length > 1 ||
    /hba1c|glycat|random|post[- ]?prandial|\b(?:ppbs|rbs|ogtt|hba1c|vldl)\b|non[- ]?hdl|total cholesterol|dihydroxy|1\s*,\s*25|\bd[23]\b|calcitriol|free t[34]/i.test(
      text,
    )
  )
    return row;
  if (
    /\b(?:ref(?:erence)?|normal|range|previous|target|desirable)\b/i.test(
      text.slice(0, match.index),
    )
  )
    return row;
  const tail = text
    .slice(match.index + match[0].length)
    .replace(
      /^(?:[\s:()|,*-]|(?:serum|plasma|blood|total|calculated|direct|ultrasensitive|ultra sensitive|result|CLIA|ECLIA|CMIA|HPLC|photometry|enzymatic|fasting|FBS|FPG|Hb|TSH|LDL-C)\b)+/i,
      "",
    );
  const range =
    tail.match(interval) ?? tail.match(/(?:<=?|>=?|≤|≥)\s*\d+(?:\.\d+)?/);
  if (range) row.range = range[0];
  if (
    /^(?:ref|normal|range|biological|desired|target|[<>≤≥])/i.test(tail) ||
    range?.index === 0
  )
    return row;
  const result = tail.match(measured);
  if (!result) {
    const unknown = tail.match(/^(\d+(?:\.\d+)?)\s+([^\s\d]+)/);
    if (unknown) {
      row.raw = unknown[1];
      row.unit = unknown[2];
    }
    return row;
  }
  row.raw = result[1];
  row.unit = result[2];
  if (/\b(?:ref(?:erence)?|range|normal)\b/i.test(tail) && !range) return row;
  const rest = tail
    .slice(result[0].length)
    .replace(interval, "")
    .replace(/(?:<=?|>=?|≤|≥)\s*\d+(?:\.\d+)?/g, "");
  if (
    /^[\s]*[%/µμ]/.test(rest) ||
    /\d/.test(rest) ||
    /^[^\d]*-\s*\d/.test(text.slice(match.index + match[0].length)) ||
    /\b(?:previous|prior|historical)\b/i.test(text)
  )
    return row;
  const unit = row.unit.toLowerCase().replace(/[µμ]/g, "u").replace(/\s/g, "");
  const scale = scales[i][unit];
  if (!scale)
    return {
      ...row,
      warning:
        "Unsupported unit. Enter the result in " +
        labs[i][1] +
        " after checking with your lab.",
    };
  const value = scale === 1 ? Number(row.raw) : Number(row.raw) / 10;
  if (!Number.isFinite(value)) return row;
  return { ...row, value, warning: null, converted: scale !== 1 };
}
// A missing test may be skipped. A detected row with an unreadable
// result must be resolved before any part of the report is confirmed.
export function reviewReady(fields, numbers) {
  return (
    !fields ||
    fields.every((f, i) => !f.rows.length || Number.isFinite(numbers[i]))
  );
}

export function parseMarkers(lines) {
  const groups = labs.map(() => []);
  for (const line of lines) {
    const row = parseRow(line);
    if (row) groups[row.index].push(row);
  }
  return groups.map((rows) => {
    if (!rows.length)
      return {
        value: null,
        warning: "No matching result. Enter manually.",
        rows: [],
      };
    if (rows.length !== 1)
      return {
        value: null,
        warning: "Multiple entries. Check which result applies.",
        rows,
      };
    return { value: rows[0].value, warning: rows[0].warning, rows };
  });
}

// Assemble columns on the same visual baseline without joining separate rows.
export function visualLines(parts, source, page) {
  const bands = [];
  for (const part of parts.sort((a, b) => a.y - b.y)) {
    if (!part.text?.trim()) continue;
    const last = bands.at(-1);
    if (
      last &&
      Math.abs(last[0].y - part.y) <=
        Math.min(part.height, last[0].height) * 0.42
    )
      last.push(part);
    else bands.push([part]);
  }
  return bands.map((band) => {
    const scores = band
      .map((p) => p.confidence)
      .filter((v) => Number.isFinite(v) && v >= 0 && v <= 100);
    return {
      source,
      page,
      x: band[0].x,
      y: band[0].y,
      height: band[0].height,
      text: band
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text.trim())
        .join(" "),
      confidence: scores.length ? Math.min(...scores) : null,
    };
  });
}
export function pdfLines(items, page) {
  return visualLines(
    items
      .filter((i) => i.str)
      .map((i) => ({
        text: i.str,
        x: i.transform[4],
        y: -i.transform[5],
        height: i.height || 10,
      })),
    "PDF.js",
    page,
  );
}

// Preserve the lab's own wording for additional observations. Never feed
// these snippets to the planner, account history or assistant.
export function otherFindings(lines = []) {
  const label =
    /^(?:non[- ]?hdl|hdl|vldl|total cholesterol|cholesterol|triglycerides?|lipoprotein|apolipoprotein|ha?emoglobin a1c|hba1c|rbc|wbc|red blood cells?|white blood cells?|total leucocyte count|platelets?|ha?ematocrit|pcv|mchc?|mcv|rdw|mpv|neutrophils?|lymphocytes?|monocytes?|eosinophils?|basophils?|esr|vit(?:amin)?\.?\s*[a-k]\d*|folate|folic acid|ferritin|iron|calcium|magnesium|zinc|sodium|potassium|chloride|creatinine|urea|uric acid|egfr|albumin|bilirubin|sgot|sgpt|alt|ast|crp|(?:free |total )?t[34])\b/i;
  return lines
    .filter(
      ({ text }) =>
        typeof text === "string" &&
        text.length <= 400 &&
        label.test(text.trim()) &&
        /\d/.test(text) &&
        !patterns.some((p) => p.test(text)),
    )
    .map(({ text, page }) => ({ text, page }));
}
