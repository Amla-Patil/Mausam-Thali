# Implemented

## This branch

### Task 1: integration adapters (2026-12-20)

| File | What it does |
| --- | --- |
| `src/planning/cities.js` | Pune, Mumbai, Delhi: coordinates, region, time zone, festival ids; `getCity()` |
| `src/planning/pricesAdapter.js` | `getPrices(city)` with 5 s timeout, validation and catalogue fallback |
| `src/planning/safetyAdapter.js` | `toSafety(evaluation)`, fails closed |
| `src/planning/mocks.js` | `mockPrices()`, `mockEvaluation()` for tests and standalone runs |
| `tests/planning-cloud.mjs` | City, price and safety cases, including failures |

Not wired into the app or any Lambda yet. No shared files changed.

### Setup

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

- `node tests/planning-cloud.mjs`: **pass**, 3 PASS lines (not part of `npm test` until merge).
- `npm test`: **pass**, exit 0, 9 PASS lines.

Not run: Python browser tests (`tests/*.py`), any AWS deployment or live API call.
