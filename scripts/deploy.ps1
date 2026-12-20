# From the repository root. Inventory is read-only unless -Deploy is supplied.
[CmdletBinding()]
param(
  [string]$Stack,
  [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?$|^http://localhost:[0-9]+$')]
  [string]$WebOrigin,
  [switch]$Deploy,
  [switch]$Create,
  [switch]$EnablePlanningAI,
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
$ai = $EnablePlanningAI.IsPresent.ToString().ToLowerInvariant()
if ($EnablePlanningAI) {
  Write-Warning 'The public route can spend credits. Verify Budgets alerts and global inference permissions before confirming.'
  $null = Invoke-MausamAws bedrock get-inference-profile --inference-profile-identifier global.amazon.nova-2-lite-v1:0
}
$source = "aws/$template.yaml"
node tests/release.mjs
Assert-MausamExit
node aws/plan/sync.cjs --check
Assert-MausamExit
sam validate --lint -t $source --region $Region
Assert-MausamExit
sam build -t $source --region $Region
Assert-MausamExit
sam deploy --template-file .aws-sam/build/template.yaml --stack-name $Stack --region $Region @storage --capabilities CAPABILITY_IAM --confirm-changeset --no-fail-on-empty-changeset --parameter-overrides "WebOrigin=$WebOrigin" "EnablePlanningAI=$ai" "WarmWeatherCache=false"
Assert-MausamExit
$deployed = (Invoke-MausamAws cloudformation describe-stacks --stack-name $Stack).Stacks[0]
$endpoint = ($deployed.Outputs | Where-Object OutputKey -eq 'ApiBase').OutputValue
if ($endpoint -notmatch '^https://[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com/?$') { throw 'Unexpected API output. Check CloudFormation.' }
if ($template -eq 'template') {
  $env:VITE_API_BASE = $endpoint
  $env:VITE_PLAN_API_BASE = ''
} else {
  $env:VITE_PLAN_API_BASE = $endpoint
}
Write-Host "ApiBase $endpoint"
node scripts/smoke.mjs $endpoint $template $ai
Assert-MausamExit
npm.cmd run build
Assert-MausamExit
Write-Host 'Backend smoke checks passed. Publish dist to your existing site, then check its origin in a fresh browser session.'
