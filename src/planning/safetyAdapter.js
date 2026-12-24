// Maps Amla's evaluateHealth() result to this branch's shape. Fails closed.
import { foods } from "../data.js";

export function toSafety(evaluation) {
  const { paused, blocked, holdMovement } = evaluation ?? {};
  const list =
    blocked instanceof Set || Array.isArray(blocked) ? [...blocked] : null;
  if (
    typeof paused !== "boolean" ||
    typeof holdMovement !== "boolean" ||
    !list?.every((n) => typeof n === "string" && Object.hasOwn(foods, n))
  )
    // Every food is listed so a caller that only filters by list is blocked too.
    return {
      safetyBlocked: true,
      blockedFoods: Object.keys(foods),
      holdMovement: true,
    };
  return { safetyBlocked: paused, blockedFoods: list, holdMovement };
}
