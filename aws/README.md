# Optional AWS deployment

See [Mumbai deployment](../Docs/MUMBAI.md) for stack discovery, shared routes and the current Windows workflow. Cloud deployment, quotas and live data access still need verification. Use an isolated demo account. Public routes are throttled but unauthenticated. CORS does not prevent direct calls. Keep ModelId empty unless access and cost controls are in place. Use fictional data only.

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

Set WebOrigin to the exact frontend origin without a trailing slash. ModelId and InferenceProfileId default to blank. For direct inference configure a Converse tool-capable foundation model ID and BedrockRegion (default ap-south-1). For a system inference profile, set InferenceProfileId and supply ProfileModelArns as a comma-separated list of the exact destination foundation model ARNs. Profile selection takes precedence. Confirm destination regions and data residency before opting in. An IAM grant alone does not establish model access. Mandi credentials remain in Secrets Manager.

The default assistant is local. With VITE_API_BASE configured, cloud AI requires separate per-tab consent. A single Converse request has a 4.5 second timeout, 160 output tokens and no retries. The gateway throttle is supplemented by eight selections per session per minute in DynamoDB (in-process for the local API). Anonymous sessions can rotate. Enforce deployment-level spending and abuse controls before public use.

Copy ApiBase from stack outputs to VITE_API_BASE in .env.local or the hosting build environment. Restart Vite or run npm run build. For Amplify Hosting use npm ci then npm run build and serve dist. You can also upload the contents of dist as a static deployment. Update WebOrigin and redeploy if the final origin changes. file:// always starts with offline samples.

## Verification

- GET /weather returns a Pune forecast or an unavailable response. The UI falls back to labelled sample days. An EventBridge rule refreshes the DynamoDB cache every three hours.
- GET /prices returns a map of wholesale rupees per kilogram and arrival dates or an empty map for local estimates. The daily schedule and cache use the same adapter. Only exact market matches with data at most 72 hours old at fetch are accepted. The mapping is provisional.
- POST /plan requires confirmation, canonical values, diet, goal and seven days. Check plan with API compares the full result to the browser calculation. The Lambda is stateless. It does not write reports.
- POST /agent accepts only consent, category, plan availability state and enumerated arguments. Bedrock receives a static task and arguments only. No raw messages, health profile, report or budget amount are accepted. The API can select a tool but cannot authorize or apply changes. The browser checks eligibility again and requires confirmation.
- GET and DELETE /safety-log use an in-memory UUID v4 bearer capability. Keep it private. The API hashes the session key and stores only time, category, tool, decision, policy version, mode and reason code. Reads enforce the 24-hour expiry independently of DynamoDB cleanup. Deleting the log clears chat and requests remote deletion. Delete my data also requests cleanup. Offline deletion can leave entries until expiry.
- With external authorization, /account/agent and /account/safety-log require AssistantIssuer, AssistantAudience, API Gateway JWT verification with assistant:use scope and an x-session-id UUID v4. Records are partitioned by verified issuer, subject and session. Guest chat retains anonymous sessions. Cognito sessions use the account routes when configured.
- Inspect the dashboard for the forecast and audit items, EventBridge rules, and Lambda invocation counts. Confirm the Bedrock tool label before describing a successful model invocation. Keep keys, IDs, tokens, request bodies and personal data off camera.
- To tear down the demo stack run sam delete --stack-name mausam-winter-demo in the same account and region. Remove any separately hosted frontend.

The local API uses the same routing code, in-memory adapters and templates. AWS SDK v3 modules load lazily inside Lambda. No Strands dependency is used. No free-form user message, report text or health value is sent to Bedrock.

## Optional Cognito accounts

Accounts default to disabled. Guest mode and the portable file require no pool or AWS session. All health features are prototypes for fictional data. The current changes still need build, infrastructure and browser verification.

Use EnableAccounts=true, a unique LoginPrefix, an exact WebOrigin, CallbackUrl and LogoutUrl. Callback and logout URLs should serve the SPA on the same origin, with HTTPS outside localhost. Register the exact paths including any trailing slash. Avoid logging OAuth query strings, authorization headers, request bodies, report identifiers and health information. Check host and gateway log settings before use.

| Vite setting | SAM value |
| --- | --- |
| VITE_API_BASE | ApiBase output |
| VITE_ACCOUNT_ISSUER | AccountIssuer output |
| VITE_ACCOUNT_CLIENT | AccountClientId output |
| VITE_ACCOUNT_DOMAIN | AccountDomain output |
| VITE_ACCOUNT_CALLBACK | CallbackUrl parameter |
| VITE_ACCOUNT_LOGOUT | LogoutUrl parameter |
| VITE_REPORT_API | ReportApiBase output if EnableCloudReports is enabled |

Use public configuration only. Cognito hosted pages handle sign-up, email verification, login and password recovery. The browser uses oidc-client-ts with authorization code and PKCE. Only transient authorization state and the verifier survive a redirect in sessionStorage. Tokens live in memory. Refresh starts a guest session. Sign out clears local state and attempts refresh-token revocation and hosted logout. Bearer tokens already issued may remain usable until expiry. No silent renewal is configured.

Cognito mode uses the pool and public client for account, report and assistant routes. With accounts off, existing external JWT issuer settings remain available for reports and account audits. API Gateway verifies access tokens. Lambda also checks issuer, client, expiry, access-token use, subject and openid scope. The local API does not emulate JWT verification.

| Protected route | Behavior |
| --- | --- |
| GET, PUT /consent | Three independent booleans named history, reports and ai, all false initially. PUT can update one or more fields. |
| GET, PUT, DELETE /profile | Replace selected fields or delete the saved profile. Medication and supplement lists are excluded. |
| GET, POST /history | Confirmed numbers in canonical units, measurement date and source. Use limit from 1 to 20 and the returned cursor. |
| DELETE /history/{id} | Delete a single owned measurement record. |
| DELETE /account/data | Close the write gate, remove linked temporary reports, audit rows, profile, history and consent. Retry on any failure. The Cognito identity remains. |

Profile and history reads and writes require storage consent. Withdrawal leaves prior records in place until deletion. Cloud processing requires stored permission plus per-document confirmation. Account AI requires stored permission and per-session activation. Assistant logs are session-scoped and expire after 24 hours. Textract service retention is separate from deletion of the source. Avoid disabling the report resources before cleaning up outstanding uploads.

Deferred review should include Cognito email delivery and recovery, callback routing, expired access tokens, consent races, data isolation with two fictional accounts, interrupted cleanup and signed-out offline behavior.
