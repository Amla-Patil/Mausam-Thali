# Implemented

## This branch

### Task 3: standalone `/plan` Lambda (2026-12-20)

| File | What it does |
| --- | --- |
| `aws/plan/index.js` | `route(event, deps)` and `handler` for `POST /plan`; validation, server-side safety, server-side prices |
| `aws/plan/sync.cjs` | Copies the planner core into `aws/plan/core/`. Run before tests after editing `src/`, and before `sam build` |
| `aws/plan/core/`, `aws/plan/package.json` | Generated copies (commit them) and ESM package file |
| `aws/planning-cloud.yaml` | `PlanFunction`, `POST /plan`, `PricesApiUrl` parameter |
| `tests/planning-cloud.mjs` | Three-city, 400, suppression, price and file-parity cases |

No shared files changed. The frontend does not call this Lambda yet.

### Task 2: three-city weather (2026-12-20)

| File | What it does |
| --- | --- |
| `aws/weather/provider.mjs` | `forecast(now, request, city = "pune")`; adds humidity, rainfall, wind, PM2.5, PM10, `aqiAvailable` |
| `aws/weather/index.js` | 30 min fresh cache, 3 h stale fallback, `route()` with 400/503, refresh of all cities |
| `aws/planning-cloud.yaml` | Standalone stack: table, Lambda, `GET /weather`, 30 min schedule |
| `aws/weather/cities.mjs`, `aws/api/cities.mjs` | Generated copies of `src/planning/cities.js` |
| `aws/api/provider.mjs` | Generated copy of the provider |
| `scripts/sync.cjs` (shared) | Copies `cities.js` to both folders |
| `tests/weather.cjs` (shared) | Mock now matches the longer air-quality query |
| `tests/planning-cloud.mjs` | Forecast, cache, route and schedule cases |

`aws/template.yaml` is unchanged. It packages the same `weather/` folder, so it gets this code but keeps its 3 h schedule.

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

- `node tests/planning-cloud.mjs`: **pass**, 10 PASS lines (not part of `npm test` until merge).
- `aws/plan/` copied on its own outside the repo loads and answers.
- Live Open-Meteo call for all three cities: 7 days each with the new fields.
- `npm test`: **pass**, exit 0, 9 PASS lines.

Not run: Python browser tests (`tests/*.py`), any AWS deployment, the DynamoDB adapter. `aws/planning-cloud.yaml` is not validated: `sam`, `cfn-lint` and `aws` are not installed here.
