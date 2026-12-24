# Consumer hardcoding audit

Scope covers the default Vite entry, its imports and authenticated SAM paths. Evidence below is local. An artifact pattern check cannot establish the origin of every value.

| Earlier behavior or risk | Consumer replacement and source | Evidence |
|---|---|---|
| Pune on first load or unknown city | Blank choice, supported city metadata, optional GPS proximity and user-triggered India geocoding in src/consumer/Location.jsx and Kitchen.jsx. Unsupported locations require selection. | tests/consumer-browser.py selects Delhi and Mumbai, tests/release.mjs checks city identity |
| Static temperature, air quality, sample forecasts or assumed daylight | aws/weather/provider.mjs checks forecast data. src/conditions.js and src/planning/scene.js use city time and solar events. Kitchen refreshes and shows missing readings. | tests/release.mjs, tests/consumer-browser.py, scripts/verify-production.mjs |
| Fixed season and manual scenes | src/planning/season.js and aws/api/kitchen.js derive season from forecast dates. City region and available produce inform the model. Consumer animation has no scenario picker. | tests/consumer.mjs and browser rain assertion. No verified local harvest calendar |
| Illustrative catalogue prices treated as usable | aws/api/prices.js and kitchen.js require applicable market, freshness and units. User prices are identified. Missing inputs suppress totals. No retail feed. | tests/providers.mjs and tests/consumer-food.mjs |
| Example dishes, fabricated nutrient values or mock recipe results | aws/api/recipes.js, consumerFood.js and src/consumer/Food.jsx retrieve source details, link FDC IDs and scale known weights. No substitution for missing nutrients. | tests/consumer-food.mjs, tests/recipes.mjs. Live matching pending |
| Named clinics, distances, sample calls and share URLs | Kitchen links to external location search. No verified directory or report-sharing service is advertised. | Source review and production artifact scan |
| Prefilled users, reports and biomarker defaults | src/consumer/main.jsx, Kitchen.jsx and Reports.jsx use account state or blank inputs, local extraction and confirmation. | Two Chromium contexts, generated PDFs and deletion test |
| Hardwired weekly menus, model echo, invented confidence and metrics | aws/api/nova.js, kitchen.js and revisions.js use bounded model choices with server checks. No invented successful result on failure. Nutrient and cost differences require measurements. | tests/consumer.mjs, tests/revisions.mjs and tests/adversarial-eval.mjs for legacy cases |
| Deployment-specific endpoints and shared planning URL | src/accountAuth.js, src/consumer/foodRoute.js and src/reports/cloud.js use environment configuration. Only approved provider actions may switch origins. | tests/consumer-food.mjs route assertions. Hosted configuration unknown |
| Placeholder controls, demos and competing navigation | index.html and vite.config.js select the consumer app. Developer screens and sample CSV files are confined to fixtures mode. | Production build guard and Chromium workflow. No exhaustive accessibility certification |

## Retained constants and limits

City coordinates, IST for the three supported cities, provider service addresses, ingredient names, unit conversions, portion heuristics, date rules, eligibility checks and model schemas remain static by design. Catalogue estimates in src/data.js and historical planning modules are unsuitable for live pricing. The consumer calculation reads validated quotes or explicit user prices. Six example rules in src/safety-policy.json are still a clinical release blocker. The other 41 markers support transcription only. No diagnostic thresholds were added.

Run npm run build to scan dist. Recheck new strings and dependencies manually when expanding coverage. Test-only data remains in version control for regression testing.
