# Optional report processing

Local reading and manual entry are the default. The existing local API does not emulate an authenticated document service. Do not put a JWT, an AWS credential or a presigned upload URL in an environment file, telemetry or logs.

## Before enabling uploads

- Review consent, healthcare privacy obligations, AWS region, retention and costs. Keep EnableCloudReports false during ordinary development.
- With [Cognito accounts](../README.md#optional-cognito-accounts), set EnableCloudReports separately, use the same pool and client, and opt in through Account. The report API checks the verified access token, stored consent and upload confirmation.
- For the external issuer configuration, supply a dedicated HTTPS WebOrigin, ReportIssuer (HTTPS OIDC issuer) and ReportAudience. The API Gateway JWT authorizer and Lambda require a reports:process scope. Configure the issuer to issue short-lived access tokens with sub, iss and space-delimited scope claims.
- Review the separate SAM resources and IAM permissions. Use a dedicated unversioned bucket with public access blocked. Do not enable object versioning without revising deletion and lifecycle rules. Provision only after approval.
- Configure VITE_REPORT_API with the ReportApiBase output. Only the legacy external issuer integration needs to implement window.mausamReportAuth.getAccessToken() using the signed-in session before rendering. It must reject signed-out users. Never persist tokens in browser storage.
- Keep request bodies, URLs, authorization headers, report IDs and Textract responses out of logging and analytics. Configure appropriate access monitoring without recording personal content.

## Contract and cleanup

POST /reports accepts consent=true, kind (pdf, png, jpg), byte size and a base64 SHA-256 checksum. The private PUT URL lasts two minutes. Use the exact signed type, checksum and If-None-Match header. POST /reports/{id}/start validates the uploaded file and starts an idempotent asynchronous job. GET /reports/{id} returns processing or complete with page geometry and text lines. DELETE /reports/{id} replaces the unversioned upload with an empty object to stop reuse of the conditional PUT, then deletes job metadata. All operations derive the namespace from the authenticated issuer and subject.

Metadata expires after one hour. DynamoDB TTL and one-day S3 lifecycle cleanup run asynchronously. The UI attempts early removal on completion, failure or cancellation. Closing the page or losing connectivity can interrupt cleanup. Textract's service-managed results persist for seven days. Deleting the source cannot cancel a job that has started.

## Deferred checks

Use fictional files only. Install root and aws/reports dependencies with npm ci in each directory. Run npm test, sam validate --lint -t aws/template.yaml and sam build -t aws/template.yaml in a later verification phase. Inspect the transformed template with the feature off and on. Check signed PUT headers, ownership isolation, lifecycle, cancellation and deletion with approved test infrastructure before enabling for users.
