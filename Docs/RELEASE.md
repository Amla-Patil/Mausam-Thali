# Integrated release review

The working branch combines release/winning-roadmap at 79d81e9 with integration/cloud-health-engine at e9cb220. The 47-field backup d594472 is unchanged. The separate antigravity UX branch c773364 conflicted with four files, including main.jsx. Its separate report state and alternative UI were left out. Do not merge it blindly over the review and deletion logic. No remote branch, AWS stack or public listing was changed.

## Verified locally

|Area|Code and commit|Evidence|Limits and next action|
|---|---|---|---|
|Report integration|d6cecb2, src/biomarkers.js, src/reports, src/history.js, src/cleanup.js, aws/api|npm test, tests/reports.py, tests/release.mjs|Fictional data only. Validate real specimen context, provenance retention and authenticated deletion before use outside the demo.|
|Forecast and scenery|11876a6, src/useSky.js, src/Seasons.jsx, src/services.js, src/planning/ui|tests/daylight.py, tests/browser.py, tests/planning-cloud.mjs|Synthetic local time and weather checked at 320, 390 and 1366 px. Public forecast network access returned proxy HTTP 403. Verify live readings with the AWS smoke checks.|
|Meals, festivals, substitutions, adaptation|11876a6 and b369338, src/planning, aws/plan|tests/planning-ui.cjs, tests/planning-cloud.mjs, tests/release.mjs|Locks, undo, household portions, prep preference, exclusion blocking and leftovers tested. Prep estimates assume pre-cooked ingredients. Market coverage, fasting practices and menus need human review.|
|Deployment|31912f0 and bc58189, both aws SAM templates, scripts/deploy.ps1, scripts/publish-amplify.ps1, scripts/smoke.mjs|Both templates passed SAM lint, local transformation and build. tests/release.mjs passed against both built PlanFunction packages. Both PowerShell files parsed with tree-sitter.|No authenticated AWS identity. PowerShell execution, existing stack discovery, deployment, budget alerts, IAM, model access and hosted browser smoke tests pending. Follow MUMBAI.md.|
|Evaluation|b369338 and bc58189, tests/release.mjs, tests/planning-perf.mjs, tests/adversarial-eval.mjs|37/37 local adversarial cases passed with 0 hard violations and 18/18 accepted plans valid. See eval-results.json. Performance samples reported in README.|Obtain deployed p95, model usage, cost, baseline versus AI comparison and consenting user feedback. No production claims.|
|Engineering|b369338, .github/workflows/ci.yml|npm run lint, npm test, node aws/plan/sync.cjs --check, production build and npm audit --omit=dev for the root and both AWS lockfiles passed. A history search of fetched refs found no matches for common AWS key IDs, GitHub tokens or private key headers.|Scoped formatting and syntax checks only. No TypeScript project. The scan cannot rule out leaked credentials. GitHub-hosted CI and a formal accessibility review remain unverified. Vite warns about bundle size.|
|Submission|README.md, SUBMISSION.md, Docs/screens, scripts/roadmap_demo.py|Local 60-second captioned demo, screenshots and draft write-up|Pending AWS evidence, publication, public access checks and submission. Project licensing is intentionally undecided.|

## Report measurement

The isolated text benchmark in tests/release.mjs uses 47 synthetic valid lines, 47 lines with no unit and 47 with unsupported units. It produced 47 true positives, zero false positives and zero false negatives on these inputs. It uses explicit 25-OH Vitamin D and fasting glucose context. It does not measure OCR accuracy, page association or date extraction. Additional tests cover fictional digital PDFs, scans, photographs, wrapped rows, unreadable pages, future dates and conflicts. The main app requires confirmation. The independent city demo uses fictional reports and never imports the main app's health history. A medication declaration alone does not pause planning. The prototype cannot verify interactions.

Only the original six analytes have planning rules. Missing values remain blank. The review can retain page, text and confidence for inspection, but the saved measurement history is a reduced record. Missing laboratory ranges, context-sensitive comparability, full source retention and privacy review remain release gaps. The prototype uses some default illustrative ranges. Keep uploads restricted to fictional reports. Do not open a public medical upload service on the strength of these tests.

## Reproduce

Use Node 24. Run npm ci, npm run lint, npm test, then the additional Node scripts listed above. The adversarial evaluator rewrites the recorded JSON with new timings. Rebuild after recording. For Playwright, set CHROMIUM_PATH to the installed Chromium executable, or use the Playwright default. The Python suites load the portable bundle into a blank document because managed Chromium blocks file navigation. This verifies bundled behavior, not the OS file association.

For the connected test, run the API and Vite in separate PowerShell terminals from the repository root.

```powershell
$env:PLANNING_AI='false'
npm.cmd run api
```

```powershell
$env:VITE_API_BASE='http://127.0.0.1:8787'
npm.cmd run dev -- --port 5181 --strictPort
```

In a third terminal run `python tests/daylight.py`. It intercepts only the local weather route, leaves planning requests connected and tests a browser configured for Los Angeles against Indian local time. For the captioned video use an unconfigured Vite instance on port 5180 and run `python scripts/roadmap_demo.py` from the project root. The MP4 is written to the parent directory.
