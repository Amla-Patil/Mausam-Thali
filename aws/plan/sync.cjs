// Copies the planner core into this Lambda package, mirroring repo paths so imports still resolve.
// Run before `sam build`. At merge, add healthSafety.js and clinical-policy.json here.
const fs = require("node:fs");
const path = require("node:path");

const same = (file) => [file, file];
const files = [
  ...[
    "planner.js",
    "mealRules.js",
    "data.js",
    "conditions.js",
    "adapt.js",
    "services.js",
    "safety-policy.json",
    "planning/cities.js",
    "planning/pricesAdapter.js",
    "planning/safetyAdapter.js",
    "planning/replan.js",
    "planning/optimizer.js",
    "planning/regionalFoods.js",
    "planning/festivals.js",
    "planning/exercise.js",
    "planning/substituteRules.js",
  ].map((name) => same("src/" + name)),
  same("aws/weather/provider.mjs"),
  ["src/planning/cities.js", "aws/weather/cities.mjs"],
];

if (require.main === module)
  for (const [from, to] of files) {
    const target = path.join(__dirname, "core", to);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "../..", from), target);
  }

module.exports = { files };
