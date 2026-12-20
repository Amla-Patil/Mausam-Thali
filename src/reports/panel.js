import { registry } from "../biomarkers.js";
import { parseMarkers, otherFindings } from "./markers.js";

const number = /^(?:\d+\.?\d*|\.\d+)$/;
const clean = (s) => s.toLowerCase().replace(/[μµ]/g, "u");
const names = new Map();
for (const [i, entry] of registry.entries())
  for (const name of [entry.name, ...entry.aliases]) names.set(clean(name), i);
const lookup = (label) => names.get(clean(label)) ?? -1;
const labels = [...names.keys()].sort((a, b) => b.length - a.length);
const labLike =
  /\b(?:blood|glucose|sugar|fbs|fasting|vitamin|cholesterol|thyroid|ha?emoglobin|iron|serum|platelets?|ldl|hdl|tsh)\b/i;
const unitLike = /[%/µμ]|\b(?:iu|mmol|mg|ng|pg|ug)\b/i;
const ignored =
  /^(?:patient|name|age|id|dob|page|date|report (?:number|id)|ref(?:erence)?|normal|range|target)\b/i;

// Only combine vertically adjacent, aligned fragments that form one measurement.
// A neighbouring label, floating reference interval or different page is a boundary.
export function reconstruct(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i],
      b = lines[i + 1];
    const height = Math.max(a.height || 0, b?.height || 0);
    if (
      !b ||
      !height ||
      a.page !== b.page ||
      a.source !== b.source ||
      !["Tesseract.js", "AWS Textract"].includes(a.source) ||
      !(
        b.y > a.y &&
        b.y - a.y <= 3.5 * height &&
        Math.abs(a.x - b.x) <= 2 * height
      )
    ) {
      out.push(a);
      continue;
    }
    const first = a.text.trim(),
      second = b.text.trim();
    const combined = first + " " + second;
    const fragment =
      /^(?:\d+(?:\.\d+)?\s*)?(?:[a-zµμ]+\/[a-zµμ]+|%)$/i.test(second) ||
      (/^(?:fasting(?: blood| plasma)?|ldl|vitamin|total|free)$/i.test(first) &&
        /^(?:glucose|sugar|cholesterol|t[34]|d\s*\(25-oh\)|b12)\s+\d/i.test(
          second,
        ));
    if (
      !fragment ||
      ignored.test(first) ||
      unitLike.test(first) ||
      !isSingleReading(combined)
    ) {
      out.push(a);
      continue;
    }
    const scores = [a.confidence, b.confidence].filter(Number.isFinite);
    out.push({
      ...a,
      text: combined,
      original: first + "\n" + second,
      confidence: scores.length ? Math.min(...scores) : null,
    });
    i++;
  }
  return out;
}
function isSingleReading(text) {
  const candidates = parseMarkers([{ text }]).filter((f) => f.value != null);
  if (candidates.length === 1) return true;
  const match = text.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s+(\S+)$/);
  const entry = match && registry[lookup(match[1])];
  return entry && !entry.interpreted && clean(match[3]) === clean(entry.unit);
}

export function readPanel(input, csv = false) {
  const lines = csv ? input : reconstruct(input);
  const fields = csv ? [] : parseMarkers(lines);
  const unknown = [];
  for (let i = fields.length; i < registry.length; i++)
    fields.push({ value: null, rows: [] });
  function flag(line) {
    if (unknown.length >= 100) throw Error();
    unknown.push(
      (line.page ? "Page " + line.page + " · " : "") + line.text.slice(0, 400),
    );
  }
  function add(i, line, raw, unit, ambiguous = false) {
    if (i < 0) {
      flag(line);
      return;
    }
    const f = fields[i];
    if (f.rows.length >= 100) throw Error();
    f.rows.push({ ...line, text: line.original ?? line.text, raw, unit });
    const ok =
      !ambiguous &&
      number.test(raw) &&
      Number.isFinite(Number(raw)) &&
      clean(unit) === clean(registry[i].unit);
    f.value = f.rows.length === 1 && ok ? Number(raw) : null;
    f.warning =
      f.rows.length > 1
        ? "Multiple results. Resolve with your lab before entering a value."
        : !ok
          ? "Check the measurement and unit manually."
          : null;
  }
  const parsed = new Set(
    fields.flatMap((f) => f.rows.map((r) => r.page + "|" + r.text)),
  );
  for (const line of lines) {
    const s = line.text.trim();
    if (csv) {
      const cells = s.split(",").map((x) => x.trim());
      if (cells.length !== 3) throw Error();
      add(lookup(cells[0]), line, cells[1], cells[2]);
      continue;
    }
    if (
      !s ||
      ignored.test(s) ||
      parsed.has(line.page + "|" + (line.original ?? line.text).slice(0, 400))
    )
      continue;
    if (s.length > 1200) {
      flag(line);
      continue;
    }
    const normalized = clean(s);
    const label = labels.find(
      (key) =>
        normalized.startsWith(key) &&
        /^[\s:|]|^$/.test(normalized.slice(key.length)),
    );
    const i = label ? lookup(label) : -1;
    if (i >= 0 && !registry[i].interpreted) {
      const tail = s
        .slice(label.length)
        .trim()
        .replace(/^[:|]\s*/, "");
      const result = tail.match(
        /^(\d+(?:\.\d+)?|\.\d+)\s*([^\s\d][^\s]*)(?:\s+(.+))?$/,
      );
      const extra = result?.[3];
      const range = extra?.match(
        /^(?:ref(?:erence)?(?: range)?\s*:?\s*)?(\d+(?:\.\d+)?\s*(?:-|–|to)\s*\d+(?:\.\d+)?)$/i,
      );
      add(
        i,
        { ...line, range: range?.[1] },
        result?.[1] ?? "",
        result?.[2] ?? "",
        !!extra && !range,
      );
      continue;
    }
    if (
      i >= 0 ||
      otherFindings([line]).length ||
      (/\d/.test(s) && (labLike.test(s) || unitLike.test(s)))
    )
      flag(line);
  }
  return { fields, unknown };
}
export function csvPanel(text) {
  const rows = text.trim().split(/\r?\n/);
  if (
    rows.shift().trim().toLowerCase() !== "test,value,unit" ||
    !rows.length ||
    rows.length > 100
  )
    throw Error();
  return readPanel(
    rows.map((text) => ({ text, source: "CSV", page: 1 })),
    true,
  );
}
