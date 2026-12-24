// Amplify can override amplify.yml in its console. Enforce approval in Vite too.
export function checkHostingApproval(env, mode) {
  const { AWS_APP_ID, AWS_BRANCH, AWS_COMMIT_ID, MAUSAM_APPROVED_COMMIT } = env;
  if (!AWS_APP_ID && !AWS_BRANCH && !AWS_COMMIT_ID) return;
  if (
    mode !== "production" ||
    !/^[a-f0-9]{40}$/.test(AWS_COMMIT_ID || "") ||
    AWS_COMMIT_ID !== MAUSAM_APPROVED_COMMIT
  ) {
    throw new Error(
      "Amplify requires approval for this exact production commit",
    );
  }
}
