# From the repository root. Inventory is read-only unless -Deploy is supplied.
[CmdletBinding()]
param(
  [string]$Stack,
  [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?$|^http://localhost:[0-9]+$')]
  [string]$WebOrigin,
  [switch]$Deploy,
  [switch]$Create,
  [ValidatePattern('^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$')][string]$LoginPrefix,
  [ValidatePattern('^([a-z0-9-]+\.)?amazon\.nova-[a-z0-9.:-]+$')][string]$Nova,
  [switch]$ApproveMeteredServices,
  [switch]$ApproveCrossRegion,
  [switch]$UseManagedBucket,
  [string]$ArtifactBucket
)
$ErrorActionPreference = 'Stop'
$Region = 'ap-south-1'
Set-Location (Join-Path $PSScriptRoot '..')
function Invoke-MausamAws {
  $output = & aws @args --region $Region --output json --no-cli-pager
  if ($LASTEXITCODE -ne 0) { throw "AWS CLI failed during $($args[0]) $($args[1])" }
  if ($output) { ($output -join [Environment]::NewLine) | ConvertFrom-Json }
}
function Assert-MausamExit {
  if ($LASTEXITCODE -ne 0) { throw "Command failed with exit code $LASTEXITCODE" }
}
$identity = Invoke-MausamAws sts get-caller-identity
Write-Host "AWS account $($identity.Account), region $Region"
$all = (Invoke-MausamAws cloudformation describe-stacks --query 'Stacks[].{StackName:StackName,Description:Description,StackStatus:StackStatus}')
$found = @()
foreach ($item in $all) {
  $name = $item.StackName
  if ($item.Description -notmatch 'Mausam Thali' -and $name -notmatch 'mausam|thali' -and $name -ne $Stack) { continue }
  $resources = (Invoke-MausamAws cloudformation list-stack-resources --stack-name $name).StackResourceSummaries
  $ids = @($resources.LogicalResourceId)
  $kind = 'unrecognized'
  if ($ids -contains 'Api' -and $ids -contains 'Forecasts') {
    if ($ids -contains 'PuneWeather' -and $ids -contains 'Planner') { $kind = 'template' }
    elseif ($ids -contains 'Weather' -and $ids -contains 'PlanFunction') { $kind = 'planning-cloud' }
  }
  $found += [pscustomobject]@{Name=$name; Template=$kind; Status=$item.StackStatus}
}
$found | Format-Table
if (!$Deploy) {
  Write-Host 'No changes made. Check the AWS account, stack and existing hosting origin before deploying.'
  return
}
if (!$Stack -or !$WebOrigin) { throw 'Specify -Stack and -WebOrigin.' }
$target = $found | Where-Object Name -eq $Stack
if ($Create) {
  if ($found.Count -or $all.StackName -contains $Stack) { throw 'Review existing stacks first. Automatic creation refused.' }
  $template = 'template'
} else {
  if (!$target -or $target.Template -eq 'unrecognized') { throw 'No matching known stack. Inspect the inventory.' }
  if ($target.Status -notin @('CREATE_COMPLETE','UPDATE_COMPLETE','UPDATE_ROLLBACK_COMPLETE','IMPORT_COMPLETE')) { throw 'Check the current CloudFormation status before deployment.' }
  $template = $target.Template
}
if (!$ArtifactBucket -and !$UseManagedBucket) { throw 'Choose an existing deployment bucket with -ArtifactBucket or explicitly use -UseManagedBucket.' }
$storage = if ($ArtifactBucket) { @('--s3-bucket',$ArtifactBucket) } else { @('--resolve-s3') }
if ($template -ne 'template') { throw 'Standalone planning stacks require a reviewed migration. No changes made.' }
if (!$LoginPrefix -or !$Nova -or !$ApproveMeteredServices -or $WebOrigin -notlike 'https://*') {throw 'Review costs, then specify HTTPS origin, login prefix, Nova ID and -ApproveMeteredServices.'}
if (!$Create) {
  $prior = (Invoke-MausamAws cloudformation describe-stacks --stack-name $Stack).Stacks[0].Parameters
  $oldDomain = ($prior | Where-Object ParameterKey -eq 'LoginPrefix').ParameterValue
  if ($oldDomain -and $oldDomain -ne $LoginPrefix) {throw 'Reuse existing Cognito domain.'}
}
$parameters = @("WebOrigin=$WebOrigin","LoginPrefix=$LoginPrefix","CallbackUrl=$WebOrigin/","LogoutUrl=$WebOrigin/",'EnableAccounts=true','EnableCloudReports=true','EnablePlanningAI=false','BedrockRegion=ap-south-1','WarmWeatherCache=false','WarmPriceCache=false')
if ($Nova -like 'amazon.*') {
  $info = (Invoke-MausamAws bedrock get-foundation-model --model-identifier $Nova).modelDetails
  if ($info.modelId -ne $Nova -or $info.inferenceTypesSupported -notcontains 'ON_DEMAND') {throw 'Choose an on-demand model or system inference profile.'}
  if ($prior | Where-Object { $_.ParameterKey -eq 'InferenceProfileId' -and $_.ParameterValue }) {throw 'Stack uses an inference profile. Review migration before changing model type.'}
  $parameters += "ModelId=$Nova"
} else {
  $profile = Invoke-MausamAws bedrock get-inference-profile --inference-profile-identifier $Nova
  $arns = @($profile.models.modelArn)
  if (!$ApproveCrossRegion -or $profile.status -ne 'ACTIVE' -or $profile.type -ne 'SYSTEM_DEFINED' -or !$arns[0]) {throw 'Review active system profile destinations and specify -ApproveCrossRegion.'}
  $parameters += @("InferenceProfileId=$Nova","ProfileModelArns=$($arns -join ',')")
}
$source = "aws/template.yaml"
npm.cmd run test:consumer
Assert-MausamExit
node tests/release.mjs
Assert-MausamExit
node aws/plan/sync.cjs --check
Assert-MausamExit
sam validate --lint -t $source --region $Region
Assert-MausamExit
sam build -t $source --region $Region
Assert-MausamExit
sam deploy --template-file .aws-sam/build/template.yaml --stack-name $Stack --region $Region @storage --capabilities CAPABILITY_IAM --confirm-changeset --no-fail-on-empty-changeset --parameter-overrides @parameters
Assert-MausamExit
$deployed = (Invoke-MausamAws cloudformation describe-stacks --stack-name $Stack).Stacks[0]
$endpoint = ($deployed.Outputs | Where-Object OutputKey -eq 'ApiBase').OutputValue
if ($endpoint -notmatch '^https://[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com/?$') { throw 'Unexpected API output. Check CloudFormation.' }
$outputs = @{}
foreach ($item in $deployed.Outputs) { $outputs[$item.OutputKey] = $item.OutputValue }
foreach ($key in @('AccountIssuer','AccountDomain','AccountClientId','ReportApiBase')) {if (!$outputs[$key]) {throw "Missing $key"}}
$env:VITE_ACCOUNT_ISSUER = $outputs.AccountIssuer
$env:VITE_ACCOUNT_DOMAIN = $outputs.AccountDomain
$env:VITE_ACCOUNT_CLIENT = $outputs.AccountClientId
$env:VITE_ACCOUNT_CALLBACK = "$WebOrigin/"
$env:VITE_ACCOUNT_LOGOUT = "$WebOrigin/"
$env:VITE_API_BASE = $endpoint
$env:VITE_REPORT_API = $outputs.ReportApiBase
node scripts/smoke.mjs $endpoint $env:VITE_REPORT_API $WebOrigin
Assert-MausamExit
npm.cmd run build
Assert-MausamExit
Write-Host 'Anonymous access checks passed. Verify signed-in services after publishing dist.'
