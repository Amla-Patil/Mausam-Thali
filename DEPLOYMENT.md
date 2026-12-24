# Team release runbook

Use PowerShell 7.4+, Node 24, AWS CLI v2, SAM CLI and an approved teammate role. Start in the reviewed checkout. Stop on mismatches. These commands assume an existing Mumbai application stack, existing artifact bucket and existing hosted branch. Do not use a personal account, the planning-only stack, a new stack or automatic resource resolution. Leave automatic production builds disabled until live checks and release approval. Check Amplify build overrides and any other webhooks before merging.

## Read-only inventory

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$env:AWS_PAGER = ''
$env:AWS_PROFILE = Read-Host 'Team profile'
$env:AWS_DEFAULT_REGION = 'ap-south-1'
$env:AWS_REGION = 'ap-south-1'
$expected = Read-Host 'Team account ID verified out of band'
$who = aws sts get-caller-identity | ConvertFrom-Json
if ($expected -notmatch '^\d{12}$' -or $who.Account -ne $expected) { throw 'Wrong identity' }
aws cloudformation list-stacks --query "StackSummaries[?StackStatus!='DELETE_COMPLETE'].[StackName,StackStatus]" --output table
$stack = Read-Host 'Existing application stack name'
function Read-TeamStack {
  $s = (aws cloudformation describe-stacks --stack-name $stack | ConvertFrom-Json).Stacks[0]
  if ($s.StackId -notlike "arn:aws:cloudformation:ap-south-1:${expected}:stack/*") { throw 'Wrong stack' }
  $script:params = @{}
  $script:out = @{}
  $s.Parameters | ForEach-Object { $script:params[$_.ParameterKey] = $_.ParameterValue }
  $s.Outputs | ForEach-Object { $script:out[$_.OutputKey] = $_.OutputValue }
  $script:stackId = $s.StackId
}
Read-TeamStack
$resources = (aws cloudformation list-stack-resources --stack-name $stackId | ConvertFrom-Json).StackResourceSummaries
$resources | Format-Table LogicalResourceId,ResourceType,ResourceStatus
$fn = ($resources | Where-Object LogicalResourceId -eq Planner).PhysicalResourceId
if (!$fn -or !$out.ApiBase -or !$params.ApiSecretName) { throw 'Review stack layout first' }
aws lambda get-function-configuration --function-name $fn --query '{Role:Role,Runtime:Runtime,Timeout:Timeout,Code:CodeSha256,Secret:Environment.Variables.SECRET_ID,Model:Environment.Variables.MODEL_ID,Profile:Environment.Variables.INFERENCE_PROFILE_ID}'
aws secretsmanager describe-secret --secret-id $params.ApiSecretName --query '{Name:Name,Changed:LastChangedDate}'
aws amplify list-apps --query 'apps[].[name,appId,repository]'
$app = Read-Host 'Existing team Amplify app ID'
aws amplify list-branches --app-id $app --query 'branches[].[branchName,enableAutoBuild,stage]'
aws amplify get-app --app-id $app --query 'app.{HasBuildOverride:buildSpec!=null,AutoBranches:enableAutoBranchCreation,Keys:keys(environmentVariables)}'
aws bedrock list-inference-profiles --query 'inferenceProfileSummaries[].[inferenceProfileId,status]'
aws bedrock list-foundation-models --by-provider Amazon --query 'modelSummaries[].modelId'
```

Compare the Planner role and secret name with the stack. The JSON secret needs USDA_API_KEY, FOODOSCOPE_API_KEY and MANDI_KEY. Never print secret values or copy them into frontend variables. Verify the selected Amplify app and callback origin. Check Cognito reuse, existing exports and rollback backups. If account resources are external or logical IDs differ, reconcile the template with the owner before proceeding.

## Prepare an update only

For a team-approved existing validation environment first. Packaging writes artifacts and change-set preparation can incur charges. Use a previously approved Nova profile in Mumbai with permitted destination regions. Review data residency before using cross-region inference. This example retains existing login and cloud-report settings, including any existing callback paths. Stop if accounts are not configured. Cloud reports require separate cost and privacy approval.

```powershell
if ($params.EnableAccounts -ne 'true' -or !$params.LoginPrefix -or $params.WebOrigin -notmatch '^https://[a-zA-Z0-9.-]+$') { throw 'Review existing hosted login and origin' }
$profileId = Read-Host 'Approved Nova inference profile ID'
$profile = aws bedrock get-inference-profile --inference-profile-identifier $profileId | ConvertFrom-Json
if ($profile.status -ne 'ACTIVE' -or $profileId -notmatch 'amazon\.nova-' -or !$profile.models) { throw 'Check Nova access' }
$profile.models | Format-Table modelArn
$bucket = Read-Host 'Existing team artifact bucket in Mumbai'
aws s3api head-bucket --bucket $bucket --expected-bucket-owner $expected
if ((aws s3api get-bucket-location --bucket $bucket --query LocationConstraint --output text) -ne 'ap-south-1') { throw 'Wrong bucket region' }
if (git status --porcelain) { throw 'Use a clean reviewed checkout' }
$sha = git rev-parse HEAD
npm ci
npm run lint
npm test
npm run test:consumer
npm run build
sam validate --lint -t aws/template.yaml
sam build -t aws/template.yaml
node tests/release.mjs .aws-sam/build/PlanFunction/index.js
$prefix = "mausam/$sha"
sam package -t .aws-sam/build/template.yaml --s3-bucket $bucket --s3-prefix $prefix --output-template-file .aws-sam/packaged.yaml
aws s3 cp .aws-sam/packaged.yaml "s3://$bucket/$prefix/template.yaml" --expected-bucket-owner $expected
$url = "https://s3.ap-south-1.amazonaws.com/$bucket/$prefix/template.yaml"
$new = @{InferenceProfileId=$profileId; ProfileModelArns=($profile.models.modelArn -join ','); BedrockRegion='ap-south-1'; ModelId=''}
$keys = (aws cloudformation get-template-summary --template-url $url | ConvertFrom-Json).Parameters.ParameterKey
$arguments = foreach ($k in $keys) {
  if ($new.ContainsKey($k)) { @{ParameterKey=$k; ParameterValue=$new[$k]} }
  elseif ($params.ContainsKey($k)) { @{ParameterKey=$k; UsePreviousValue=$true} }
}
ConvertTo-Json -InputObject @($arguments) | Set-Content .aws-sam/params.json -Encoding utf8NoBOM
$change = aws cloudformation create-change-set --stack-name $stackId --change-set-type UPDATE --change-set-name "review-$($sha.Substring(0,10))-$(Get-Date -Format yyyyMMddHHmmss)" --capabilities CAPABILITY_IAM --parameters file://.aws-sam/params.json --template-url $url --query Id --output text
aws cloudformation wait change-set-create-complete --stack-name $stackId --change-set-name $change
aws cloudformation describe-change-set --stack-name $stackId --change-set-name $change --query 'Changes[].ResourceChange'
```

**Stop here for owner review.** Inspect IAM grants, both APIs, origin, login URLs, data retention, replacements, removals, new resources, role/profile ARNs and invocation costs. Check other clients before enabling consumer-only restrictions on historical routes. Reject unintended changes. No changes or failed creation means there is nothing to execute. Do not proceed if there is no authorized validation target.

## Only after approval of this exact change set

```powershell
if ((Read-Host 'Approved change set ARN') -cne $change) { throw 'Approval mismatch' }
aws cloudformation execute-change-set --stack-name $stackId --change-set-name $change
aws cloudformation wait stack-update-complete --stack-name $stackId
Read-TeamStack
$env:VITE_API_BASE = $out.ApiBase
$env:VITE_ACCOUNT_ISSUER = $out.AccountIssuer
$env:VITE_ACCOUNT_CLIENT = $out.AccountClientId
$env:VITE_ACCOUNT_DOMAIN = $out.AccountDomain
$env:VITE_ACCOUNT_CALLBACK = $params.CallbackUrl
$env:VITE_ACCOUNT_LOGOUT = $params.LogoutUrl
$env:VITE_REPORT_API = $out.ReportApiBase
$env:VITE_FOOD_API_BASE = ''
$env:VITE_FOOD_API_TRUSTED_ORIGIN = ''
if (!$out.AccountIssuer -or !$out.AccountClientId -or !$out.AccountDomain) { throw 'Missing auth outputs' }
npm run build
node tests/providers-live.mjs $stack Delhi
if ($out.ReportApiBase) { node scripts/smoke.mjs $out.ApiBase $out.ReportApiBase $params.WebOrigin }
```

The direct probe needs approved local secret-read permission. Consumer-only mode skips legacy public routes. A direct result alone cannot verify deployment. The smoke script tests anonymous rejection and CORS. An optional second food origin requires both food variables to equal the same trusted Mumbai API Gateway origin, implementing the authenticated /consumer protocol with the same user pool, account store, consent and privacy controls. It can receive profile data. Never use a planning API or third-party provider URL.

## Hosted validation and controlled release

In the existing Amplify branch settings preserve unrelated variables and set the public VITE values above plus MAUSAM_APPROVED_COMMIT to the exact reviewed branch SHA. Verify the repository build spec is enforced. Use a validation branch with registered callbacks and approved validation backend first. Run only for an approved release target. Repeat for production only after validation and production authorization, with the production stack outputs and reviewed main SHA.

```powershell
$branch = Read-Host 'Approved existing hosted branch'
$remote = (git ls-remote origin "refs/heads/$branch") -split '\s+'
if ($remote[0] -cne $sha) { throw 'Branch changed' }
$cfg = aws amplify get-branch --app-id $app --branch-name $branch --query 'branch.{auto:enableAutoBuild,commit:environmentVariables.MAUSAM_APPROVED_COMMIT,api:environmentVariables.VITE_API_BASE}' | ConvertFrom-Json
if ($cfg.auto -or $cfg.commit -cne $sha -or $cfg.api -ne $out.ApiBase) { throw 'Review branch settings' }
$job = aws amplify start-job --app-id $app --branch-name $branch --job-type RELEASE --query jobSummary.jobId --output text
aws amplify get-job --app-id $app --branch-name $branch --job-id $job --query 'job.summary.[status,commitId]'
```

Wait for SUCCEED and compare the commit. Use two synthetic accounts on the approved domain. Check signup, recovery, logout, owner isolation, location changes, real forecasts, optional report confirmation, saved plan, edits, undo, reload and deletion. Verify anonymous rejection even when reports are disabled. Inspect Network without exporting tokens or reports.

1. Confirm authenticated POST /consumer actions return real payloads. Inspect nutrition matched food, FDC ID, basis and units. Compare the source record.
2. Inspect recipes and recipe for an actual Foodoscope ID, ingredients, yields, instructions and timing. Check an eligible swap and a rejected allergy. Confirm changed basket and persistence.
3. Check market for selected district, trade date, explicit unit and positive Agmarknet quote. Compare upstream and recompute a household cost. A fallback or missing price cannot pass. Repeat for another city.
4. Generate and substitute. Correlate API request IDs with modelRequestId and token counts. Check deletion in S3, jobs and account partitions with the owner. Inspect consent withdrawal, logs and expiry separately.

```powershell
aws logs filter-log-events --log-group-name "/aws/lambda/$fn" --start-time ([DateTimeOffset]::UtcNow.AddMinutes(-15).ToUnixTimeMilliseconds()) --filter-pattern '{ $.modelRequestId = * }' --query 'events[].eventId'
```

Record only redacted statuses, source IDs, timestamps, approved SHA and job IDs. Stop on failures. Keep the last known-good build and stack template. Roll back via an approved prior artifact and reviewed UPDATE change set, never by deleting a stack or data store.
