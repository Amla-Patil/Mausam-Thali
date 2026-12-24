# Mumbai deployment from Windows

Use PowerShell and Node 24 from the root of the extracted source, alongside the existing signed-in AWS CLI v2 and current SAM CLI. Do not copy credentials into this project. These commands have not run against an AWS account here.

## Identify resources before deployment

```powershell
$env:AWS_REGION = 'ap-south-1'
$env:AWS_DEFAULT_REGION = 'ap-south-1'
aws sts get-caller-identity
sam --version
node --version
npm.cmd ci
npm.cmd run lint
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Resolve local tests before deployment' }
node tests/release.mjs
.\scripts\deploy.ps1
aws amplify list-apps --region ap-south-1 --query 'apps[].{App:name,ID:appId,Domain:defaultDomain}' --output table
aws s3api list-buckets --query 'Buckets[].Name' --output table
```

If Windows blocks downloaded scripts, review their contents first. Use `Unblock-File .\scripts\deploy.ps1` and `Unblock-File .\scripts\publish-amplify.ps1` only for the reviewed files. Keep the account and inventory output private.

The script recognizes the full template by Api, Forecasts, PuneWeather and Planner. Prefer that stack. The standalone planning stack has Api, Forecasts, Weather and PlanFunction. If the stack was renamed, inspect it with `.\scripts\deploy.ps1 -Stack (Read-Host 'Exact stack name')`. Leave unknown stacks untouched. Check for unrelated resources and custom template changes before approving any change set. Preserve the previous template, parameters and hosting artifact privately for rollback.

## Update one existing stack

Supply your existing site's exact HTTPS origin without a trailing slash. Use http://localhost:5173 for a local-only browser test. Select a private SAM artifact bucket in Mumbai, never a report bucket.

```powershell
$stack = Read-Host 'Existing stack name from inventory'
$origin = Read-Host 'Exact frontend origin'
$bucket = Read-Host 'Existing private SAM artifact bucket'
aws s3api get-bucket-location --bucket $bucket
.\scripts\deploy.ps1 -Deploy -Stack $stack -WebOrigin $origin -ArtifactBucket $bucket
```

The region result should be ap-south-1. If no suitable bucket exists, replace `-ArtifactBucket $bucket` with `-UseManagedBucket`. SAM can create a managed bucket and helper stack. Packaging uploads artifacts before the change-set confirmation. Reject unexpected replacement or deletion, especially for DynamoDB tables, buckets, auth clients or API IDs. The script sets the selected origin, disables scheduled weather refresh and defaults planner AI to off. Review previous parameters including existing account, price refresh, assistant and report options. Existing model integrations may still incur charges.

Only for an empty account inventory, explicitly request a new full stack. Do not run both paths.

```powershell
.\scripts\deploy.ps1 -Deploy -Create -Stack mausam-winter-demo -WebOrigin $origin -UseManagedBucket
```

The script lints, builds and deploys the matching template with confirmation. It reads ApiBase, checks fresh forecasts for all cities and validates a fictional 28-meal plan and a substitute. A failed smoke check stops the frontend publish path but does not undo deployed backend resources. For the full stack it builds dist using VITE_API_BASE and the shared /planning/plan routes. Leave VITE_PLAN_API_BASE unset in the full-stack build, including local dotenv files. For a standalone planner it sets VITE_PLAN_API_BASE for /plan. A standalone stack alone does not provide accounts, history, connected main-app checks or prices.

## Existing frontend

For a manual Amplify app, use the same terminal after a successful build. This replaces the branch's hosted content after confirmation.

```powershell
$app = Read-Host 'Existing Amplify app ID'
aws amplify list-branches --app-id $app --region ap-south-1 --query 'branches[].branchName'
$branch = Read-Host 'Existing manual branch'
.\scripts\publish-amplify.ps1 -AppId $app -Branch $branch
```

For Git-connected Amplify, review and merge this version into its configured branch first. Set the matching public Vite URL in Amplify branch settings. Keep unrelated variables. Use the existing amplify.yml and trigger a release only after verifying the branch commit.

```powershell
aws amplify start-job --app-id $app --branch-name $branch --job-type RELEASE --region ap-south-1
```

Open the hosted origin in a private browser session. Check / and /#planner, change city, check fresh weather timestamps and confirm Meals shows Planned via API. Verify mobile navigation, the fictional report review, lock, undo and shopping. Compare the browser network requests with the actual stack output. An offline badge, fallback or cached response is insufficient evidence of a fresh provider or model call.

## Cost and rollback

The planning endpoint is public. Default paid planner model calls and scheduled refreshes on new stacks are zero. At one browser request per half-hour a continuously visible tab polls 48 times per day plus opens, resumes and reconnects. Each planner refresh can also generate a plan and fetch prices. Costs vary with traffic, logging, storage, hosting and existing services. Check Free Plan credits and the AWS Pricing Calculator. No guaranteed zero bill. Do not enable optional report storage, Cognito or Textract for this walkthrough.

Use Billing and Cost Management → Budgets to check existing alerts and add a monthly actual-cost alert to a verified recipient at your chosen amount. Alerts are delayed and do not cap spend. For a controlled model test only, check access to global.amazon.nova-2-lite-v1:0 and destination permissions. The global profile may route outside India. Re-run the same update command with -EnablePlanningAI. The public route is rate limited, with a 900-token output limit per model call. Verify an actual invocation in Bedrock metrics and Lambda logs for the request window. A cached model source alone proves no fresh call. Re-run without that switch after testing.

For a failed update allow CloudFormation automatic rollback. For a successful release that needs reverting, rebuild and deploy the saved previous template and original parameters to the same stack after reviewing its change set, then republish the previous frontend artifact. Inspect all data retention and backups before deleting resources. Use sam delete only for a newly created disposable stack. Never delete a reused stack as routine rollback.
