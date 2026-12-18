# Optional AWS deployment

This package was tested locally. The SAM template was linted. Cloud deployment, quotas and live data access still need verification. Use an isolated demo account. Public routes are throttled but unauthenticated. CORS does not prevent direct calls. Keep ModelId empty unless access and cost controls are in place. Use fictional data only.

## Deploy from the project root

Install Node 24, AWS CLI and SAM CLI. Configure a deploy profile with the necessary permissions. Check which account is active before creating billable resources.

```sh
aws sts get-caller-identity
npm ci
npm test
sam validate --lint --template-file aws/template.yaml
sam build --template-file aws/template.yaml
sam deploy --guided --stack-name mausam-winter-demo
```

Set WebOrigin to the exact frontend origin without a trailing slash. The default is http://localhost:5173. ModelId defaults to blank. To exercise the Bedrock adapter choose amazon.nova-lite-v1:0 only after verifying direct inference access in your chosen region. Regions requiring a different model or inference profile need a matching template policy and parameter update. MandiKey is an optional data.gov.in key. Never expose it in Vite or commit deployment parameters. The demo uses a Lambda environment variable. Use managed secret storage for production.

Copy ApiBase from stack outputs to VITE_API_BASE in .env.local or the hosting build environment. Restart Vite or run npm run build. For Amplify Hosting use npm ci then npm run build and serve dist. You can also upload the contents of dist as a static deployment. Update WebOrigin and redeploy if the final origin changes. file:// always starts with offline samples.

## Verification

- GET /weather returns a Pune forecast or an unavailable response. The UI falls back to labelled sample days. An EventBridge rule refreshes the DynamoDB cache every three hours.
- GET /prices returns a map of wholesale rupees per kilogram and arrival dates or an empty map for local estimates. The daily schedule and cache use the same adapter. Only exact market matches with data at most 72 hours old at fetch are accepted. The mapping is provisional.
- POST /plan requires confirmation, canonical values, diet, goal and seven days. Check plan with API compares the full result to the browser calculation. The Lambda is stateless. It does not write reports.
- POST /agent takes a category only. A random UUID bearer session isolates log partitions. The Lambda hashes the session token, stores category, action and time, and sets a 24-hour TTL. GET /safety-log uses the same bearer token. Check API log reads the count. Expired rows are excluded even before physical deletion. Delete my data clears browser state and loses the token. Server decisions expire separately. This is a demo capability token, not identity authentication.
- Inspect the dashboard for the forecast and audit items, EventBridge rules, and Lambda invocation counts. Confirm the Bedrock tool label before describing a successful model invocation. Keep keys, IDs, tokens, request bodies and personal data off camera.
- To tear down the demo stack run sam delete --stack-name mausam-winter-demo in the same account and region. Remove any separately hosted frontend.

The local API uses the same routing code, in-memory adapters and templates. AWS SDK v3 modules load lazily inside Lambda. No Strands dependency is used. No free-form user message, report text or health value is sent to Bedrock.
