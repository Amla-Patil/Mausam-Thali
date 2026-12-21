import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const files = readdirSync("dist", { recursive: true });
assert(files.includes("index.html"));
assert(!files.some((x) => /sample|fixture|\.map$|\.csv$/i.test(x)));
const code = files
  .filter((x) => /^assets[\\/].*\.js$/.test(x))
  .map((x) => readFileSync("dist/" + x, "utf8"))
  .join("");
assert(code.includes("Your personal kitchen"));
assert.doesNotMatch(
  code,
  /mausam\.invalid|Deccan Family Care|Explore with fictional|Sample report \(some|safety demo|Connected demo|Sample call|07:00|18:00|Demo mode|Sample weather|Sample report|Try demo|AKIA[A-Z0-9]{16}|BEGIN PRIVATE KEY/i,
);
console.log("PASS consumer entry and artifact checks");
