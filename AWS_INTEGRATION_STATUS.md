# AWS integration status

Target is the team's existing application stack in ap-south-1. No AWS identity was available here. **Every deployment, connection and live result below is unknown.** Local SAM validation, a signed-in GitHub account and simulated service responses cannot establish AWS state.

| Service | Implemented or configured in repository | Deployed | Connected | Runtime proof still needed |
|---|---|---|---|---|
| Cognito | Conditional pool, domain, browser client, PKCE, recovery and deletion | Unknown | Unknown | Signup, confirmation, login, refresh, logout and revocation across two users |
| API Gateway | Main and optional report HTTP APIs, JWT and origin settings | Unknown | Unknown | Correct stack outputs, preflight, 401/403 and authenticated responses |
| Lambda | Planner, account, weather and optional report functions | Unknown | Unknown | Check deployed code, runtime, timeouts, role and request IDs |
| DynamoDB | Account partitioning, consent, conditional writes, expiry and caches | Unknown | Unknown | Concurrent saves, isolation, purge and expiry |
| Secrets Manager | Secret ID in Planner environment and server reader | Unknown | Unknown | Authorized role retrieves three valid fields and receives upstream results |
| Bedrock / Nova | Converse tools for a week and a single change | Unknown | Unknown | Model availability, allowed profile destinations, invocation ID, usage and valid selections |
| S3 | Conditional private report storage and one-day lifecycle | Unknown | Unknown | Public block, encryption, owner-only access and actual removal. Lifecycle is asynchronous |
| Textract | Optional report processor | Unknown | Unknown | Authorized synthetic scan, poll, confirmation, failure and cleanup |
| EventBridge | Optional weather and price schedules, off by default | Unknown | Unknown | Inspect existing rules and cost before enabling |
| CloudWatch | Consumer status, request ID, timing and model metadata | Unknown | Unknown | Correlate requests, check redaction, set retention and alarms |
| Amplify | Build spec with commit approval and response headers | Unknown | Unknown | Inspect app override, auto-build, domain, redirects, output and headers |
| SAM / CloudFormation | Both templates validate and build locally | Unknown | Unknown | Compare existing stack, drift, parameters and reviewed UPDATE change set |
| IAM and cost | Resource-scoped policies, throttles and request limits | Unknown | Unknown | Review effective policies, quotas, log retention, billing alarms and spend approval |

The local AWS profile could not resolve a caller. External service attempts were blocked by network policy. No stack, bucket, account, model or provider was provisioned or modified here. No hosted URL is certified. A verified physician directory, clinical policy approval, privacy assessment and safe retention policy remain separate release gates.
