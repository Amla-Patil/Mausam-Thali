import { registry } from "../biomarkers.js";
import { parseMarkers } from "./markers.js";
const number = /^(?:\d+\.?\d*|\.\d+)$/;
const clean = (s) => s.toLowerCase().replace(/[μµ]/g, "u");
const lookup = (label) =>
  registry.findIndex(({ name, aliases }) =>
    [name, ...aliases].some((x) => clean(x) === clean(label)),
  );
export function readPanel(lines, csv = false) {
  const fields = csv ? [] : parseMarkers(lines);
  const unknown = [];
  for (let i = fields.length; i < registry.length; i++)
    fields.push({ value: null, rows: [] });
  function add(i, line, raw, unit) {
    if (i < 0) {
      unknown.push(line.text.slice(0, 400));
      return;
    }
    const f = fields[i];
    f.rows.push({ ...line, raw, unit });
    const ok =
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
      s.length > 1200 ||
      /^(?:ref(?:erence)?|normal|range|target)\b/i.test(s)
    )
      continue;
    const label = s.match(
      /^([a-z][a-z0-9 ()%.,/-]*?)\s*[:|]?\s+([<>≤≥]?\s*(?:\d+(?:\.\d+)?|\.\d+))\s*([^\s]+)?/i,
    );
    if (!label) {
      if (
        /\d/.test(s) &&
        /(?:mg|ng|pg|g|iu|mmol)\s*\/\s*(?:l|dl|ml)\b/i.test(s) &&
        !fields.some((f) =>
          f.rows.some((r) => r.text === line.text.slice(0, 400)),
        )
      )
        unknown.push(s.slice(0, 400));
      continue;
    }
    const i = lookup(label[1].trim());
    if (i >= 0 && registry[i].interpreted) {
      if (!fields[i].rows.some((r) => r.text === line.text.slice(0, 400)))
        unknown.push(s.slice(0, 400));
      continue;
    }
    if (i < 0) {
      if (
        !fields.some((f) =>
          f.rows.some((r) => r.text === line.text.slice(0, 400)),
        ) &&
        /[%/]/.test(label[3] || "")
      )
        unknown.push(s.slice(0, 400));
      continue;
    }
    add(i, line, label[2], label[3] || "");
  }
  if (unknown.length > 100 || fields.some((f) => f.rows.length > 100))
    throw Error();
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
    rows.map((text) => ({ text, source: "CSV" })),
    true,
  );
}
