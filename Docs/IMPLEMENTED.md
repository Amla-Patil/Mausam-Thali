# Implemented

## This branch

No features yet. Setup only:

| File | Change |
| --- | --- |
| `CLAUDE.md` | New: branch working rules |
| `Docs/PLAN_OVERVIEW.md`, `Docs/IMPLEMENTED.md`, `Docs/NEXT_STEPS.md` | New: tracking docs |
| `.gitignore` (shared) | Added `graphify-out/` |

## Inherited from `main` (`88795e1`)

| Area | Paths |
| --- | --- |
| Weather Lambda and provider | `aws/weather/index.js`, `aws/weather/provider.mjs` |
| Plan, agent, safety log, prices API | `aws/api/index.js`, `aws/api/prices.js` |
| Planner and meal rules | `src/planner.js`, `src/mealRules.js`, `src/data.js` |
| Budget, festivals, plan diff | `src/adapt.js` |
| Weather classification and scenes | `src/conditions.js`, `src/Seasons.jsx`, `src/WeatherCanvas.jsx`, `src/weatherEngine.js` |
| Shopping list | `src/shopping.js` |
| App shell and screens | `src/main.jsx`, `src/Plans.jsx`, `src/Studio.jsx` |
| Cloud | `aws/template.yaml`, `aws/local.cjs`, `scripts/sync.cjs` |

## Test status

2026-12-20, Windows, Node 26.14.0 (the README and Lambda runtime use Node 24).

`npm ci && npm test`: **pass**, exit 0, 9 PASS lines, 0 npm vulnerabilities reported. The sync step left no tracked changes.

Not run: Python browser tests (`tests/*.py`), any AWS deployment or live API call.
