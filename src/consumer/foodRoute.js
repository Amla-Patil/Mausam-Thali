const actions = new Set([
  "recipes",
  "recipe",
  "nutrition",
  "market",
  "swapRecipe",
]);

// A legacy public API override alone must never receive a Cognito token.
export function consumerBase(
  main,
  path,
  method,
  action,
  override = import.meta.env?.VITE_FOOD_API_BASE,
  trusted = import.meta.env?.VITE_FOOD_API_TRUSTED_ORIGIN,
) {
  if (path !== "/consumer" || method !== "POST" || !actions.has(action))
    return main;
  const base = override?.trim().replace(/\/$/, "");
  if (!base || base === main) return main;
  if (
    base !== trusted ||
    !/^https:\/\/[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com$/.test(base)
  )
    throw Error("Food API origin is not approved");
  return base;
}
