# Mausam Thali | Winter Hacks

A Pune household can start with a fictional lab report, decide what to cook, see when to move indoors and compare a week of groceries against a budget. Changes explain themselves. A simulated spike in air pollution moves the routine indoors while keeping the food list intact.

**Food and fitness guidance, not medical advice.** Prototype only. Use fictional data. Sample reports, clinic listings and prices are fictional or illustrative unless explicitly identified as sourced and verified.

## Start here

Double-click Mausam-Thali-Offline.html for a self-contained sample. The opening week is a preconfirmed fictional walkthrough. Use Report to load a different demo, read a fictional PDF, use local OCR for a scan or photo, import a CSV or type six values. Edits require confirmation. Delete my data clears the session, then opens a blank profile. Refresh restores the walkthrough.

For development use Node 24 and npm. From the folder containing package.json run these commands.

```sh
npm ci
npm test
npm run dev
```

Open the Vite URL. HTTP mode requests Pune weather from Open-Meteo when no API base is set. Use sample switches back to the demo. The scene selector is visual only. Simulate today and Smoggy day change the planning inputs. Rain, heat and cold can change food choices. A night sky does not change a breakfast that was planned for 8 AM.

For a local API, run npm run api in a second terminal. Put VITE_API_BASE=http://127.0.0.1:8787 in .env.local and restart Vite. In Plan studio open Connected demo, enable fictional data and check the plan. Local storage for this server is a temporary process map. Restarting it clears its cache and decision logs. No cloud credentials required. See [AWS setup](aws/README.md) for deployment.

## Optional accounts and history

Open Guest in the header to continue locally or sign in through Cognito. Guest reports do not transfer into an account. The account screen has separate permissions for profile and history storage, report processing and AI. No permission is granted by signing in. After opting in, select profile sections to save or open Health History, enter a measurement date and save confirmed values. History excludes demo reports. The six charts show measurements in the planner’s canonical units. A change in a number carries no clinical interpretation.

Withdrawal blocks future use without erasing earlier records. Delete individual entries or use Delete all application health data. A failed deletion can be retried after signing back in. Clear local session forgets the current tab. Sign out also requests hosted logout. Refresh returns to guest mode. See [account configuration](aws/README.md#optional-cognito-accounts).

## Architecture

![Optional cloud architecture](architecture.svg)

| Area | Ownership and behavior |
| --- | --- |
| UI | React and Vite, JavaScript, CSS, inline SVG assets and Canvas. src/main.jsx owns ephemeral state. src/Studio.jsx hosts the assistant. src/assistant.js checks planner eligibility and produces previews. |
| Rules | src/planner.js checks the six values. src/mealRules.js selects each scheduled dish. src/adapt.js applies exclusions, festival choices and a weekly spending limit. src/shopping.js builds a cart and text export. |
| Cloud | scripts/sync.cjs copies the deterministic modules into aws/api/core before tests or deployment. Edit src, then sync. aws/weather and aws/api contain Lambda entry points. |
| Safety | src/safety-policy.json contains prototype cutoffs for the canonical units in src/data.js. They are PROTOTYPE, NOT CLINICAL. User ranges change status labels independently. Missing or invalid values and serious demo flags stop planning. |
| Assistant | Studio uses eleven read-only planner tools. Local phrase matching supports English and selected Hindi, Marathi and Hinglish phrases. It can miss risks and is unsuitable for triage. Optional Amazon Bedrock Converse selects one tool from structured arguments. Planner rules supply the answer even on access denial. Changes require a fresh preview and confirmation. |

## How to test the logic

An ordinary sample with high AQI should keep 28 of 28 meals. A cold morning at the sample breakfast should preserve 27. An in-range report plus Lohri replaces today's snack only. Any flagged report blocks festival sweets. The escalation demo suppresses meals, movement and shopping even when a festival is selected. A medication question produces a fixed response without Bedrock.

Each editable meal has three candidate preparations. The planner computes the cheapest allowed alternative for each slot, sorts the savings and changes only as many slots as necessary. For example, a ₹12 shortfall with potential savings of ₹9, ₹5 and ₹2 uses the first two swaps. This minimizes edits against the default plan for independent slots. Manual swaps stay pinned. It does not optimize nutrition, package sizes or the exact remaining change. For M slots and fixed menu sizes this uses O(M log M) time and O(M) extra space. The comparison scans O(M) slots. It compares successive complete plans, skipping unconfirmed reports.

The shopping list estimates one person's quantities. Prices round up per ingredient per meal. Manual quantity edits scale that estimate in the cart and export. They do not change portions or the full-week budget target. A meal change resets cart overrides. Catalogue prices are illustrative. Matched wholesale observations show their dates. Nutrients, dishes and weights are hand-authored examples. Ingredient exclusions filter named items only and cannot guarantee allergy safety. The catalogue is a winter demo with weather-driven preparations, not a year-round inventory.

## Validation

npm test syncs the Lambda core, builds dist and the portable HTML, then runs Node and bundled React tests. Browser checks require Python Playwright with Chromium. Set CHROMIUM_PATH to use a specific Chromium executable.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
python tests/meals.py
python tests/studio.py
```

With both local servers running, set DEMO_URL to the Vite URL and rerun tests/studio.py for connected checks. scripts/walkthrough.py uses Playwright and ffmpeg to generate a one-minute captioned local walkthrough in the parent folder.

## Limits and credits

Choose local text processing for digital PDFs and local English OCR for scans or JPEG/PNG photographs. Files are limited to 8 MB, ten pages and 20 megapixels per photo. Review the source lines and correct all six values before confirming. Ambiguous results require manual entry. The portable build embeds the OCR assets, which increases its size. Optional [authenticated Textract processing](aws/reports/README.md) is disabled by default. CSV requires the exact headers and units in public/samples/winter.csv. Reference ranges are editable, units are fixed to avoid silent conversions. Six illustrative clinics are available, three shown initially. Call and 24-hour share are inactive simulations. The offline guest build keeps planner data in memory. The optional Cognito hosted login has its own session cookies. This prototype requires clinical, privacy and security review before any real use.

Weather and air quality use [Open-Meteo](https://open-meteo.com/) and [CAMS](https://atmosphere.copernicus.eu/) when enabled. Review [terms and attribution](https://open-meteo.com/en/terms) before publishing. Optional price feed uses [Agmarknet via OGD India](https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070) under the applicable [government data licence](https://data.gov.in/government-open-data-license-india). Verify commodity spellings, date, units and coverage against actual Pune records before presenting live prices. See THIRD-PARTY-NOTICES.txt for bundled dependencies.

See [DEMO.md](DEMO.md) and [SUBMISSION.md](SUBMISSION.md) for the recording plan and a draft writeup.
