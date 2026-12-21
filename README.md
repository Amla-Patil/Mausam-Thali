# Mausam Thali

An Indian household meal planner for Pune, Mumbai and Delhi. Choose a city and dietary constraints, optionally review a report, and request a week of meals. Inspect source records, adjust a meal, compare changes and shop from the combined quantities.

**Pre-release. Use synthetic health data only.** The six legacy example rules lack clinical validation. This software cannot certify nutritional adequacy, diagnose conditions or replace professional advice. Hosted services and all three providers require live verification.

[Integration and evidence](FINAL_INTEGRATION_REPORT.md) · [Hardcoding audit](HARDCODING_AUDIT.md) · [AWS status](AWS_INTEGRATION_STATUS.md) · [Team deployment](DEPLOYMENT.md)

## Architecture

- Vite builds one React entry in src/consumer. Cognito hosted login uses authorization code with PKCE. The browser sends access tokens to the configured API. No provider secret belongs in Vite.
- API Gateway fronts Lambda. The authenticated /consumer handler validates the household, consent and owner, obtains weather and market data and filters safe choices. Nova selects among those choices. Deterministic code validates selections, computes portions and aggregates costs and available USDA measurements. DynamoDB stores permitted history and revisions.
- The same endpoint handles Foodoscope search, details and replacement, USDA ingredient records and Agmarknet quotes. Food routing is scoped to these actions. The legacy planning API is separate.
- PDF.js and English Tesseract support local extraction. Optional cloud extraction uses a separate authenticated reports API, private S3, Textract and job tracking. Review and confirm extracted values. See [marker registry](Docs/MARKERS.md).
- AWS deployment uses aws/template.yaml. The separate planning-cloud template is covered by compatibility tests. Only dist is a consumer build. Historical demo documents and offline instructions describe test fixtures.

## Development

Use Node 24. Copy public configuration from the approved stack as described in DEPLOYMENT.md. Login requires a matching registered origin.

```sh
npm ci
npm run lint
npm test
npm run test:consumer
npm run build
npm run dev
```

For an isolated browser regression, start node tests/consumer-server.mjs and run python tests/consumer-browser.py in another terminal with Python Playwright and CHROMIUM_PATH set to Chromium. This harness supplies test accounts and simulated services. Never host the harness, dist-fixtures or the offline file.

## Data sources and attribution

| Data | Source | Notes |
| --- | --- | --- |
| Weather | [Open-Meteo](https://open-meteo.com/) ([terms](https://open-meteo.com/en/terms)) | Fetch time shown. Stale after 45 minutes, refused after 3 hours. |
| Air quality | Open-Meteo, from [CAMS](https://atmosphere.copernicus.eu/) | Shown as unavailable when missing. |
| Wholesale prices | [Agmarknet via OGD India](https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070), [government data licence](https://data.gov.in/government-open-data-license-india) | District and unit checks required. Coverage can be incomplete. |
| Nutrients | [USDA FoodData Central](https://fdc.nal.usda.gov/) | Requires a server key. |
| Recipes | Foodoscope | Requires a server key. |
| Allergen and product wording | [FDA](https://www.fda.gov/food/buy-store-serve-safe-food/food-allergies-what-you-need-know), [NIH ODS](https://ods.od.nih.gov/factsheets/WYNTK-Consumer/), [NIDDK](https://www.niddk.nih.gov/health-information/kidney-disease/chronic-kidney-disease-ckd/healthy-eating-adults-chronic-kidney-disease) | Context for conservative limits, **pending clinician review**. |
| Food catalogue, dishes, prices, weights, festival menus | Written by the team | Illustrative, not verified nutrition data. |

Bundled dependency licences are in `THIRD-PARTY-NOTICES.txt`. The repository has no licence file of its own yet.
