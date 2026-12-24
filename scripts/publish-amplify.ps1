# Existing manually deployed Amplify app only. No credentials or signed URLs are printed.
[CmdletBinding(SupportsShouldProcess,ConfirmImpact='High')]
param([Parameter(Mandatory)][string]$AppId,[Parameter(Mandatory)][string]$Branch)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Invoke-MausamHosting {
    $json = & aws amplify @args --region ap-south-1 --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw 'Amplify CLI request failed.' }
    if ($json) { ($json -join [Environment]::NewLine) | ConvertFrom-Json }
}
if (!(Test-Path dist/index.html)) {throw 'Build the connected frontend first.'}
$app = Invoke-MausamHosting get-app --app-id $AppId --query 'app.{name:name,domain:defaultDomain,connected:repository}'
if ($app.connected) {throw 'Use the Git-connected Amplify branch workflow for this app.'}
$null = Invoke-MausamHosting get-branch --app-id $AppId --branch-name $Branch --query 'branch.branchName'
if (!$PSCmdlet.ShouldProcess("$($app.name) / $Branch in Mumbai", 'Publish current dist and replace the served version')) {return}
$zip = Join-Path ([IO.Path]::GetTempPath()) ("mausam-" + [guid]::NewGuid() + ".zip")
try {
    Compress-Archive -Path dist/* -DestinationPath $zip
    $job = Invoke-MausamHosting create-deployment --app-id $AppId --branch-name $Branch
    try {
        $null = Invoke-WebRequest -UseBasicParsing -Method Put -Uri $job.zipUploadUrl -InFile $zip -ContentType 'application/zip'
    } catch {throw 'Deployment upload failed. Request a new deployment.'}
    $null = Invoke-MausamHosting start-deployment --app-id $AppId --branch-name $Branch --job-id $job.jobId
    for ($i=0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 10
        $status = Invoke-MausamHosting get-job --app-id $AppId --branch-name $Branch --job-id $job.jobId --query 'job.summary.status'
        if ($status -eq 'SUCCEED') {Write-Host "Amplify deployed job $($job.jobId)";return}
        if ($status -in @('FAILED','CANCELLED')) {throw "Amplify job $status"}
    }
    throw "Check Amplify job $($job.jobId) before retrying."
} finally {
    if (Test-Path $zip) {Remove-Item -LiteralPath $zip}
}
