// The plan on screen and the one before it. Pure, so the rules are testable without a browser.
import { eligible, evaluateHealth } from "../healthSafety.js";
import { lockKey } from "./replan.js";

export const emptyHistory = { current: null, previous: null, notice: "" };

// Every meal must still pass today's hard constraints, whenever the plan was made.
export function validPlan(plan, { diet, exclude = [], flagged = false }) {
  const health = evaluateHealth({}, diet, exclude);
  return (
    plan?.length === 7 &&
    plan.every(
      (d) =>
        d.meals?.length === 4 &&
        d.meals.every(
          (m) =>
            eligible(m.items, health) &&
            Number.isFinite(m.cost) &&
            !(flagged && m.ruleId?.startsWith("festival.")),
        ),
    )
  );
}

const dishes = (plan) =>
  JSON.stringify(plan.map((d) => d.meals.map((m) => [m.name, m.items])));

export function accept(history, next, rules) {
  const { current } = history;
  // A safety pause always shows, and nothing from before it can be brought back.
  if (next.suppressed) return { ...emptyHistory, current: next };
  if (!validPlan(next.plan, rules)) {
    if (current && !current.suppressed && validPlan(current.plan, rules))
      return {
        ...history,
        notice: "The new plan failed its checks, so your last plan is kept.",
      };
    return {
      ...emptyHistory,
      current: { ...next, plan: [], suppressed: true },
    };
  }
  if (!current || current.suppressed || current.city !== next.city)
    return { ...emptyHistory, current: next };
  // Nothing on the plate changed (a lock, say): keep the explanation and the undo.
  if (dishes(current.plan) === dishes(next.plan))
    return {
      ...history,
      notice: "",
      current: { ...next, diff: current.diff },
    };
  return { current: next, previous: current, notice: "" };
}

// Why undo is not offered, or "" when it is.
export function undoBlocker({ previous }, rules, locks = {}, days = []) {
  if (!previous) return "Nothing to undo.";
  if (!validPlan(previous.plan, rules))
    return "The earlier plan breaks a current restriction.";
  for (const [i, day] of previous.plan.entries())
    for (const meal of day.meals) {
      const dish = locks[lockKey(days[i]?.date, meal.key)];
      if (dish && dish.items.join() !== meal.items.join())
        return "Unlock " + dish.name + " to undo.";
    }
  return "";
}

export const undo = (history) => ({
  current: history.previous,
  previous: null,
  notice: "Previous plan restored. Your next change plans again.",
});
