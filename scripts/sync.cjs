// Only copy public deterministic modules into the deployment package.
const fs = require("node:fs");
fs.mkdirSync("aws/api/core", { recursive: true });
for (const file of [
  "planner.js",
  "biomarkers.js",
  "healthSafety.js",
  "clinical-policy.json",
  "mealRules.js",
  "data.js",
  "conditions.js",
  "adapt.js",
  "guard.js",
  "assistantPolicy.js",
  "safety-policy.json",
]) {
  fs.writeFileSync(
    "aws/api/core/" + file,
    fs
      .readFileSync("src/" + file, "utf8")
      .replace("../aws/weather/provider.mjs", "../provider.mjs"),
  );
}
fs.copyFileSync("aws/weather/provider.mjs", "aws/api/provider.mjs");
