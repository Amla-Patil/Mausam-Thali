import assert from "node:assert/strict";
import { checkHostingApproval } from "../scripts/hosting-approval.mjs";

const sha = "a".repeat(40);
const approved = { AWS_COMMIT_ID: sha, MAUSAM_APPROVED_COMMIT: sha };
checkHostingApproval({}, "fixtures");
checkHostingApproval({}, "production");
checkHostingApproval(approved, "production");
assert.throws(() => checkHostingApproval(approved, "fixtures"));
for (const env of [
  { AWS_APP_ID: "app" },
  { AWS_BRANCH: "main" },
  { AWS_COMMIT_ID: sha },
  { ...approved, AWS_COMMIT_ID: "b".repeat(40) },
  { AWS_COMMIT_ID: "HEAD", MAUSAM_APPROVED_COMMIT: "HEAD" },
]) {
  assert.throws(() => checkHostingApproval(env, "production"));
}
console.log("PASS Amplify approval and fixture isolation");
